from __future__ import annotations

from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import InAppNotification
from accounts.notifications import create_notification_for_user
from core.models import CompanyProfile
from rbac.audit import log_audit_event
from rbac.models import AuditLog
from rbac.permissions import HasPermission

from .models import Invoice, Order, OrderItem, OrderStatusHistory, Payment
from .serializers import (
    InvoiceSerializer,
    OrderSerializer,
    OrderStatusUpdateSerializer,
    PaymentSerializer,
    PaymentVerifySerializer,
)


def _ensure_invoice(order: Order) -> Invoice:
    existing = Invoice.objects.filter(order=order).first()
    if existing:
        return existing
    profile = CompanyProfile.load()
    seller_snapshot = {
        "name": profile.name,
        "gstin": profile.gstin,
        "email": profile.email,
        "phone": profile.phone,
        "address": profile.address,
    }
    inv_num = f"INV-{order.order_number.replace('VDH-', '')}"
    return Invoice.objects.create(
        order=order,
        invoice_number=inv_num,
        issued_at=timezone.now(),
        seller_snapshot=seller_snapshot,
    )


class OrderViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = OrderSerializer
    pagination_class = None
    permission_classes = [HasPermission("orders.view")]

    def get_queryset(self):
        qs = (
            Order.objects.select_related("user", "invoice")
            .prefetch_related("items", "status_history__changed_by", "payments__verified_by")
            .all()
        )
        user = self.request.user
        # Buyers only see their own orders
        if getattr(user, "role", None) and user.role.slug == "buyer":
            qs = qs.filter(user=user)

        st = (self.request.query_params.get("status") or "").strip()
        if st:
            qs = qs.filter(status=st)
        pst = (self.request.query_params.get("payment_status") or "").strip()
        if pst:
            qs = qs.filter(payment_status=pst)
        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(order_number__icontains=search)
                | Q(customer_name__icontains=search)
                | Q(customer_email__icontains=search)
            )
        return qs

    @action(
        detail=True,
        methods=["patch"],
        url_path="status",
        permission_classes=[HasPermission("orders.manage")],
    )
    def update_status(self, request, pk=None):
        order = self.get_object()
        serializer = OrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data["status"]
        note = serializer.validated_data.get("note", "")

        old_status = order.status
        with transaction.atomic():
            order.status = new_status
            order.save(update_fields=["status", "updated_at"])
            OrderStatusHistory.objects.create(
                order=order,
                from_status=old_status,
                to_status=new_status,
                changed_by=request.user,
                note=note or f"Status updated from {old_status} to {new_status}",
            )
            if new_status in {
                Order.Status.CONFIRMED,
                Order.Status.PROCESSING,
                Order.Status.PACKED,
                Order.Status.IN_TRANSIT,
                Order.Status.DELIVERED,
            }:
                _ensure_invoice(order)

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_ORDER_STATUS_CHANGED,
            target_type="order",
            target_id=str(order.id),
            target_label=order.order_number,
            details={"from_status": old_status, "to_status": new_status, "note": note},
            request=request,
        )
        if order.user:
            create_notification_for_user(
                order.user,
                category=InAppNotification.CATEGORY_SYSTEM,
                title=f"Order {order.order_number} Updated",
                message=f"Your order status changed to {new_status.replace('_', ' ').title()}.",
                link="/vidhyum-orders",
            )
        order = self.get_queryset().get(pk=order.pk)
        return Response(self.get_serializer(order).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"], url_path="invoice", permission_classes=[IsAuthenticated])
    def invoice(self, request, pk=None):
        order = Order.objects.filter(pk=pk).first()
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        has_perm = request.user.has_rbac_permission("invoices.view")
        if not has_perm and order.user_id != request.user.id:
            return Response({"detail": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)
        inv = _ensure_invoice(order)
        return Response(
            {
                "invoice": InvoiceSerializer(inv).data,
                "order": OrderSerializer(order).data,
            },
            status=status.HTTP_200_OK,
        )


class FinanceSummaryView(APIView):
    """Revenue KPIs, pending verifications, and captured transactions."""

    permission_classes = [HasPermission("finance.view")]

    def get(self, request):
        paid_total = (
            Order.objects.filter(payment_status=Order.PaymentStatus.PAID).aggregate(total=Sum("total"))["total"]
            or Decimal("0.00")
        )
        captured_count = Payment.objects.filter(status=Payment.Status.CAPTURED).count()
        pending_cod_count = Order.objects.filter(
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.COD_PENDING,
        ).count()
        pending_verification_count = Payment.objects.filter(
            status=Payment.Status.PENDING,
            method__in=[Order.PaymentMethod.UPI, Order.PaymentMethod.BANK_TRANSFER],
        ).count()
        pending_po_count = Payment.objects.filter(
            status=Payment.Status.PENDING,
            method=Order.PaymentMethod.PURCHASE_ORDER,
        ).count()

        payments = (
            Payment.objects.select_related("order", "verified_by")
            .order_by("-created_at", "-id")
        )
        return Response(
            {
                "summary": {
                    "total_paid_revenue": str(paid_total),
                    "captured_count": captured_count,
                    "pending_cod_count": pending_cod_count,
                    "pending_verification_count": pending_verification_count,
                    "pending_po_count": pending_po_count,
                    "total_orders": Order.objects.count(),
                },
                "payments": PaymentSerializer(payments, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class PaymentVerifyView(APIView):
    """Approve or reject a pending UPI / Bank Transfer / PO / COD payment."""

    permission_classes = [HasPermission("finance.verify")]

    def post(self, request, pk: int):
        payment = Payment.objects.select_related("order", "order__user").filter(pk=pk).first()
        if not payment:
            return Response({"detail": "Payment not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = PaymentVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        decision = serializer.validated_data["decision"]
        note = serializer.validated_data.get("note", "")

        order = payment.order
        old_order_status = order.status

        with transaction.atomic():
            payment.verified_at = timezone.now()
            payment.verified_by = request.user
            if decision == "approve":
                payment.status = Payment.Status.CAPTURED
                order.payment_status = Order.PaymentStatus.PAID
                if order.status in {
                    Order.Status.PENDING_PAYMENT,
                    Order.Status.AWAITING_VERIFICATION,
                    Order.Status.PENDING_PO_APPROVAL,
                    Order.Status.PAYMENT_REJECTED,
                }:
                    order.status = Order.Status.CONFIRMED
                _ensure_invoice(order)
                audit_action = AuditLog.ACTION_PAYMENT_VERIFIED
            else:
                payment.status = Payment.Status.REJECTED
                order.payment_status = Order.PaymentStatus.REJECTED
                order.status = Order.Status.PAYMENT_REJECTED
                audit_action = AuditLog.ACTION_PAYMENT_REJECTED

            payment.save(update_fields=["status", "verified_at", "verified_by", "updated_at"])
            order.save(update_fields=["payment_status", "status", "updated_at"])

            OrderStatusHistory.objects.create(
                order=order,
                from_status=old_order_status,
                to_status=order.status,
                changed_by=request.user,
                note=note or f"Payment {decision}d by {request.user.email}",
            )

        log_audit_event(
            actor=request.user,
            action=audit_action,
            target_type="payment",
            target_id=str(payment.id),
            target_label=f"{order.order_number} ({payment.method})",
            details={"decision": decision, "amount": str(payment.amount), "utr": payment.utr, "note": note},
            request=request,
        )
        if order.user:
            create_notification_for_user(
                order.user,
                category=InAppNotification.CATEGORY_SYSTEM,
                title=f"Payment {'Approved' if decision == 'approve' else 'Rejected'}",
                message=f"Payment for order {order.order_number} (₹{payment.amount}) was {decision}d.",
                link="/vidhyum-orders",
            )
        payment.refresh_from_db()
        return Response(PaymentSerializer(payment).data, status=status.HTTP_200_OK)


class SalesAnalyticsView(APIView):
    """Complete sales, revenue breakup, monthly earnings, and recent activity for Dashboard."""

    permission_classes = [HasPermission("orders.view")]

    def get(self, request):
        from datetime import timedelta

        try:
            days = int(request.query_params.get("days", 8))
        except (TypeError, ValueError):
            days = 8
        days = max(3, min(days, 30))

        now = timezone.now()
        today = now.date()
        orders_qs = Order.objects.prefetch_related("items").all()
        total_orders = orders_qs.count()
        total_revenue = orders_qs.aggregate(total=Sum("total"))["total"] or Decimal("0.00")

        verified_statuses = {
            Order.Status.CONFIRMED,
            Order.Status.PROCESSING,
            Order.Status.PACKED,
            Order.Status.IN_TRANSIT,
            Order.Status.DELIVERED,
        }
        verified_revenue = (
            orders_qs.filter(Q(payment_status=Order.PaymentStatus.PAID) | Q(status__in=verified_statuses))
            .aggregate(total=Sum("total"))["total"]
            or Decimal("0.00")
        )
        pending_revenue = max(Decimal("0.00"), total_revenue - verified_revenue)
        verified_percent = (
            round(float(verified_revenue / total_revenue) * 100) if total_revenue > 0 else 0
        )

        # Daily series for last N days (formatted DD/MM)
        start_date = today - timedelta(days=days - 1)
        daily_map: dict[str, dict] = {}
        for i in range(days):
            d = start_date + timedelta(days=i)
            key = d.isoformat()
            daily_map[key] = {
                "date": key,
                "label": d.strftime("%d/%m"),
                "order_volume": 0.0,
                "verified_amount": 0.0,
                "order_count": 0,
            }

        for o in orders_qs.filter(created_at__date__gte=start_date):
            key = o.created_at.date().isoformat()
            if key in daily_map:
                amt = float(o.total or 0)
                daily_map[key]["order_volume"] += amt
                daily_map[key]["order_count"] += 1
                if o.payment_status == Order.PaymentStatus.PAID or o.status in verified_statuses:
                    daily_map[key]["verified_amount"] += amt

        daily_series = list(daily_map.values())

        # Monthly earnings vs last month
        this_month_start = today.replace(day=1)
        last_month_end = this_month_start - timedelta(days=1)
        last_month_start = last_month_end.replace(day=1)
        this_month_rev = (
            orders_qs.filter(created_at__date__gte=this_month_start).aggregate(total=Sum("total"))["total"]
            or Decimal("0.00")
        )
        last_month_rev = (
            orders_qs.filter(
                created_at__date__gte=last_month_start, created_at__date__lte=last_month_end
            ).aggregate(total=Sum("total"))["total"]
            or Decimal("0.00")
        )
        if last_month_rev > 0:
            monthly_change_pct = round(float((this_month_rev - last_month_rev) / last_month_rev) * 100)
        else:
            monthly_change_pct = 0

        recent_payments = (
            Payment.objects.select_related("order")
            .order_by("-created_at", "-id")[:8]
        )
        recent_transactions = [
            {
                "id": pay.id,
                "order_number": pay.order.order_number,
                "customer_name": pay.order.customer_name,
                "method": pay.method,
                "status": pay.status,
                "amount": float(pay.amount or 0),
                "utr": pay.utr or pay.gateway_payment_id or "",
                "created_at": pay.created_at,
            }
            for pay in recent_payments
        ]

        recent_orders_list = [
            {
                "id": o.id,
                "order_number": o.order_number,
                "customer_name": o.customer_name,
                "customer_email": o.customer_email,
                "item_count": sum(it.quantity for it in o.items.all()),
                "total": float(o.total or 0),
                "payment_method": o.payment_method,
                "payment_status": o.payment_status,
                "status": o.status,
                "created_at": o.created_at,
            }
            for o in orders_qs.order_by("-created_at", "-id")[:8]
        ]

        return Response(
            {
                "days": days,
                "total_orders": total_orders,
                "total_revenue": float(total_revenue),
                "paid_revenue": float(verified_revenue),
                "verified_revenue": float(verified_revenue),
                "pending_revenue": float(pending_revenue),
                "verified_percent": verified_percent,
                "monthly_earnings": float(this_month_rev),
                "monthly_change_percent": monthly_change_pct,
                "daily_series": daily_series,
                "recent_transactions": recent_transactions,
                "recent_orders": recent_orders_list,
            },
            status=status.HTTP_200_OK,
        )
