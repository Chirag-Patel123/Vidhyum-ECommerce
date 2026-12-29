"""Stock Outward & Stock Reservation workflows.

Rules:
  * Customer Order:
      1. Place/confirm order -> reserve stock (available = physical - reserved).
         Never allow partial fulfilment (qty > available is rejected).
      2. Cancel / payment rejected -> release reservation.
      3. Dispatch (IN_TRANSIT / DELIVERED) -> release reservation, decrease physical stock,
         record StockMovement(ORDER_DEDUCTION), and auto-create a CONFIRMED StockOutward.
  * Manual Outward (draft -> confirm):
      manufacturing, transfer, supplier_return, write_off.
"""
from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import InAppNotification
from accounts.notifications import create_notification_for_roles
from rbac.permissions import HasPermission

from .models import (
    StockLevel,
    StockMovement,
    StockOutward,
    StockOutwardLine,
    StockReservation,
)


def _locked_level(product, warehouse) -> StockLevel:
    StockLevel.objects.get_or_create(
        product=product,
        warehouse=warehouse,
        defaults={"quantity": 0, "reserved_quantity": 0, "reorder_level": 10},
    )
    return StockLevel.objects.select_for_update().get(product=product, warehouse=warehouse)


def _notify_low_stock(sl: StockLevel) -> None:
    available = sl.quantity - sl.reserved_quantity
    if sl.product.supply_method == "stocked" and available <= sl.reorder_level:
        try:
            create_notification_for_roles(
                ["superadmin", "admin", "warehouse-manager"],
                category=InAppNotification.CATEGORY_SYSTEM,
                title=f"Low Stock Alert: {sl.product.sku}",
                message=(
                    f"{sl.product.name} ({sl.product.sku}) in {sl.warehouse.code} is at "
                    f"{available} available unit(s) (reorder level: {sl.reorder_level})."
                ),
                link="/inventory",
            )
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Reservation & Customer Order automatic outward helpers
# ---------------------------------------------------------------------------
def reserve_order_stock(order, resolved_items, warehouse, user=None) -> str | None:
    """Reserve stock for all items in a customer order inside an active atomic block.

    Allocates across all active warehouses (preferring `warehouse` first, then other
    warehouses with the most available stock) so checkout matches the storefront's
    combined available quantity.

    Returns an error message string (caller should roll back & return 400) if any item
    exceeds total available stock across warehouses (no partial fulfilment). Returns None on success.
    """
    for prod, qty, _unit_price, _line_total, _img_url in resolved_items:
        if prod.supply_method == "made_to_order":
            continue
        if qty <= 0:
            continue

        levels = list(
            StockLevel.objects.select_for_update()
            .select_related("warehouse")
            .filter(product=prod, warehouse__is_active=True)
        )
        # Prefer the primary warehouse first, then sort remaining by highest available stock.
        preferred_id = warehouse.id if warehouse else None
        levels.sort(
            key=lambda sl: (
                0 if sl.warehouse_id == preferred_id else 1,
                -(sl.quantity - sl.reserved_quantity),
                sl.warehouse.code,
            )
        )

        total_available = sum(max(0, sl.quantity - sl.reserved_quantity) for sl in levels)
        if qty > total_available:
            return (
                f"Only {max(0, total_available)} unit(s) of {prod.name} ({prod.sku}) available in stock. "
                "Partial fulfilment is not allowed."
            )

        remaining = qty
        for sl in levels:
            if remaining <= 0:
                break
            avail = sl.quantity - sl.reserved_quantity
            if avail <= 0:
                continue
            take = min(remaining, avail)
            sl.reserved_quantity += take
            sl.save(update_fields=["reserved_quantity", "updated_at"])
            StockReservation.objects.create(
                order=order,
                product=prod,
                warehouse=sl.warehouse,
                quantity=take,
                status=StockReservation.Status.ACTIVE,
                note=f"Reserved for {order.order_number}",
            )
            _notify_low_stock(sl)
            remaining -= take
    return None


def release_order_reservation(order, user=None, note: str = "Order cancelled") -> int:
    """Release all active reservations for an order. Idempotent."""
    reservations = list(
        StockReservation.objects.select_for_update()
        .select_related("product", "warehouse")
        .filter(order=order, status=StockReservation.Status.ACTIVE)
    )
    if not reservations:
        return 0
    now = timezone.now()
    released_total = 0
    for res in reservations:
        sl = _locked_level(res.product, res.warehouse)
        release_qty = min(res.quantity, sl.reserved_quantity)
        if release_qty > 0:
            sl.reserved_quantity -= release_qty
            sl.save(update_fields=["reserved_quantity", "updated_at"])
        res.status = StockReservation.Status.RELEASED
        res.released_at = now
        res.note = (note or "Reservation released")[:255]
        res.save(update_fields=["status", "released_at", "note", "updated_at"])
        released_total += res.quantity
    return released_total


def dispatch_order_outward(order, user=None) -> StockOutward | None:
    """Consume active reservations for an order, deduct physical stock, and auto-create
    a CONFIRMED StockOutward(customer_order). Idempotent.
    """
    existing = StockOutward.objects.filter(
        order=order,
        outward_type=StockOutward.Type.CUSTOMER_ORDER,
        status=StockOutward.Status.CONFIRMED,
    ).first()
    if existing:
        return existing

    # Guard against double-deducting legacy orders that deducted immediately on placement.
    legacy_deduction = StockMovement.objects.filter(
        reference=order.order_number,
        movement_type=StockMovement.Type.ORDER_DEDUCTION,
    ).exists()
    reservations = list(
        StockReservation.objects.select_for_update()
        .select_related("product", "warehouse")
        .filter(order=order, status=StockReservation.Status.ACTIVE)
    )
    if not reservations:
        return None
    if legacy_deduction:
        return None

    now = timezone.now()
    warehouse = reservations[0].warehouse
    outward = StockOutward.objects.create(
        outward_date=now.date(),
        outward_type=StockOutward.Type.CUSTOMER_ORDER,
        warehouse=warehouse,
        order=order,
        reference=order.order_number,
        remarks=f"Auto-dispatched for customer order {order.order_number}",
        status=StockOutward.Status.CONFIRMED,
        issued_by=user,
        confirmed_by=user,
    )

    outward_lines = []
    for res in reservations:
        sl = _locked_level(res.product, res.warehouse)
        release_qty = min(res.quantity, sl.reserved_quantity)
        deduct_qty = min(res.quantity, sl.quantity)
        if sl.reserved_quantity - release_qty > sl.quantity - deduct_qty:
            release_qty = max(0, sl.reserved_quantity - (sl.quantity - deduct_qty))
        sl.reserved_quantity -= release_qty
        sl.quantity -= deduct_qty
        sl.save(update_fields=["reserved_quantity", "quantity", "updated_at"])

        if deduct_qty > 0:
            StockMovement.objects.create(
                product=res.product,
                warehouse=res.warehouse,
                movement_type=StockMovement.Type.ORDER_DEDUCTION,
                quantity_change=-deduct_qty,
                balance_after=sl.quantity,
                reference=outward.number,
                note=f"Customer Order {order.order_number} dispatched",
                created_by=user,
            )
            outward_lines.append(
                StockOutwardLine(outward=outward, product=res.product, quantity=deduct_qty)
            )

        res.status = StockReservation.Status.CONSUMED
        res.consumed_at = now
        res.note = f"Dispatched via {outward.number}"
        res.save(update_fields=["status", "consumed_at", "note", "updated_at"])
        _notify_low_stock(sl)

    if outward_lines:
        StockOutwardLine.objects.bulk_create(outward_lines)
    return outward


# ---------------------------------------------------------------------------
# Manual Stock Outward API (draft -> confirm)
# ---------------------------------------------------------------------------
_MOVEMENT_BY_OUTWARD_TYPE = {
    StockOutward.Type.CUSTOMER_ORDER: StockMovement.Type.ORDER_DEDUCTION,
    StockOutward.Type.MANUFACTURING: StockMovement.Type.MANUFACTURING_ISSUE,
    StockOutward.Type.TRANSFER: StockMovement.Type.TRANSFER_OUT,
    StockOutward.Type.SUPPLIER_RETURN: StockMovement.Type.SUPPLIER_RETURN,
    StockOutward.Type.WRITE_OFF: StockMovement.Type.WRITE_OFF,
}


class OutwardLineSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source="product.sku", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta:
        model = StockOutwardLine
        fields = ["product", "sku", "product_name", "quantity"]

    def validate(self, row):
        if row["quantity"] < 1:
            raise serializers.ValidationError("Quantity must be greater than 0.")
        if row["product"].supply_method == "made_to_order":
            raise serializers.ValidationError(f"{row['product'].sku} is Made-to-Order and keeps no stock.")
        return row


class OutwardSerializer(serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    lines = OutwardLineSerializer(many=True, allow_empty=False)
    warehouse_name = serializers.CharField(source="warehouse.name", read_only=True)
    destination_warehouse_name = serializers.CharField(
        source="destination_warehouse.name", read_only=True, default=""
    )
    order_number = serializers.CharField(source="order.order_number", read_only=True, default="")

    class Meta:
        model = StockOutward
        fields = [
            "id",
            "number",
            "outward_date",
            "outward_type",
            "warehouse",
            "warehouse_name",
            "destination_warehouse",
            "destination_warehouse_name",
            "order",
            "order_number",
            "reference",
            "remarks",
            "status",
            "lines",
        ]
        read_only_fields = ["status", "order"]

    def validate(self, attrs):
        def current(name):
            return attrs.get(name, getattr(self.instance, name, None))

        outward_type = current("outward_type")
        if outward_type == StockOutward.Type.CUSTOMER_ORDER and not self.instance:
            raise serializers.ValidationError(
                {
                    "outward_type": (
                        "Customer Order outward is created automatically when an order is dispatched."
                    )
                }
            )
        warehouse = current("warehouse")
        destination = current("destination_warehouse")
        if not warehouse.is_active:
            raise serializers.ValidationError({"warehouse": "This warehouse is inactive."})
        if outward_type != StockOutward.Type.TRANSFER:
            attrs["destination_warehouse"] = None
        elif not destination or destination == warehouse:
            raise serializers.ValidationError(
                {"destination_warehouse": "Choose a different destination warehouse."}
            )
        elif not destination.is_active:
            raise serializers.ValidationError(
                {"destination_warehouse": "The destination warehouse is inactive."}
            )
        products = [row["product"].pk for row in attrs.get("lines", [])]
        if len(set(products)) != len(products):
            raise serializers.ValidationError({"lines": "The same product is entered twice."})
        return attrs

    @transaction.atomic
    def create(self, data):
        lines = data.pop("lines")
        outward = StockOutward.objects.create(**data)
        StockOutwardLine.objects.bulk_create([StockOutwardLine(outward=outward, **row) for row in lines])
        return outward

    @transaction.atomic
    def update(self, outward, data):
        lines = data.pop("lines", None)
        outward = super().update(outward, data)
        if lines is not None:
            outward.lines.all().delete()
            StockOutwardLine.objects.bulk_create(
                [StockOutwardLine(outward=outward, **row) for row in lines]
            )
        return outward


@transaction.atomic
def confirm_outward(pk: int, user) -> StockOutward:
    outward = StockOutward.objects.select_for_update().get(pk=pk)
    if outward.status != StockOutward.Status.DRAFT:
        raise serializers.ValidationError({"detail": "Already confirmed."})
    movement_kind = _MOVEMENT_BY_OUTWARD_TYPE.get(outward.outward_type, StockMovement.Type.ADJUSTMENT)
    for line in outward.lines.select_related("product"):
        if line.product.supply_method == "made_to_order":
            raise serializers.ValidationError({"detail": f"{line.product.sku} is Made-to-Order."})
        sl = _locked_level(line.product, outward.warehouse)
        available = sl.quantity - sl.reserved_quantity
        if line.quantity > available:
            raise serializers.ValidationError(
                {
                    "detail": (
                        f"{line.product.sku}: only {max(0, available)} available in {outward.warehouse.code} "
                        f"(physical {sl.quantity}, reserved {sl.reserved_quantity})."
                    )
                }
            )
        sl.quantity -= line.quantity
        sl.save(update_fields=["quantity", "updated_at"])
        StockMovement.objects.create(
            product=line.product,
            warehouse=outward.warehouse,
            movement_type=movement_kind,
            quantity_change=-line.quantity,
            balance_after=sl.quantity,
            reference=outward.number,
            note=outward.remarks or outward.get_outward_type_display(),
            created_by=user,
        )
        _notify_low_stock(sl)

        if outward.outward_type == StockOutward.Type.TRANSFER and outward.destination_warehouse:
            dest = _locked_level(line.product, outward.destination_warehouse)
            dest.quantity += line.quantity
            dest.save(update_fields=["quantity", "updated_at"])
            StockMovement.objects.create(
                product=line.product,
                warehouse=outward.destination_warehouse,
                movement_type=StockMovement.Type.RECEIPT,
                quantity_change=line.quantity,
                balance_after=dest.quantity,
                reference=outward.number,
                note=f"Transfer from {outward.warehouse.code}",
                created_by=user,
            )

    outward.status = StockOutward.Status.CONFIRMED
    outward.confirmed_by = user
    outward.save(update_fields=["status", "confirmed_by", "updated_at"])
    return outward


class OutwardViewSet(viewsets.ModelViewSet):
    serializer_class = OutwardSerializer
    queryset = StockOutward.objects.select_related(
        "warehouse", "destination_warehouse", "order"
    ).prefetch_related("lines__product")
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        codes = {"list": "inventory.view", "retrieve": "inventory.view"}
        return [HasPermission(codes.get(self.action, "inventory.manage"))]

    def perform_create(self, serializer):
        serializer.save(issued_by=self.request.user)

    def _draft_only(self, outward):
        if outward.status != StockOutward.Status.DRAFT:
            raise serializers.ValidationError({"detail": "A confirmed outward entry cannot be changed."})

    def perform_update(self, serializer):
        self._draft_only(serializer.instance)
        serializer.save()

    def perform_destroy(self, outward):
        self._draft_only(outward)
        outward.delete()

    @action(detail=True, methods=["post"])
    def confirm(self, request, pk=None):
        outward = confirm_outward(self.get_object().pk, request.user)
        return Response({"number": outward.number}, status=status.HTTP_200_OK)


class StockReservationListView(APIView):
    permission_classes = [HasPermission("inventory.view")]

    def get(self, request):
        status_filter = (request.query_params.get("status") or "").strip().lower()
        base_qs = StockReservation.objects.select_related("order", "product", "warehouse").order_by(
            "-created_at", "-id"
        )
        qs = base_qs.filter(status=status_filter) if status_filter in {"active", "released", "consumed"} else base_qs

        active_qs = base_qs.filter(status=StockReservation.Status.ACTIVE)
        items = [
            {
                "id": r.id,
                "order_id": r.order_id,
                "order_number": r.order.order_number,
                "order_status": r.order.status,
                "customer_name": r.order.customer_name,
                "product_id": r.product_id,
                "product_sku": r.product.sku,
                "product_name": r.product.name,
                "warehouse_code": r.warehouse.code,
                "warehouse_name": r.warehouse.name,
                "quantity": r.quantity,
                "status": r.status,
                "note": r.note,
                "created_at": r.created_at.isoformat(),
                "released_at": r.released_at.isoformat() if r.released_at else None,
                "consumed_at": r.consumed_at.isoformat() if r.consumed_at else None,
            }
            for r in qs[:100]
        ]
        return Response(
            {
                "reservations": items,
                "summary": {
                    "active_count": active_qs.count(),
                    "active_units": sum(r.quantity for r in active_qs),
                    "released_count": base_qs.filter(status=StockReservation.Status.RELEASED).count(),
                    "consumed_count": base_qs.filter(status=StockReservation.Status.CONSUMED).count(),
                },
            }
        )
