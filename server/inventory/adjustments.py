"""Stock Adjustment Management (Draft -> Pending Approval -> Approved / Rejected).

Supports:
  * increase        -> Physical count > System qty (adds difference to sellable stock).
  * decrease        -> Physical count < System qty (cannot dip below reserved_quantity).
  * good_to_damaged -> Moves units from sellable stock to damaged_quantity.
  * damaged_to_good -> Moves units from damaged_quantity back to sellable stock.

Rules:
  * Reason is mandatory.
  * Approval is required before inventory changes.
  * Approved / rejected records are immutable (no edit/delete).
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
from .models import StockAdjustment, StockAdjustmentLine, StockLevel, StockMovement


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


class AdjustmentLineSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source="product.sku", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta:
        model = StockAdjustmentLine
        fields = [
            "id",
            "product",
            "sku",
            "product_name",
            "system_qty",
            "actual_qty",
            "difference",
            "condition_qty",
            "remarks",
        ]
        read_only_fields = ["id", "system_qty", "difference"]


class AdjustmentSerializer(serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    lines = AdjustmentLineSerializer(many=True, allow_empty=False)
    warehouse_name = serializers.CharField(source="warehouse.name", read_only=True)
    warehouse_code = serializers.CharField(source="warehouse.code", read_only=True)
    created_by_email = serializers.SerializerMethodField()
    approved_by_email = serializers.SerializerMethodField()

    class Meta:
        model = StockAdjustment
        fields = [
            "id",
            "number",
            "adjustment_date",
            "warehouse",
            "warehouse_code",
            "warehouse_name",
            "adjustment_type",
            "reason",
            "remarks",
            "rejection_note",
            "status",
            "created_by_email",
            "approved_by_email",
            "approved_at",
            "lines",
        ]
        read_only_fields = ["status", "rejection_note", "approved_at"]

    def get_created_by_email(self, obj):
        return obj.created_by.email if obj.created_by else ""

    def get_approved_by_email(self, obj):
        return obj.approved_by.email if obj.approved_by else ""

    def validate(self, attrs):
        def current(name):
            return attrs.get(name, getattr(self.instance, name, None))

        warehouse = current("warehouse")
        adj_type = current("adjustment_type")
        reason = (current("reason") or "").strip()
        if not reason:
            raise serializers.ValidationError({"reason": "Adjustment reason is mandatory."})
        if not warehouse or not warehouse.is_active:
            raise serializers.ValidationError({"warehouse": "Choose an active warehouse."})

        lines = attrs.get("lines")
        if lines is not None:
            product_ids = [row["product"].pk for row in lines]
            if len(set(product_ids)) != len(product_ids):
                raise serializers.ValidationError(
                    {"lines": "Duplicate SKU rows are not allowed in one adjustment."}
                )
            for row in lines:
                product = row["product"]
                if product.supply_method == "made_to_order":
                    raise serializers.ValidationError(
                        {"lines": f"{product.sku} is Made-to-Order and keeps no stock."}
                    )
                sl = StockLevel.objects.filter(product=product, warehouse=warehouse).first()
                sys_qty = sl.quantity if sl else 0
                dmg_qty = sl.damaged_quantity if sl else 0
                res_qty = sl.reserved_quantity if sl else 0

                if adj_type in {StockAdjustment.Type.INCREASE, StockAdjustment.Type.DECREASE}:
                    actual = int(row.get("actual_qty", 0))
                    diff = actual - sys_qty
                    if adj_type == StockAdjustment.Type.INCREASE and diff <= 0:
                        raise serializers.ValidationError(
                            {
                                "lines": (
                                    f"{product.sku}: actual quantity ({actual}) must be greater "
                                    f"than system quantity ({sys_qty}) for Increase Stock."
                                )
                            }
                        )
                    if adj_type == StockAdjustment.Type.DECREASE:
                        if diff >= 0:
                            raise serializers.ValidationError(
                                {
                                    "lines": (
                                        f"{product.sku}: actual quantity ({actual}) must be less "
                                        f"than system quantity ({sys_qty}) for Decrease Stock."
                                    )
                                }
                            )
                        if actual < res_qty:
                            raise serializers.ValidationError(
                                {
                                    "lines": (
                                        f"{product.sku}: cannot reduce stock below reserved "
                                        f"quantity ({res_qty})."
                                    )
                                }
                            )
                else:
                    cond_qty = int(row.get("condition_qty", 0))
                    if cond_qty < 1:
                        raise serializers.ValidationError(
                            {"lines": f"{product.sku}: condition quantity must be at least 1."}
                        )
                    if adj_type == StockAdjustment.Type.GOOD_TO_DAMAGED:
                        avail = sys_qty - res_qty
                        if cond_qty > avail:
                            raise serializers.ValidationError(
                                {
                                    "lines": (
                                        f"{product.sku}: only {max(0, avail)} available sellable "
                                        f"unit(s) can be marked damaged."
                                    )
                                }
                            )
                    elif adj_type == StockAdjustment.Type.DAMAGED_TO_GOOD and cond_qty > dmg_qty:
                        raise serializers.ValidationError(
                            {
                                "lines": (
                                    f"{product.sku}: only {dmg_qty} damaged unit(s) available "
                                    "to convert back to good stock."
                                )
                            }
                        )
        return attrs

    def _build_lines(self, adjustment, lines_data):
        objs = []
        for row in lines_data:
            sl = StockLevel.objects.filter(product=row["product"], warehouse=adjustment.warehouse).first()
            sys_qty = sl.quantity if sl else 0
            if adjustment.adjustment_type in {
                StockAdjustment.Type.INCREASE,
                StockAdjustment.Type.DECREASE,
            }:
                actual = int(row.get("actual_qty", 0))
                objs.append(
                    StockAdjustmentLine(
                        adjustment=adjustment,
                        product=row["product"],
                        system_qty=sys_qty,
                        actual_qty=actual,
                        difference=actual - sys_qty,
                        condition_qty=0,
                        remarks=row.get("remarks", ""),
                    )
                )
            else:
                cond_qty = int(row.get("condition_qty", 0))
                diff = -cond_qty if adjustment.adjustment_type == StockAdjustment.Type.GOOD_TO_DAMAGED else cond_qty
                objs.append(
                    StockAdjustmentLine(
                        adjustment=adjustment,
                        product=row["product"],
                        system_qty=sys_qty,
                        actual_qty=sys_qty + diff,
                        difference=diff,
                        condition_qty=cond_qty,
                        remarks=row.get("remarks", ""),
                    )
                )
        StockAdjustmentLine.objects.bulk_create(objs)

    @transaction.atomic
    def create(self, data):
        lines = data.pop("lines")
        adjustment = StockAdjustment.objects.create(**data)
        self._build_lines(adjustment, lines)
        return adjustment

    @transaction.atomic
    def update(self, adjustment, data):
        lines = data.pop("lines", None)
        adjustment = super().update(adjustment, data)
        if lines is not None:
            adjustment.lines.all().delete()
            self._build_lines(adjustment, lines)
        return adjustment


@transaction.atomic
def submit_adjustment(pk: int) -> StockAdjustment:
    adj = StockAdjustment.objects.select_for_update().get(pk=pk)
    if adj.status != StockAdjustment.Status.DRAFT:
        raise serializers.ValidationError({"detail": "Only draft adjustments can be submitted."})
    adj.status = StockAdjustment.Status.PENDING_APPROVAL
    adj.save(update_fields=["status", "updated_at"])
    return adj


@transaction.atomic
def approve_adjustment(pk: int, user) -> StockAdjustment:
    adj = StockAdjustment.objects.select_for_update().select_related("warehouse").get(pk=pk)
    if adj.status not in {StockAdjustment.Status.DRAFT, StockAdjustment.Status.PENDING_APPROVAL}:
        raise serializers.ValidationError({"detail": "This adjustment is already finalized."})

    need_approver(user, adj.created_by_id)
    for line in adj.lines.select_related("product"):
        sl = _locked_level(line.product, adj.warehouse)
        if adj.adjustment_type in {StockAdjustment.Type.INCREASE, StockAdjustment.Type.DECREASE}:
            delta = line.actual_qty - line.system_qty  # apply the counted difference
            new_qty = sl.quantity + delta
            if new_qty < sl.reserved_quantity:
                raise serializers.ValidationError(
                    {
                        "detail": (
                            f"{line.product.sku}: cannot reduce stock below reserved "
                            f"quantity ({sl.reserved_quantity})."
                        )
                    }
                )
            sl.quantity = new_qty
            sl.save(update_fields=["quantity", "updated_at"])
            if delta != 0:
                StockMovement.objects.create(
                    product=line.product,
                    warehouse=adj.warehouse,
                    movement_type=StockMovement.Type.ADJUSTMENT,
                    quantity_change=delta,
                    balance_after=sl.quantity,
                    reference=adj.number,
                    note=f"{adj.get_adjustment_type_display()}: {adj.reason}",
                    created_by=user,
                )
        elif adj.adjustment_type == StockAdjustment.Type.GOOD_TO_DAMAGED:
            available = sl.quantity - sl.reserved_quantity
            if line.condition_qty > available:
                raise serializers.ValidationError(
                    {
                        "detail": (
                            f"{line.product.sku}: only {max(0, available)} sellable unit(s) available."
                        )
                    }
                )
            sl.quantity -= line.condition_qty
            sl.damaged_quantity += line.condition_qty
            sl.save(update_fields=["quantity", "damaged_quantity", "updated_at"])
            StockMovement.objects.create(
                product=line.product,
                warehouse=adj.warehouse,
                movement_type=StockMovement.Type.DAMAGED_CONVERSION,
                quantity_change=-line.condition_qty,
                balance_after=sl.quantity,
                reference=adj.number,
                note=f"Good to Damaged: {adj.reason}",
                created_by=user,
            )
        elif adj.adjustment_type == StockAdjustment.Type.DAMAGED_TO_GOOD:
            if line.condition_qty > sl.damaged_quantity:
                raise serializers.ValidationError(
                    {
                        "detail": (
                            f"{line.product.sku}: only {sl.damaged_quantity} damaged unit(s) available."
                        )
                    }
                )
            sl.damaged_quantity -= line.condition_qty
            sl.quantity += line.condition_qty
            sl.save(update_fields=["quantity", "damaged_quantity", "updated_at"])
            StockMovement.objects.create(
                product=line.product,
                warehouse=adj.warehouse,
                movement_type=StockMovement.Type.DAMAGED_CONVERSION,
                quantity_change=line.condition_qty,
                balance_after=sl.quantity,
                reference=adj.number,
                note=f"Damaged to Good: {adj.reason}",
                created_by=user,
            )
        _notify_low_stock(sl)

    adj.status = StockAdjustment.Status.APPROVED
    adj.approved_by = user
    adj.approved_at = timezone.now()
    adj.save(update_fields=["status", "approved_by", "approved_at", "updated_at"])
    return adj


@transaction.atomic
def reject_adjustment(pk: int, user, note: str = "") -> StockAdjustment:
    adj = StockAdjustment.objects.select_for_update().get(pk=pk)
    if adj.status not in {StockAdjustment.Status.DRAFT, StockAdjustment.Status.PENDING_APPROVAL}:
        raise serializers.ValidationError({"detail": "This adjustment is already finalized."})
    need_approver(user, adj.created_by_id)
    adj.status = StockAdjustment.Status.REJECTED
    adj.rejection_note = (note or "").strip()[:255]
    adj.approved_by = user
    adj.approved_at = timezone.now()
    adj.save(update_fields=["status", "rejection_note", "approved_by", "approved_at", "updated_at"])
    return adj


class AdjustmentViewSet(viewsets.ModelViewSet):
    serializer_class = AdjustmentSerializer
    queryset = StockAdjustment.objects.select_related(
        "warehouse", "created_by", "approved_by"
    ).prefetch_related("lines__product")
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        codes = {"list": "inventory.view", "retrieve": "inventory.view"}
        return [HasPermission(codes.get(self.action, "inventory.manage"))]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def _draft_only(self, adj):
        if adj.status != StockAdjustment.Status.DRAFT:
            raise serializers.ValidationError(
                {"detail": "Only draft adjustments can be edited or deleted."}
            )

    def perform_update(self, serializer):
        self._draft_only(serializer.instance)
        serializer.save()

    def perform_destroy(self, adj):
        self._draft_only(adj)
        adj.delete()

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        adj = submit_adjustment(self.get_object().pk)
        return Response(self.get_serializer(adj).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        adj = approve_adjustment(self.get_object().pk, request.user)
        return Response(self.get_serializer(adj).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        adj = reject_adjustment(
            self.get_object().pk, request.user, request.data.get("rejection_note", "")
        )
        return Response(self.get_serializer(adj).data, status=status.HTTP_200_OK)