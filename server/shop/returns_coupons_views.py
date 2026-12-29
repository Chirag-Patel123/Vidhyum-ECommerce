"""Public/buyer storefront endpoints for Coupons and Returns/Replacements/Refunds."""
from __future__ import annotations

from decimal import Decimal
from pathlib import Path
import uuid

from django.conf import settings
from django.db import transaction
from django.db.models import F, Q, Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from orders.models import Coupon, Order, OrderItem, ReturnItem, ReturnRequest
from orders.returns_views import evaluate_coupon, serialize_return_for_buyer


class ShopActiveCouponsView(APIView):
    """List currently active, non-expired coupons buyers can apply at cart/checkout."""

    permission_classes = [AllowAny]

    def get(self, request):
        now = timezone.now()
        qs = (
            Coupon.objects.filter(is_active=True)
            .filter(Q(start_date__isnull=True) | Q(start_date__lte=now))
            .filter(Q(end_date__isnull=True) | Q(end_date__gte=now))
            .order_by("-created_at")
        )
        coupons = []
        for c in qs:
            if c.usage_limit is not None and c.used_count >= c.usage_limit:
                continue
            coupons.append(
                {
                    "code": c.code,
                    "description": c.description,
                    "discountType": c.discount_type,
                    "discountValue": float(c.discount_value),
                    "minOrderAmount": float(c.min_order_amount or 0),
                    "maxDiscountAmount": float(c.max_discount_amount) if c.max_discount_amount is not None else None,
                    "endDate": c.end_date.isoformat() if c.end_date else None,
                }
            )
        return Response({"coupons": coupons})


class ShopValidateCouponView(APIView):
    """Validate a coupon code against a given cart subtotal."""

    permission_classes = [AllowAny]

    def post(self, request):
        code = str(request.data.get("code") or "").strip().upper()
        try:
            subtotal = Decimal(str(request.data.get("subtotal") or "0"))
        except Exception:
            subtotal = Decimal("0")

        coupon, discount, message = evaluate_coupon(code, subtotal)
        if not coupon:
            return Response({"valid": False, "message": message}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "valid": True,
                "code": coupon.code,
                "description": coupon.description,
                "discountType": coupon.discount_type,
                "discountValue": float(coupon.discount_value),
                "discountAmount": float(discount),
                "minOrderAmount": float(coupon.min_order_amount or 0),
                "maxDiscountAmount": float(coupon.max_discount_amount) if coupon.max_discount_amount is not None else None,
                "message": message,
            }
        )


class ShopReturnsView(APIView):
    """Buyer list & creation of Return / Replacement / Refund requests."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = (
            ReturnRequest.objects.select_related("order")
            .prefetch_related("items__order_item")
            .filter(Q(user=request.user) | Q(order__user=request.user))
            .order_by("-created_at")
        )
        return Response({"returns": [serialize_return_for_buyer(r) for r in qs]})

    def post(self, request):
        data = request.data or {}
        order_ref = str(data.get("orderId") or data.get("orderNumber") or "").strip()
        order = (
            Order.objects.prefetch_related("items")
            .filter(user=request.user)
            .filter(Q(order_number=order_ref) | (Q(pk=int(order_ref)) if order_ref.isdigit() else Q(pk=-1)))
            .first()
        )
        if not order:
            return Response({"message": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        if order.status != Order.Status.DELIVERED:
            return Response(
                {"message": "Returns or replacements can only be requested for delivered orders."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        request_type = str(data.get("requestType") or ReturnRequest.RequestType.RETURN_REFUND).strip()
        reason = str(data.get("reason") or ReturnRequest.Reason.DAMAGED).strip()
        description = str(data.get("description") or "").strip()
        evidence_urls = data.get("evidenceUrls") or []
        if not isinstance(evidence_urls, list):
            evidence_urls = []
        payout_details = data.get("payoutDetails") or {}
        if not isinstance(payout_details, dict):
            payout_details = {}

        raw_items = data.get("items") or []
        if not raw_items:
            return Response({"message": "Please select at least one item to return or replace."}, status=status.HTTP_400_BAD_REQUEST)

        valid_types = {c[0] for c in ReturnRequest.RequestType.choices}
        valid_reasons = {c[0] for c in ReturnRequest.Reason.choices}
        if request_type not in valid_types:
            request_type = ReturnRequest.RequestType.RETURN_REFUND
        if reason not in valid_reasons:
            reason = ReturnRequest.Reason.OTHER

        with transaction.atomic():
            rma = ReturnRequest.objects.create(
                order=order,
                user=request.user,
                request_type=request_type,
                reason=reason,
                description=description,
                evidence_urls=evidence_urls[:6],
                payout_details=payout_details,
                status=ReturnRequest.Status.REQUESTED,
            )

            refund_total = Decimal("0.00")
            created_items = 0
            for entry in raw_items:
                item_id = entry.get("orderItemId") or entry.get("id")
                sku = str(entry.get("sku") or "").strip()
                try:
                    qty = int(entry.get("quantity") or 0)
                except (TypeError, ValueError):
                    qty = 0
                if qty < 1:
                    continue

                oi = None
                if item_id and str(item_id).isdigit():
                    oi = order.items.filter(pk=int(item_id)).first()
                if not oi and sku:
                    oi = order.items.filter(sku__iexact=sku).first()
                if not oi:
                    continue

                # Check remaining returnable qty (exclude rejected/cancelled RMAs)
                already_requested = (
                    ReturnItem.objects.filter(
                        order_item=oi,
                    )
                    .exclude(return_request__status__in=[ReturnRequest.Status.REJECTED, ReturnRequest.Status.CANCELLED])
                    .exclude(return_request=rma)
                    .aggregate(s=Sum("quantity"))["s"]
                    or 0
                )
                remaining = oi.quantity - already_requested
                if qty > remaining:
                    transaction.set_rollback(True)
                    return Response(
                        {"message": f"Only {remaining} unit(s) of {oi.name} are eligible for return/replacement."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                cond = str(entry.get("condition") or ReturnItem.Condition.DAMAGED).strip()
                if cond not in {c[0] for c in ReturnItem.Condition.choices}:
                    cond = ReturnItem.Condition.DAMAGED

                # Pro-rata discount share per line if order had a coupon discount
                line_gross = oi.unit_price * qty
                if order.subtotal > 0 and order.discount_amount > 0:
                    ratio = order.discount_amount / order.subtotal
                    line_refund = (line_gross * (Decimal("1") - ratio)).quantize(Decimal("0.01"))
                else:
                    line_refund = line_gross

                ReturnItem.objects.create(
                    return_request=rma,
                    order_item=oi,
                    quantity=qty,
                    condition=cond,
                    refund_line_total=line_refund,
                )
                refund_total += line_refund
                created_items += 1

            if created_items == 0:
                transaction.set_rollback(True)
                return Response({"message": "No valid items selected."}, status=status.HTTP_400_BAD_REQUEST)

            rma.refund_amount = min(refund_total, order.total) if request_type != ReturnRequest.RequestType.REPLACEMENT else Decimal("0.00")
            rma.save(update_fields=["refund_amount", "updated_at"])

        rma = ReturnRequest.objects.select_related("order").prefetch_related("items__order_item").get(pk=rma.pk)
        return Response(
            {
                "returnRequest": serialize_return_for_buyer(rma),
                "message": f"Return request {rma.rma_number} submitted successfully.",
            },
            status=status.HTTP_201_CREATED,
        )


class ShopReturnCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, rma_number: str):
        rma = ReturnRequest.objects.filter(
            Q(user=request.user) | Q(order__user=request.user),
            rma_number=rma_number,
        ).first()
        if not rma:
            return Response({"message": "Return request not found."}, status=status.HTTP_404_NOT_FOUND)
        if rma.status != ReturnRequest.Status.REQUESTED:
            return Response(
                {"message": "Only pending (requested) returns can be cancelled."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        rma.status = ReturnRequest.Status.CANCELLED
        rma.save(update_fields=["status", "updated_at"])
        return Response({"returnRequest": serialize_return_for_buyer(rma), "message": "Return request cancelled."})


class ShopReturnEvidenceUploadView(APIView):
    """Upload photo/video evidence for a damaged/wrong-item return request."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        upload = request.FILES.get("file")
        if not upload:
            return Response({"message": "No file provided."}, status=status.HTTP_400_BAD_REQUEST)

        allowed_ext = {".png", ".jpg", ".jpeg", ".webp", ".mp4", ".webm", ".pdf"}
        ext = Path(upload.name).suffix.lower()
        if ext not in allowed_ext:
            return Response(
                {"message": "Unsupported file type. Use PNG, JPG, WEBP, MP4, WebM, or PDF."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if upload.size > 10 * 1024 * 1024:
            return Response({"message": "File too large. Max size is 10 MB."}, status=status.HTTP_400_BAD_REQUEST)

        safe_name = f"rma-{uuid.uuid4().hex[:10]}{ext}"
        data = upload.read()
        repo_root = Path(settings.BASE_DIR).parent
        for rel in ("public/uploads/returns", "admin-dashboard/public/uploads/returns"):
            dest_dir = repo_root / rel
            dest_dir.mkdir(parents=True, exist_ok=True)
            (dest_dir / safe_name).write_bytes(data)

        return Response(
            {"url": f"/uploads/returns/{safe_name}", "fileName": upload.name},
            status=status.HTTP_201_CREATED,
        )
