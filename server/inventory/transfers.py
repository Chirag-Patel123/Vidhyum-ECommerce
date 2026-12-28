"""Multi-SKU Stock Transfer Management (5-stage workflow).

Stages:
  1. requested   -> Created by staff. No stock change. Editable / cancellable / deletable.
  2. approved    -> Manager approves (re-checks source available stock). No stock change yet.
  3. in_transit  -> Source dispatches. Source physical stock decreases (TRANSFER_OUT).
                    Cannot be deleted/cancelled after dispatch.
  4. received    -> Destination verifies SKU-wise good / damaged / missing quantities.
                    Good -> destination sellable stock (TRANSFER_IN).
                    Damaged -> destination damaged stock.
                    If any damaged or missing discrepancy exists, stays `received`
                    until an authorized manager resolves & closes it.
  5. completed   -> Closed (automatically on clean receipt, or via `resolve/`).
  *  cancelled   -> Only allowed before dispatch (`requested` or `approved`).
"""
from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from accounts.models import InAppNotification
from accounts.notifications import create_notification_for_roles
from rbac.permissions import HasPermission

from .access import need_approver, need_warehouse
from .models import StockLevel, StockMovement, StockTransfer, StockTransferLine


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


class TransferLineSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source="product.sku", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta:
        model = StockTransferLine
        fields = [
            "id",
            "product",
            "sku",
            "product_name",
            "requested_qty",
            "dispatched_qty",
            "good_qty",
            "damaged_qty",
            "missing_qty",
            "remarks",
        ]
        read_only_fields = ["id", "dispatched_qty", "good_qty", "damaged_qty", "missing_qty"]

    def validate(self, row):
        if row["requested_qty"] < 1:
            raise serializers.ValidationError("Transfer quantity must be greater than 0.")
        if row["product"].supply_method == "made_to_order":
            raise serializers.ValidationError(
                f"{row['product'].sku} is Made-to-Order and keeps no warehouse stock."
            )
        return row


class TransferSerializer(serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    lines = TransferLineSerializer(many=True, allow_empty=False)
    source_warehouse_name = serializers.CharField(source="source_warehouse.name", read_only=True)
    source_warehouse_code = serializers.CharField(source="source_warehouse.code", read_only=True)
    destination_warehouse_name = serializers.CharField(
        source="destination_warehouse.name", read_only=True
    )
    destination_warehouse_code = serializers.CharField(
        source="destination_warehouse.code", read_only=True
    )
    requested_by_email = serializers.SerializerMethodField()
    approved_by_email = serializers.SerializerMethodField()
    dispatched_by_email = serializers.SerializerMethodField()
    received_by_email = serializers.SerializerMethodField()
    has_discrepancy = serializers.SerializerMethodField()

    class Meta:
        model = StockTransfer
        fields = [
            "id",
            "number",
            "transfer_date",
            "source_warehouse",
            "source_warehouse_code",
            "source_warehouse_name",
            "destination_warehouse",
            "destination_warehouse_code",
            "destination_warehouse_name",
            "reason",
            "remarks",
            "resolution_note",
            "status",
            "has_discrepancy",
            "requested_by_email",
            "approved_by_email",
            "dispatched_by_email",
            "received_by_email",
            "approved_at",
            "dispatched_at",
            "received_at",
            "completed_at",
            "lines",
        ]
        read_only_fields = [
            "status",
            "resolution_note",
            "approved_at",
            "dispatched_at",
            "received_at",
            "completed_at",
        ]

    def get_requested_by_email(self, obj):
        return obj.requested_by.email if obj.requested_by else ""

    def get_approved_by_email(self, obj):
        return obj.approved_by.email if obj.approved_by else ""

    def get_dispatched_by_email(self, obj):
        return obj.dispatched_by.email if obj.dispatched_by else ""

    def get_received_by_email(self, obj):
        return obj.received_by.email if obj.received_by else ""

    def get_has_discrepancy(self, obj):
        return any((l.damaged_qty > 0 or l.missing_qty > 0) for l in obj.lines.all())

    def validate(self, attrs):
        def current(name):
            return attrs.get(name, getattr(self.instance, name, None))

        source = current("source_warehouse")
        destination = current("destination_warehouse")
        if not source or not source.is_active:
            raise serializers.ValidationError({"source_warehouse": "Source warehouse must be active."})
        if not destination or not destination.is_active:
            raise serializers.ValidationError(
                {"destination_warehouse": "Destination warehouse must be active."}
            )
        if source == destination:
            raise serializers.ValidationError(
                {"destination_warehouse": "Destination warehouse must differ from source warehouse."}
            )

        lines = attrs.get("lines")
        if lines is not None:
            product_ids = [row["product"].pk for row in lines]
            if len(set(product_ids)) != len(product_ids):
                raise serializers.ValidationError(
                    {"lines": "Duplicate SKU rows are not allowed in one transfer request."}
                )
            for row in lines:
                sl = StockLevel.objects.filter(product=row["product"], warehouse=source).first()
                available = (sl.quantity - sl.reserved_quantity) if sl else 0
                if row["requested_qty"] > available:
                    raise serializers.ValidationError(
                        {
                            "lines": (
                                f"{row['product'].sku}: only {max(0, available)} available in "
                                f"{source.code} (cannot request {row['requested_qty']})."
                            )
                        }
                    )
        return attrs

    @transaction.atomic
    def create(self, data):
        lines = data.pop("lines")
        transfer = StockTransfer.objects.create(**data)
        StockTransferLine.objects.bulk_create(
            [StockTransferLine(transfer=transfer, **row) for row in lines]
        )
        return transfer

    @transaction.atomic
    def update(self, transfer, data):
        lines = data.pop("lines", None)
        transfer = super().update(transfer, data)
        if lines is not None:
            transfer.lines.all().delete()
            StockTransferLine.objects.bulk_create(
                [StockTransferLine(transfer=transfer, **row) for row in lines]
            )
        return transfer


@transaction.atomic
def approve_transfer(pk: int, user) -> StockTransfer:
    transfer = StockTransfer.objects.select_for_update().select_related(
        "source_warehouse", "destination_warehouse"
    ).get(pk=pk)
    if transfer.status != StockTransfer.Status.REQUESTED:
        raise serializers.ValidationError({"detail": "Only requested transfers can be approved."})
    need_approver(user, transfer.requested_by_id)
    for line in transfer.lines.select_related("product"):
        sl = _locked_level(line.product, transfer.source_warehouse)
        available = sl.quantity - sl.reserved_quantity
        if line.requested_qty > available:
            raise serializers.ValidationError(
                {
                    "detail": (
                        f"{line.product.sku}: only {max(0, available)} available in "
                        f"{transfer.source_warehouse.code}."
                    )
                }
            )
    transfer.status = StockTransfer.Status.APPROVED
    transfer.approved_by = user
    transfer.approved_at = timezone.now()
    transfer.save(update_fields=["status", "approved_by", "approved_at", "updated_at"])
    return transfer


@transaction.atomic
def dispatch_transfer(pk: int, user, quantities: dict | None = None) -> StockTransfer:
    """Decrease source warehouse physical stock and move transfer to IN_TRANSIT."""
    transfer = StockTransfer.objects.select_for_update().select_related(
        "source_warehouse", "destination_warehouse"
    ).get(pk=pk)
    if transfer.status != StockTransfer.Status.APPROVED:
        raise serializers.ValidationError({"detail": "Only approved transfers can be dispatched."})
    need_warehouse(user, transfer.source_warehouse_id)

    qty_map = {}
    if isinstance(quantities, dict):
        for k, v in quantities.items():
            try:
                qty_map[int(k)] = int(v)
            except (TypeError, ValueError):
                raise serializers.ValidationError({"detail": "Dispatched quantities must be whole numbers."})

    for line in transfer.lines.select_related("product"):
        dispatch_qty = qty_map.get(line.product_id, line.requested_qty)
        if dispatch_qty < 0 or dispatch_qty > line.requested_qty:
            raise serializers.ValidationError(
                {"detail": f"{line.product.sku}: dispatched quantity must be between 0 and {line.requested_qty}."}
            )
        sl = _locked_level(line.product, transfer.source_warehouse)
        available = sl.quantity - sl.reserved_quantity
        if dispatch_qty > available:
            raise serializers.ValidationError(
                {
                    "detail": (
                        f"{line.product.sku}: only {max(0, available)} available in "
                        f"{transfer.source_warehouse.code}."
                    )
                }
            )
        sl.quantity -= dispatch_qty
        sl.save(update_fields=["quantity", "updated_at"])
        if dispatch_qty:
          StockMovement.objects.create(
            product=line.product,
            warehouse=transfer.source_warehouse,
            movement_type=StockMovement.Type.TRANSFER_OUT,
            quantity_change=-dispatch_qty,
            balance_after=sl.quantity,
            reference=transfer.number,
            note=f"Transfer to {transfer.destination_warehouse.code}",
            created_by=user,
        )
        line.dispatched_qty = dispatch_qty
        line.save(update_fields=["dispatched_qty"])
        _notify_low_stock(sl)

    if not any(l.dispatched_qty for l in transfer.lines.all()):
        raise serializers.ValidationError({"detail": "Send at least one item."})
    transfer.status = StockTransfer.Status.IN_TRANSIT
    transfer.dispatched_by = user
    transfer.dispatched_at = timezone.now()
    transfer.save(update_fields=["status", "dispatched_by", "dispatched_at", "updated_at"])
    return transfer


@transaction.atomic
def receive_transfer(pk: int, user, receipts: list[dict] | None = None) -> StockTransfer:
    """Verify SKU-wise good / damaged / missing receipt at destination warehouse."""
    transfer = StockTransfer.objects.select_for_update().select_related(
        "source_warehouse", "destination_warehouse"
    ).get(pk=pk)
    if transfer.status != StockTransfer.Status.IN_TRANSIT:
        raise serializers.ValidationError({"detail": "Only in-transit transfers can be received."})
    need_warehouse(user, transfer.destination_warehouse_id)

    receipt_map = {}
    if isinstance(receipts, list):
        for row in receipts:
            try:
                pid = int(row.get("product"))
                good = int(row.get("good_qty", 0))
                damaged = int(row.get("damaged_qty", 0))
                missing = int(row.get("missing_qty", 0))
            except (TypeError, ValueError):
                raise serializers.ValidationError({"detail": "Receipt quantities must be whole numbers."})
            if good < 0 or damaged < 0 or missing < 0:
                raise serializers.ValidationError({"detail": "Receipt quantities cannot be negative."})
            receipt_map[pid] = (good, damaged, missing)

    has_discrepancy = False
    now = timezone.now()
    for line in transfer.lines.select_related("product"):
        if line.product_id in receipt_map:
            good, damaged, missing = receipt_map[line.product_id]
        else:
            good, damaged, missing = line.dispatched_qty, 0, 0

        if good + damaged + missing != line.dispatched_qty:
            raise serializers.ValidationError(
                {
                    "detail": (
                        f"{line.product.sku}: good ({good}) + damaged ({damaged}) + missing ({missing}) "
                        f"must equal dispatched ({line.dispatched_qty})."
                    )
                }
            )
        if damaged > 0 or missing > 0:
            has_discrepancy = True

        dest = _locked_level(line.product, transfer.destination_warehouse)
        if good > 0:
            dest.quantity += good
        if damaged > 0:
            dest.damaged_quantity += damaged
        if good > 0 or damaged > 0:
            dest.save(update_fields=["quantity", "damaged_quantity", "updated_at"])
        if good > 0:
            StockMovement.objects.create(
                product=line.product,
                warehouse=transfer.destination_warehouse,
                movement_type=StockMovement.Type.TRANSFER_IN,
                quantity_change=good,
                balance_after=dest.quantity,
                reference=transfer.number,
                note=f"Transfer received from {transfer.source_warehouse.code}",
                created_by=user,
            )

        line.good_qty = good
        line.damaged_qty = damaged
        line.missing_qty = missing
        line.save(update_fields=["good_qty", "damaged_qty", "missing_qty"])

    transfer.received_by = user
    transfer.received_at = now
    if has_discrepancy:
        transfer.status = StockTransfer.Status.RECEIVED
        transfer.save(update_fields=["status", "received_by", "received_at", "updated_at"])
    else:
        transfer.status = StockTransfer.Status.COMPLETED
        transfer.resolved_by = user
        transfer.completed_at = now
        transfer.save(
            update_fields=["status", "received_by", "received_at", "resolved_by", "completed_at", "updated_at"]
        )
    return transfer


@transaction.atomic
def resolve_transfer(pk: int, user, resolution_note: str = "") -> StockTransfer:
    transfer = StockTransfer.objects.select_for_update().get(pk=pk)
    if transfer.status != StockTransfer.Status.RECEIVED:
        raise serializers.ValidationError(
            {"detail": "Only received transfers with discrepancies can be resolved."}
        )
    need_approver(user, transfer.requested_by_id)
    note = (resolution_note or "").strip()[:255]
    if not note:
        raise serializers.ValidationError({"resolution_note": "Enter a resolution note before closing."})
    transfer.status = StockTransfer.Status.COMPLETED
    transfer.resolution_note = note
    transfer.resolved_by = user
    transfer.completed_at = timezone.now()
    transfer.save(
        update_fields=["status", "resolution_note", "resolved_by", "completed_at", "updated_at"]
    )
    return transfer


@transaction.atomic
def cancel_transfer(pk: int, user) -> StockTransfer:
    transfer = StockTransfer.objects.select_for_update().get(pk=pk)
    if transfer.status not in {StockTransfer.Status.REQUESTED, StockTransfer.Status.APPROVED}:
        raise serializers.ValidationError(
            {"detail": "Dispatched transfers cannot be cancelled. Use a return transfer instead."}
        )
    transfer.status = StockTransfer.Status.CANCELLED
    transfer.save(update_fields=["status", "updated_at"])
    return transfer


class TransferViewSet(viewsets.ModelViewSet):
    serializer_class = TransferSerializer
    queryset = StockTransfer.objects.select_related(
        "source_warehouse",
        "destination_warehouse",
        "requested_by",
        "approved_by",
        "dispatched_by",
        "received_by",
    ).prefetch_related("lines__product")
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        codes = {"list": "inventory.view", "retrieve": "inventory.view"}
        return [HasPermission(codes.get(self.action, "inventory.manage"))]

    def perform_create(self, serializer):
        serializer.save(requested_by=self.request.user)

    def _requested_only(self, transfer):
        if transfer.status != StockTransfer.Status.REQUESTED:
            raise serializers.ValidationError(
                {"detail": "Only transfers in Requested status can be edited or deleted."}
            )

    def perform_update(self, serializer):
        self._requested_only(serializer.instance)
        serializer.save()

    def perform_destroy(self, transfer):
        self._requested_only(transfer)
        transfer.delete()

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        transfer = approve_transfer(self.get_object().pk, request.user)
        return Response(self.get_serializer(transfer).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def dispatch_transfer(self, request, pk=None):
        transfer = dispatch_transfer(
            self.get_object().pk, request.user, request.data.get("quantities")
        )
        return Response(self.get_serializer(transfer).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def receive(self, request, pk=None):
        transfer = receive_transfer(
            self.get_object().pk, request.user, request.data.get("receipts")
        )
        return Response(self.get_serializer(transfer).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        transfer = resolve_transfer(
            self.get_object().pk, request.user, request.data.get("resolution_note", "")
        )
        return Response(self.get_serializer(transfer).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        transfer = cancel_transfer(self.get_object().pk, request.user)
        return Response(self.get_serializer(transfer).data, status=status.HTTP_200_OK)