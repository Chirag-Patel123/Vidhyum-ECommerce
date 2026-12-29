"""Admin APIs for Coupons and Returns, Replacements & Refunds (RMA)."""
from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from accounts.models import InAppNotification
from accounts.notifications import create_notification_for_user
from rbac.permissions import HasPermission

from .models import Coupon, Order, OrderItem, Payment, ReturnItem, ReturnRequest


# --------------------------------------------------------------------------
# Shared coupon evaluator (used by storefront + checkout + order creation)
# --------------------------------------------------------------------------
def evaluate_coupon(code: str, subtotal: Decimal) -> tuple[Coupon | None, Decimal, str]:
    """Validate a coupon code against an order subtotal.

    Returns (coupon_obj_or_none, discount_amount, message).
    """
    clean = str(code or "").strip().upper()
    if not clean:
        return None, Decimal("0.00"), "Please enter a coupon code."

    coupon = Coupon.objects.filter(code__iexact=clean).first()
    if not coupon or not coupon.is_active:
        return None, Decimal("0.00"), "Invalid or inactive coupon code."

    now = timezone.now()
    if coupon.start_date and coupon.start_date > now:
        return None, Decimal("0.00"), f"Coupon {coupon.code} is not active yet."
    if coupon.end_date and coupon.end_date < now:
        return None, Decimal("0.00"), f"Coupon {coupon.code} has expired."
    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        return None, Decimal("0.00"), f"Coupon {coupon.code} has reached its usage limit."
    if subtotal < (coupon.min_order_amount or Decimal("0.00")):
        return (
            None,
            Decimal("0.00"),
            f"Minimum order of ₹{int(coupon.min_order_amount)} required for {coupon.code}.",
        )

    if coupon.discount_type == Coupon.DiscountType.PERCENT:
        discount = (subtotal * coupon.discount_value / Decimal("100")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        if coupon.max_discount_amount is not None:
            discount = min(discount, coupon.max_discount_amount)
    else:
        discount = Decimal(coupon.discount_value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    discount = min(discount, subtotal)
    if discount <= 0:
        return None, Decimal("0.00"), "Coupon discount is zero for this cart."

    return coupon, discount, f"Coupon {coupon.code} applied! You saved ₹{discount:,.2f}."


# --------------------------------------------------------------------------
# Coupons Admin ViewSet
# --------------------------------------------------------------------------
class CouponSerializer(serializers.ModelSerializer):
    effective_status = serializers.SerializerMethodField()

    class Meta:
        model = Coupon
        fields = [
            "id",
            "code",
            "description",
            "discount_type",
            "discount_value",
            "min_order_amount",
            "max_discount_amount",
            "usage_limit",
            "used_count",
            "start_date",
            "end_date",
            "is_active",
            "effective_status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "used_count", "effective_status", "created_at", "updated_at"]

    def get_effective_status(self, obj: Coupon) -> str:
        if not obj.is_active:
            return "inactive"
        now = timezone.now()
        if obj.start_date and obj.start_date > now:
            return "scheduled"
        if obj.end_date and obj.end_date < now:
            return "expired"
        if obj.usage_limit is not None and obj.used_count >= obj.usage_limit:
            return "exhausted"
        return "active"

    def validate_code(self, value: str) -> str:
        clean = str(value or "").strip().upper()
        if not clean:
            raise serializers.ValidationError("Coupon code is required.")
        return clean

    def validate(self, attrs):
        dtype = attrs.get("discount_type", getattr(self.instance, "discount_type", Coupon.DiscountType.PERCENT))
        dval = attrs.get("discount_value", getattr(self.instance, "discount_value", Decimal("0")))
        if dval <= 0:
            raise serializers.ValidationError({"discount_value": "Discount value must be greater than 0."})
        if dtype == Coupon.DiscountType.PERCENT and dval > 90:
            raise serializers.ValidationError({"discount_value": "Percentage discount cannot exceed 90%."})
        return attrs


class CouponAdminViewSet(viewsets.ModelViewSet):
    serializer_class = CouponSerializer
    queryset = Coupon.objects.all()
    permission_classes = [HasPermission("orders.manage")]
    pagination_class = None


# --------------------------------------------------------------------------
# Returns / Replacements / Refunds Admin ViewSet
# --------------------------------------------------------------------------
class ReturnItemSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source="order_item.sku", read_only=True)
    name = serializers.CharField(source="order_item.name", read_only=True)
    unit_price = serializers.DecimalField(source="order_item.unit_price", max_digits=12, decimal_places=2, read_only=True)
    ordered_qty = serializers.IntegerField(source="order_item.quantity", read_only=True)
    image_url = serializers.CharField(source="order_item.image_url", read_only=True)

    class Meta:
        model = ReturnItem
        fields = ["id", "order_item", "sku", "name", "unit_price", "ordered_qty", "image_url", "quantity", "condition", "refund_line_total"]


class ReturnRequestSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="order.order_number", read_only=True)
    order_total = serializers.DecimalField(source="order.total", max_digits=12, decimal_places=2, read_only=True)
    order_payment_method = serializers.CharField(source="order.payment_method", read_only=True)
    order_payment_status = serializers.CharField(source="order.payment_status", read_only=True)
    customer_name = serializers.CharField(source="order.customer_name", read_only=True)
    customer_email = serializers.CharField(source="order.customer_email", read_only=True)
    reviewed_by_email = serializers.SerializerMethodField()
    items = ReturnItemSerializer(many=True, read_only=True)

    class Meta:
        model = ReturnRequest
        fields = [
            "id",
            "rma_number",
            "order",
            "order_number",
            "order_total",
            "order_payment_method",
            "order_payment_status",
            "customer_name",
            "customer_email",
            "request_type",
            "reason",
            "description",
            "evidence_urls",
            "payout_details",
            "status",
            "resolution_note",
            "reviewed_by_email",
            "reviewed_at",
            "refund_amount",
            "refund_method",
            "refund_reference",
            "refunded_at",
            "credit_note_number",
            "restocked",
            "items",
            "created_at",
            "updated_at",
        ]

    def get_reviewed_by_email(self, obj: ReturnRequest) -> str:
        return obj.reviewed_by.email if obj.reviewed_by else ""


def serialize_return_for_buyer(r: ReturnRequest) -> dict:
    return {
        "id": r.id,
        "rmaNumber": r.rma_number,
        "orderNumber": r.order.order_number,
        "orderTotal": float(r.order.total),
        "requestType": r.request_type,
        "reason": r.reason,
        "description": r.description,
        "evidenceUrls": list(r.evidence_urls or []),
        "payoutDetails": dict(r.payout_details or {}),
        "status": r.status,
        "resolutionNote": r.resolution_note,
        "refundAmount": float(r.refund_amount or 0),
        "refundMethod": r.refund_method,
        "refundReference": r.refund_reference,
        "refundedAt": r.refunded_at.isoformat() if r.refunded_at else None,
        "creditNoteNumber": r.credit_note_number,
        "createdAt": r.created_at.isoformat(),
        "items": [
            {
                "id": it.id,
                "orderItemId": it.order_item_id,
                "sku": it.order_item.sku,
                "name": it.order_item.name,
                "quantity": it.quantity,
                "condition": it.condition,
                "refundLineTotal": float(it.refund_line_total or 0),
            }
            for it in r.items.all()
        ],
    }


def _restock_return_items(rma: ReturnRequest, actor) -> int:
    """Restock returned items once (good -> sellable qty, damaged/defective -> damaged_quantity)."""
    from inventory.models import StockLevel, StockMovement, Warehouse

    if rma.restocked:
        return 0
    warehouse = Warehouse.objects.filter(code="MAIN").first() or Warehouse.objects.first()
    if not warehouse:
        return 0

    count = 0
    for it in rma.items.select_related("order_item__product").all():
        prod = it.order_item.product
        if not prod or it.quantity <= 0:
            continue
        sl, _ = StockLevel.objects.select_for_update().get_or_create(
            product=prod,
            warehouse=warehouse,
            defaults={"quantity": 0, "reorder_level": 10},
        )
        if it.condition == ReturnItem.Condition.UNOPENED:
            sl.quantity += it.quantity
            sl.save(update_fields=["quantity", "updated_at"])
            StockMovement.objects.create(
                product=prod,
                warehouse=warehouse,
                movement_type=StockMovement.Type.ADJUSTMENT,
                quantity_change=it.quantity,
                balance_after=sl.quantity,
                reference=rma.rma_number,
                note=f"RMA restock (resellable): {rma.rma_number}",
                created_by=actor,
            )
        else:
            # Damaged / defective / opened returns go to quarantine (damaged_quantity)
            # without changing sellable stock. Skip StockMovement when sellable delta is 0
            # because stock_movement_not_zero forbids quantity_change=0.
            sl.damaged_quantity = (sl.damaged_quantity or 0) + it.quantity
            sl.save(update_fields=["damaged_quantity", "updated_at"])
        count += 1

    rma.restocked = True
    rma.save(update_fields=["restocked", "updated_at"])
    return count


class ReturnRequestAdminViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ReturnRequestSerializer
    permission_classes = [HasPermission("orders.view")]
    pagination_class = None

    def get_queryset(self):
        qs = (
            ReturnRequest.objects.select_related("order", "user", "reviewed_by")
            .prefetch_related("items__order_item")
            .all()
        )
        st = (self.request.query_params.get("status") or "").strip()
        if st:
            qs = qs.filter(status=st)
        rtype = (self.request.query_params.get("request_type") or "").strip()
        if rtype:
            qs = qs.filter(request_type=rtype)
        return qs

    @action(detail=True, methods=["patch"], permission_classes=[HasPermission("orders.manage")])
    def review(self, request, pk=None):
        rma = self.get_object()
        decision = str(request.data.get("decision") or "").strip().lower()
        note = str(request.data.get("note") or "").strip()
        if decision not in {"approve", "reject"}:
            return Response({"detail": "decision must be 'approve' or 'reject'."}, status=status.HTTP_400_BAD_REQUEST)
        if decision == "reject" and not note:
            return Response({"detail": "Please provide a reason for rejecting this request."}, status=status.HTTP_400_BAD_REQUEST)

        rma.status = ReturnRequest.Status.APPROVED if decision == "approve" else ReturnRequest.Status.REJECTED
        rma.resolution_note = note or rma.resolution_note
        rma.reviewed_by = request.user
        rma.reviewed_at = timezone.now()
        rma.save(update_fields=["status", "resolution_note", "reviewed_by", "reviewed_at", "updated_at"])

        if rma.user:
            create_notification_for_user(
                rma.user,
                category=InAppNotification.CATEGORY_SYSTEM,
                title=f"Return Request {rma.rma_number} {decision.title()}d",
                message=note or f"Your request for order {rma.order.order_number} was {decision}d.",
                link="/account",
            )
        return Response(self.get_serializer(rma).data)

    @action(detail=True, methods=["patch"], permission_classes=[HasPermission("orders.manage")], url_path="status")
    def update_status(self, request, pk=None):
        rma = self.get_object()
        new_status = str(request.data.get("status") or "").strip()
        note = str(request.data.get("note") or "").strip()
        restock_now = bool(request.data.get("restock"))

        valid = {c[0] for c in ReturnRequest.Status.choices}
        if new_status not in valid:
            return Response({"detail": "Invalid status."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            rma.status = new_status
            if note:
                rma.resolution_note = note
            rma.save(update_fields=["status", "resolution_note", "updated_at"])
            if restock_now and not rma.restocked:
                _restock_return_items(rma, request.user)

        return Response(self.get_serializer(rma).data)

    @action(detail=True, methods=["post"], permission_classes=[HasPermission("orders.manage")])
    def refund(self, request, pk=None):
        rma = self.get_object()
        order = rma.order
        raw_amount = request.data.get("refundAmount")
        try:
            amount = Decimal(str(raw_amount if raw_amount is not None else rma.refund_amount)).quantize(Decimal("0.01"))
        except Exception:
            return Response({"detail": "Enter a valid refund amount."}, status=status.HTTP_400_BAD_REQUEST)

        if amount <= 0 or amount > order.total:
            return Response(
                {"detail": f"Refund amount must be between ₹0.01 and ₹{order.total}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        refund_method = str(request.data.get("refundMethod") or ReturnRequest.RefundMethod.ORIGINAL_PAYMENT).strip()
        refund_ref = str(request.data.get("refundReference") or "").strip()
        note = str(request.data.get("note") or "").strip()
        restock_now = bool(request.data.get("restock"))

        with transaction.atomic():
            rma.refund_amount = amount
            rma.refund_method = refund_method
            rma.refund_reference = refund_ref
            rma.refunded_at = timezone.now()
            rma.status = ReturnRequest.Status.REFUNDED
            if not rma.credit_note_number:
                rma.credit_note_number = f"CN-{rma.rma_number.replace('RMA-', '')}"
            if note:
                rma.resolution_note = note
            rma.save()

            if restock_now and not rma.restocked:
                _restock_return_items(rma, request.user)

            # Calculate cumulative refunded amount across all refunded RMAs for this order
            total_refunded = (
                ReturnRequest.objects.filter(
                    order=order,
                    status__in=[ReturnRequest.Status.REFUNDED, ReturnRequest.Status.COMPLETED],
                ).aggregate(s=Sum("refund_amount"))["s"]
                or Decimal("0.00")
            )
            if total_refunded >= order.total:
                order.payment_status = Order.PaymentStatus.REFUNDED
                Payment.objects.filter(order=order, status=Payment.Status.CAPTURED).update(
                    status=Payment.Status.REFUNDED, updated_at=timezone.now()
                )
            else:
                order.payment_status = Order.PaymentStatus.PARTIALLY_REFUNDED
            order.save(update_fields=["payment_status", "updated_at"])

        if rma.user:
            create_notification_for_user(
                rma.user,
                category=InAppNotification.CATEGORY_SYSTEM,
                title=f"Refund Processed — {rma.rma_number}",
                message=f"₹{amount:,.2f} refunded for order {order.order_number}. Credit Note: {rma.credit_note_number}.",
                link="/account",
            )
        return Response(self.get_serializer(rma).data)
