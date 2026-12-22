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

from .logistics import (
    add_shipment_event,
    assign_shiprocket_awb,
    create_shiprocket_order,
    get_logistics_config,
    mark_shipment_delivered_from_order,
    serialize_shipment,
    sync_shipment_tracking,
)
from .models import Invoice, Order, OrderItem, OrderStatusHistory, Payment, Shipment, ShipmentEvent
from .serializers import (
    InvoiceSerializer,
    OrderSerializer,
    OrderStatusUpdateSerializer,
    PaymentSerializer,
    PaymentVerifySerializer,
)


def _restore_order_stock(order: Order, actor=None, note: str = "Order rejected/cancelled") -> None:
    """Restore deducted stock once per order when rejected or cancelled."""
    from inventory.models import StockLevel, StockMovement, Warehouse

    deductions = StockMovement.objects.filter(
        reference=order.order_number,
        movement_type=StockMovement.Type.ORDER_DEDUCTION,
    )
    if not deductions.exists():
        return
    already_restored = StockMovement.objects.filter(
        reference=order.order_number,
        note__startswith="Stock rollback:",
    ).exists()
    if already_restored:
        return
    for mv in deductions:
        qty_to_restore = abs(int(mv.quantity_change))
        if qty_to_restore <= 0:
            continue
        sl, _ = StockLevel.objects.select_for_update().get_or_create(
            product=mv.product,
            warehouse=mv.warehouse,
            defaults={"quantity": 0, "reorder_level": 10},
        )
        sl.quantity += qty_to_restore
        sl.save(update_fields=["quantity", "updated_at"])
        StockMovement.objects.create(
            product=mv.product,
            warehouse=mv.warehouse,
            movement_type=StockMovement.Type.ADJUSTMENT_IN,
            quantity_change=qty_to_restore,
            balance_after=sl.quantity,
            reference=order.order_number,
            note=f"Stock rollback: {note}",
            created_by=actor,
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
            Order.objects.select_related("user", "invoice", "shipment")
            .prefetch_related("items", "status_history__changed_by", "payments__verified_by", "shipment__events")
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
            update_fields = ["status", "updated_at"]

            if new_status in {
                Order.Status.CONFIRMED,
                Order.Status.PROCESSING,
                Order.Status.PACKED,
                Order.Status.IN_TRANSIT,
                Order.Status.DELIVERED,
            }:
                if order.payment_status != Order.PaymentStatus.PAID:
                    order.payment_status = Order.PaymentStatus.PAID
                    update_fields.append("payment_status")
                Payment.objects.filter(order=order, status=Payment.Status.PENDING).update(
                    status=Payment.Status.CAPTURED,
                    verified_at=timezone.now(),
                    verified_by=request.user,
                    updated_at=timezone.now(),
                )
            elif new_status == Order.Status.PAYMENT_REJECTED:
                if order.payment_status != Order.PaymentStatus.REJECTED:
                    order.payment_status = Order.PaymentStatus.REJECTED
                    update_fields.append("payment_status")
                Payment.objects.filter(order=order, status=Payment.Status.PENDING).update(
                    status=Payment.Status.REJECTED,
                    verified_at=timezone.now(),
                    verified_by=request.user,
                    updated_at=timezone.now(),
                )
            elif new_status == Order.Status.AWAITING_VERIFICATION:
                if order.payment_status != Order.PaymentStatus.PENDING_VERIFICATION:
                    order.payment_status = Order.PaymentStatus.PENDING_VERIFICATION
                    update_fields.append("payment_status")
                Payment.objects.filter(order=order).update(
                    status=Payment.Status.PENDING,
                    verified_at=None,
                    verified_by=None,
                    updated_at=timezone.now(),
                )

            order.save(update_fields=update_fields)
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
            if new_status == Order.Status.DELIVERED:
                mark_shipment_delivered_from_order(order)
            elif new_status in {Order.Status.PAYMENT_REJECTED, Order.Status.CANCELLED}:
                _restore_order_stock(order, actor=request.user, note=f"Status changed to {new_status}")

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
                link="/orders",
            )
        frappe_status_map = {
            Order.Status.DELIVERED: "Closed",
            Order.Status.CANCELLED: "Closed",
            Order.Status.PAYMENT_REJECTED: "On Hold",
        }
        target_frappe_status = frappe_status_map.get(new_status)
        if target_frappe_status:
            import threading

            def _update_frappe_status(order_num: str, target_st: str) -> None:
                try:
                    from accounts.frappe_client import update_frappe_sales_order_status

                    update_frappe_sales_order_status(order_num, target_st)
                except Exception:
                    pass

            threading.Thread(
                target=_update_frappe_status,
                args=(order.order_number, target_frappe_status),
                daemon=True,
            ).start()
        if new_status in {
            Order.Status.CONFIRMED,
            Order.Status.PROCESSING,
            Order.Status.PACKED,
            Order.Status.IN_TRANSIT,
            Order.Status.DELIVERED,
        }:
            import threading

            def _sync_shiprocket(order_pk: int) -> None:
                try:
                    o = Order.objects.filter(pk=order_pk).first()
                    if not o:
                        return
                    s, _ = Shipment.objects.get_or_create(order=o, defaults={"provider": "shiprocket"})
                    if s.shiprocket_order_id:
                        return
                    sr_res = create_shiprocket_order(o)
                    s.provider = "shiprocket"
                    s.shiprocket_order_id = sr_res["shiprocket_order_id"]
                    s.shiprocket_shipment_id = sr_res["shiprocket_shipment_id"]
                    if sr_res.get("awb_number"):
                        s.awb_number = sr_res["awb_number"]
                    if sr_res.get("courier_name"):
                        s.courier_name = sr_res["courier_name"]
                    s.save()
                except Exception:
                    pass

            threading.Thread(target=_sync_shiprocket, args=(order.pk,), daemon=True).start()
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
                    Order.Status.CONFIRMED,
                }:
                    order.status = Order.Status.IN_TRANSIT
                _ensure_invoice(order)
                audit_action = AuditLog.ACTION_PAYMENT_VERIFIED
            else:
                payment.status = Payment.Status.REJECTED
                order.payment_status = Order.PaymentStatus.REJECTED
                order.status = Order.Status.PAYMENT_REJECTED
                _restore_order_stock(order, actor=request.user, note=note or "Payment rejected")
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
                link="/orders",
            )
        import threading

        if decision == "approve":
            def _submit_in_frappe(order_num: str) -> None:
                try:
                    from accounts.frappe_client import submit_frappe_sales_order

                    submit_frappe_sales_order(order_num)
                except Exception:
                    pass

            threading.Thread(target=_submit_in_frappe, args=(order.order_number,), daemon=True).start()
        else:
            def _hold_in_frappe(order_num: str) -> None:
                try:
                    from accounts.frappe_client import update_frappe_sales_order_status

                    update_frappe_sales_order_status(order_num, "On Hold")
                except Exception:
                    pass

            threading.Thread(target=_hold_in_frappe, args=(order.order_number,), daemon=True).start()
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


class LogisticsStatusView(APIView):
    """Returns Shiprocket / Ship24 configuration status (no secrets exposed)."""

    permission_classes = [HasPermission("orders.view")]

    def get(self, request):
        return Response(get_logistics_config(), status=status.HTTP_200_OK)


class OrderShipmentView(APIView):
    """Assign Shiprocket or Ship24 shipment/AWB to an order (optionally creating a Shiprocket order)."""

    permission_classes = [HasPermission("orders.manage")]

    def post(self, request, pk: int):
        order = Order.objects.prefetch_related("items").filter(pk=pk).first()
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        provider = str(request.data.get("provider") or "shiprocket").strip().lower()
        if provider not in {Shipment.Provider.SHIPROCKET, Shipment.Provider.SHIP24}:
            return Response(
                {"detail": "Provider must be 'shiprocket' or 'ship24'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        courier_name = str(request.data.get("courierName") or ("Shiprocket Courier" if provider == "shiprocket" else "Ship24 Tracked Courier")).strip()
        awb_number = str(request.data.get("awbNumber") or "").strip().upper()
        tracking_url = str(request.data.get("trackingUrl") or "").strip()
        current_location = str(request.data.get("currentLocation") or "Dispatch Warehouse").strip()
        create_in_sr = bool(request.data.get("createShiprocketOrder"))

        sr_order_id = ""
        sr_shipment_id = ""
        if provider == Shipment.Provider.SHIPROCKET and create_in_sr:
            try:
                sr_res = create_shiprocket_order(order)
                sr_order_id = sr_res.get("shiprocket_order_id", "")
                sr_shipment_id = sr_res.get("shiprocket_shipment_id", "")
                awb_number = sr_res.get("awb_number") or awb_number
                courier_name = sr_res.get("courier_name") or courier_name
            except Exception as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        if not awb_number and not sr_order_id:
            return Response(
                {"detail": "Enter an AWB / tracking number, or click Create Shiprocket Order once credentials are set in server/.env."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        shipment, created = Shipment.objects.get_or_create(
            order=order,
            defaults={
                "provider": provider,
                "courier_name": courier_name,
                "awb_number": awb_number,
                "shiprocket_order_id": sr_order_id,
                "shiprocket_shipment_id": sr_shipment_id,
                "tracking_url": tracking_url,
                "current_status": "Label Created",
                "current_location": current_location,
                "estimated_delivery": order.estimated_delivery,
            },
        )
        if not created:
            shipment.provider = provider
            shipment.courier_name = courier_name
            if awb_number:
                shipment.awb_number = awb_number
            if sr_order_id:
                shipment.shiprocket_order_id = sr_order_id
            if sr_shipment_id:
                shipment.shiprocket_shipment_id = sr_shipment_id
            if tracking_url:
                shipment.tracking_url = tracking_url
            if current_location:
                shipment.current_location = current_location
            shipment.save()
        else:
            ShipmentEvent.objects.create(
                shipment=shipment,
                status="Label Created",
                location=current_location,
                description=f"Shipment assigned via {provider.upper()} ({courier_name}" + (f" · AWB: {awb_number}" if awb_number else "") + ")",
                event_time=timezone.now(),
                source=provider,
            )

        return Response(
            {
                "shipment": serialize_shipment(shipment),
                "message": f"Shipment saved via {provider.upper()}" + (f" (AWB: {shipment.awb_number})." if shipment.awb_number else "."),
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class OrderAssignAwbView(APIView):
    """Step 2: Ask Shiprocket to assign a courier and auto-generate an AWB number."""

    permission_classes = [HasPermission("orders.manage")]

    def post(self, request, pk: int):
        order = Order.objects.filter(pk=pk).first()
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        shipment = Shipment.objects.filter(order=order).first()
        if not shipment or shipment.provider != Shipment.Provider.SHIPROCKET:
            return Response({"detail": "Create a Shiprocket order first."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            courier_id = request.data.get("courierId")
            res = assign_shiprocket_awb(shipment, courier_id=int(courier_id) if courier_id else None)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        shipment.awb_number = res["awb_number"]
        shipment.courier_name = res["courier_name"]
        shipment.save(update_fields=["awb_number", "courier_name", "updated_at"])
        add_shipment_event(
            shipment,
            status="AWB Assigned",
            location=shipment.current_location or "Dispatch Warehouse",
            description=f"AWB {shipment.awb_number} auto-generated via Shiprocket ({shipment.courier_name})",
            source="shiprocket",
            actor=request.user,
        )
        shipment.refresh_from_db()
        return Response(
            {
                "shipment": serialize_shipment(shipment),
                "message": f"AWB assigned: {shipment.awb_number} ({shipment.courier_name}).",
            },
            status=status.HTTP_200_OK,
        )


class OrderTrackingSyncView(APIView):
    """Fetch latest live courier events from Shiprocket or Ship24."""

    permission_classes = [HasPermission("orders.manage")]

    def post(self, request, pk: int):
        order = Order.objects.filter(pk=pk).first()
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        shipment = Shipment.objects.filter(order=order).first()
        if not shipment:
            return Response({"detail": "Assign a Shiprocket or Ship24 shipment first."}, status=status.HTTP_404_NOT_FOUND)
        try:
            result = sync_shipment_tracking(shipment)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        for evt in reversed(result.get("events") or []):
            add_shipment_event(
                shipment,
                status=evt.get("status") or "In Transit",
                location=evt.get("location") or "",
                description=evt.get("description") or evt.get("status") or "Carrier update",
                event_time=evt.get("event_time"),
                source=result["provider"],
                tracking_url=result.get("tracking_url") or "",
                actor=request.user,
            )
        shipment.refresh_from_db()
        return Response(
            {
                "shipment": serialize_shipment(shipment),
                "synced": len(result.get("events") or []),
                "message": f"Synced {len(result.get('events') or [])} event(s) from {result['provider'].upper()}.",
            },
            status=status.HTTP_200_OK,
        )


class LogisticsWebhookView(APIView):
    """Inbound carrier webhook for Shiprocket / Ship24 updates."""

    authentication_classes = []
    permission_classes = []

    def post(self, request):
        import os

        secret = (os.getenv("LOGISTICS_WEBHOOK_SECRET") or "").strip()
        if not secret:
            return Response({"detail": "LOGISTICS_WEBHOOK_SECRET is not configured."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        provided = str(request.headers.get("x-logistics-secret") or request.query_params.get("secret") or "")
        if provided != secret:
            return Response({"detail": "Invalid logistics webhook secret."}, status=status.HTTP_401_UNAUTHORIZED)

        awb = str(request.data.get("awb") or request.data.get("awbNumber") or request.data.get("trackingNumber") or "").strip()
        shipment = Shipment.objects.select_related("order").filter(awb_number__iexact=awb).first()
        if not shipment:
            return Response({"detail": f"Shipment AWB {awb} not found."}, status=status.HTTP_404_NOT_FOUND)

        add_shipment_event(
            shipment,
            status=str(request.data.get("current_status") or request.data.get("status") or "In Transit"),
            location=str(request.data.get("location") or ""),
            description=str(request.data.get("description") or request.data.get("current_status") or "Carrier webhook update"),
            event_time=request.data.get("eventTime") or request.data.get("current_timestamp"),
            source="webhook",
        )
        return Response({"received": True, "shipment": serialize_shipment(shipment)}, status=status.HTTP_200_OK)
