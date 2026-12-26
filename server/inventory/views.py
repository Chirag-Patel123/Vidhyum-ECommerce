from __future__ import annotations

from django.db import transaction
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import InAppNotification
from accounts.notifications import create_notification_for_roles
from rbac.audit import log_audit_event
from rbac.models import AuditLog
from rbac.permissions import HasPermission

from .models import StockLevel, StockMovement


def _serialize_stock_level(sl: StockLevel) -> dict:
    available = sl.quantity - sl.reserved_quantity
    product = sl.product
    family_name = product.family.name if getattr(product, "family_id", None) and product.family else ""
    attr_vals = []
    if hasattr(product, "attribute_values"):
        attr_vals = [av.value for av in product.attribute_values.all()]
    variant_label = " / ".join(attr_vals)
    return {
        "id": sl.id,
        "product_id": sl.product_id,
        "product_sku": product.sku,
        "product_name": product.name,
        "family_name": family_name,
        "variant_label": variant_label,
        "warehouse_id": sl.warehouse_id,
        "warehouse_code": sl.warehouse.code,
        "warehouse_name": sl.warehouse.name,
        "damaged_quantity": sl.damaged_quantity,
        "rack": sl.rack,
        "shelf": sl.shelf,
        "bin": sl.bin,
        "quantity": sl.quantity,
        "reserved_quantity": sl.reserved_quantity,
        "available_quantity": available,
        "reorder_level": sl.reorder_level,
        "supply_method": product.supply_method,
        "needs_reorder": product.supply_method == "stocked" and available <= sl.reorder_level,
        "updated_at": sl.updated_at.isoformat(),
    }


def _serialize_movement(m: StockMovement) -> dict:
    return {
        "id": m.id,
        "product_sku": m.product.sku,
        "product_name": m.product.name,
        "warehouse_code": m.warehouse.code,
        "movement_type": m.movement_type,
        "quantity_change": m.quantity_change,
        "balance_after": m.balance_after,
        "reference": m.reference,
        "note": m.note,
        "created_by": m.created_by.email if m.created_by else "System",
        "created_at": m.created_at.isoformat(),
    }


class StockLevelListView(APIView):
    permission_classes = [HasPermission("inventory.view")]

    def get(self, request):
        qs = (
            StockLevel.objects.select_related("product", "product__family", "warehouse")
            .prefetch_related("product__attribute_values")
            .order_by("product__sku", "warehouse__code")
        )
        items = [_serialize_stock_level(sl) for sl in qs]
        low_stock_count = sum(1 for i in items if i["needs_reorder"] and i["available_quantity"] > 0)
        out_of_stock_count = sum(1 for i in items if i["supply_method"] == "stocked" and i["available_quantity"] <= 0)
        return Response(
            {
                "stock_levels": items,
                "summary": {
                    "total_skus": len(items),
                    "low_stock_count": low_stock_count,
                    "out_of_stock_count": out_of_stock_count,
                },
            }
        )


class StockMovementListView(APIView):
    permission_classes = [HasPermission("inventory.view")]

    def get(self, request):
        qs = (
            StockMovement.objects.select_related("product", "warehouse", "created_by")
            .order_by("-created_at", "-id")[:30]
        )
        return Response({"movements": [_serialize_movement(m) for m in qs]})


class StockAdjustView(APIView):
    permission_classes = [HasPermission("inventory.manage")]

    def post(self, request, pk: int):
        try:
            delta = int(request.data.get("delta"))
        except (TypeError, ValueError):
            return Response(
                {"detail": "Quantity change (delta) must be a whole number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        places = {
            f: str(request.data.get(f) or "").strip()[:40] for f in ("rack", "shelf", "bin") if f in request.data
        }
        if delta == 0 and request.data.get("reorder_level") in (None, "") and not places:
            return Response(
                {"detail": "Change the quantity or the reorder level."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        movement_type = (request.data.get("movement_type") or StockMovement.Type.ADJUSTMENT).strip()
        valid_types = {choice[0] for choice in StockMovement.Type.choices}
        if movement_type not in valid_types:
            movement_type = StockMovement.Type.ADJUSTMENT

        note = (request.data.get("note") or "").strip()[:255]
        reorder_level_raw = request.data.get("reorder_level")

        with transaction.atomic():
            sl = (
                StockLevel.objects.select_for_update()
                .select_related("product", "warehouse")
                .filter(pk=pk)
                .first()
            )
            if not sl:
                return Response({"detail": "Stock record not found."}, status=status.HTTP_404_NOT_FOUND)

            if delta > 0 and sl.product.supply_method == "made_to_order":
                return Response(
                    {"detail": "Made-to-Order products do not keep stock."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            for field, value in places.items():
                setattr(sl, field, value)

            new_qty = sl.quantity + delta
            if new_qty < sl.reserved_quantity:
                return Response(
                    {"detail": f"Cannot reduce stock below reserved quantity ({sl.reserved_quantity})."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            sl.quantity = new_qty
            update_fields = ["quantity", "updated_at"]
            if reorder_level_raw is not None and str(reorder_level_raw).strip() != "":
                try:
                    rl = max(0, int(reorder_level_raw))
                    sl.reorder_level = rl
                    update_fields.append("reorder_level")
                except (TypeError, ValueError):
                    pass
            sl.save(update_fields=[*update_fields, *places])

            movement = None if delta == 0 else StockMovement.objects.create(
                product=sl.product,
                warehouse=sl.warehouse,
                movement_type=movement_type,
                quantity_change=delta,
                balance_after=new_qty,
                reference="MANUAL",
                note=note or "Manual stock adjustment",
                created_by=request.user,
            )

        available = sl.quantity - sl.reserved_quantity
        if sl.product.supply_method == "stocked" and available <= sl.reorder_level:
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

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="stock_level",
            target_id=str(sl.id),
            target_label=f"{sl.product.sku} @ {sl.warehouse.code}",
            details={"delta": delta, "balance_after": new_qty, "note": note},
            request=request,
        )

        return Response(
            {
                "stock_level": _serialize_stock_level(sl),
                "movement": _serialize_movement(movement) if movement else None,
            },
            status=status.HTTP_200_OK,
        )