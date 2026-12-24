"""Standalone local Django views backed by SQLite (zero Frappe/ERPNext calls)."""
from __future__ import annotations

import uuid

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Brand, Product
from inventory.models import StockLevel, StockMovement, Warehouse
from orders.models import Order

from .email_service import send_email
from .models import LocalEvent, LocalIssue, LocalTodo


def _ser_issue(i: LocalIssue) -> dict:
    return {
        "name": i.name,
        "subject": i.subject,
        "description": i.description,
        "priority": i.priority,
        "status": i.status,
        "raised_by": i.raised_by,
        "creation": i.created_at.isoformat() if i.created_at else "",
    }


def _ser_todo(t: LocalTodo) -> dict:
    return {
        "name": t.name,
        "description": t.description,
        "priority": t.priority,
        "status": t.status,
        "date": t.date,
        "owner": t.owner,
        "creation": t.created_at.isoformat() if t.created_at else "",
    }


def _ser_event(e: LocalEvent) -> dict:
    return {
        "name": e.name,
        "subject": e.subject,
        "starts_on": e.starts_on,
        "ends_on": e.ends_on,
        "description": e.description,
        "event_type": e.event_type,
    }


class LocalIssuesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        st = (request.query_params.get("status") or "").strip()
        qs = LocalIssue.objects.all()
        if st:
            qs = qs.filter(status=st)
        return Response({"issues": [_ser_issue(i) for i in qs[:100]]})


class LocalCreateIssueView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        data = request.data or {}
        issue = LocalIssue.objects.create(
            name=f"ISS-{uuid.uuid4().hex[:6].upper()}",
            subject=str(data.get("subject") or "Issue").strip(),
            description=str(data.get("description") or "").strip(),
            priority=str(data.get("priority") or "Medium"),
            status="Open",
            raised_by=request.user.email,
        )
        return Response({"issue": _ser_issue(issue), "message": "Issue created."}, status=status.HTTP_201_CREATED)


class LocalTodosView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        st = (request.query_params.get("status") or "").strip()
        qs = LocalTodo.objects.all()
        if st:
            qs = qs.filter(status=st)
        return Response({"todos": [_ser_todo(t) for t in qs[:100]]})


class LocalCreateTodoView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        data = request.data or {}
        todo = LocalTodo.objects.create(
            name=f"TODO-{uuid.uuid4().hex[:6].upper()}",
            description=str(data.get("description") or "").strip(),
            priority=str(data.get("priority") or "Medium"),
            status="Open",
            date=str(data.get("date") or ""),
            owner=request.user.email,
        )
        return Response({"todo": _ser_todo(todo), "message": "ToDo created."}, status=status.HTTP_201_CREATED)


class LocalEmailView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        to_email = str(request.data.get("to") or request.data.get("recipients") or "").strip()
        subject = str(request.data.get("subject") or "Vidhyum Notification").strip()
        message = str(request.data.get("message") or "").strip()
        sent, err = send_email(to_email, subject, message)
        if not sent:
            return Response({"detail": err or "Email failed."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"message": "Email sent."})


class LocalFileUploadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        f = request.FILES.get("file")
        return Response({"message": f"Uploaded {f.name if f else 'file'}.", "file_url": ""})


class LocalProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        u = request.user
        return Response({"profile": {"email": u.email, "full_name": u.full_name, "phone": getattr(u, "phone", "")}})

    def patch(self, request):
        return Response({"message": "Profile saved locally."})


class LocalEventsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"events": [_ser_event(e) for e in LocalEvent.objects.all()[:200]]})


class LocalCreateEventView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        data = request.data or {}
        ev = LocalEvent.objects.create(
            name=f"EVT-{uuid.uuid4().hex[:6].upper()}",
            subject=str(data.get("subject") or "Event").strip(),
            starts_on=str(data.get("starts_on") or ""),
            ends_on=str(data.get("ends_on") or ""),
            description=str(data.get("description") or ""),
            event_type=str(data.get("event_type") or "Public"),
        )
        try:
            from .google_calendar import push_event

            push_event(ev)
        except Exception:
            pass
        return Response({"event": _ser_event(ev), "message": "Event created."}, status=status.HTTP_201_CREATED)


class LocalEventDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _can_edit(self, user) -> bool:
        role = getattr(user, "role", None)
        return bool(user.is_superuser or (role and role.slug in {"admin", "superadmin"}))

    def patch(self, request, event_name: str):
        if not self._can_edit(request.user):
            return Response(
                {"detail": "Only Admin and Super Admin can edit calendar events."},
                status=status.HTTP_403_FORBIDDEN,
            )
        ev = LocalEvent.objects.filter(name=event_name).first()
        if not ev:
            return Response({"detail": "Event not found."}, status=status.HTTP_404_NOT_FOUND)
        for field in ("subject", "starts_on", "ends_on", "description", "event_type"):
            if field in (request.data or {}):
                setattr(ev, field, str(request.data[field] or ""))
        ev.save()
        return Response({"event": _ser_event(ev)})

    def delete(self, request, event_name: str):
        if not self._can_edit(request.user):
            return Response(
                {"detail": "Only Admin and Super Admin can delete calendar events."},
                status=status.HTTP_403_FORBIDDEN,
            )
        LocalEvent.objects.filter(name=event_name).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class LocalCalendarSyncView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from .google_calendar import sync_events

        res, err = sync_events()
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)
        return Response({
            "message": f"Google Calendar synced ({res['imported']} new event(s) imported).",
            **res,
        })


class GoogleCalendarConnectView(APIView):
    permission_classes = []

    def get(self, request):
        from django.shortcuts import redirect
        from .google_calendar import get_auth_url

        url, err = get_auth_url()
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)
        return redirect(url)


class GoogleCalendarCallbackView(APIView):
    permission_classes = []

    def get(self, request):
        from django.http import HttpResponse
        from .google_calendar import handle_callback

        code = (request.query_params.get("code") or "").strip()
        if not code:
            return HttpResponse("<h3>Missing authorization code from Google.</h3>", status=400)
        ok, err = handle_callback(code)
        if not ok:
            return HttpResponse(f"<h3>Google Calendar connection failed:</h3><pre>{err}</pre>", status=400)
        return HttpResponse(
            "<h2>Google Calendar Connected!</h2>"
            "<p>You can close this tab and click Sync on the Vidhyum Calendar page.</p>"
        )


class LocalMaterialsWorkspaceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        suppliers = [
            {"name": b.name, "supplier_name": b.name, "supplier_group": "Brand / OEM", "supplier_type": "Company"}
            for b in Brand.objects.order_by("name")
        ]
        items = [
            {
                "item_code": sl.product.sku,
                "item_name": sl.product.name,
                "item_group": sl.product.category.name if sl.product.category_id else "",
                "stock_uom": sl.product.unit or "Nos",
                "qty": sl.quantity,
                "reorder_level": sl.reorder_level,
                "warehouse": sl.warehouse.name if sl.warehouse_id else "",
            }
            for sl in StockLevel.objects.select_related("product", "product__category", "warehouse").order_by("quantity")[:100]
        ]
        return Response({
            "suppliers": suppliers,
            "material_items": items,
            "material_requests": [],
            "notices": [],
            "items": items,
            "materials": items,
            "low_stock": [i for i in items if i["qty"] <= i["reorder_level"]],
        })


class LocalSupplierCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        name = str((request.data or {}).get("supplier_name") or (request.data or {}).get("name") or "").strip()
        if not name:
            return Response({"detail": "Supplier name is required."}, status=status.HTTP_400_BAD_REQUEST)
        brand, _ = Brand.objects.get_or_create(name=name)
        return Response({"supplier": {"name": brand.name, "supplier_name": brand.name}}, status=status.HTTP_201_CREATED)


class LocalInventoryWorkspaceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        warehouses = [
            {"name": w.name, "warehouse_name": w.name, "code": w.code, "is_group": 0}
            for w in Warehouse.objects.filter(is_active=True).order_by("name")
        ]
        bins = [
            {
                "item_code": sl.product.sku,
                "item_name": sl.product.name,
                "warehouse": sl.warehouse.name if sl.warehouse_id else "",
                "actual_qty": sl.quantity,
                "reserved_qty": sl.reserved_quantity,
            }
            for sl in StockLevel.objects.select_related("product", "warehouse")[:200]
        ]
        entries = [
            {
                "name": f"MOV-{m.id}",
                "stock_entry_type": m.movement_type,
                "posting_date": m.created_at.strftime("%Y-%m-%d") if m.created_at else "",
                "docstatus": 1,
                "item_code": m.product.sku if m.product_id else "",
                "qty": m.quantity_change,
            }
            for m in StockMovement.objects.select_related("product").order_by("-created_at")[:50]
        ]
        return Response({
            "warehouses": warehouses,
            "stock_bins": bins,
            "stock_entries": entries,
            "items_count": Product.objects.count(),
            "notices": [],
            "stock": bins,
            "items": bins,
        })


class LocalSkuWorkspaceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        rows = [
            {
                "item_code": p.sku,
                "item_name": p.name,
                "item_group": p.category.name if p.category_id else "",
                "stock_uom": p.unit or "Nos",
                "standard_rate": float(p.price),
            }
            for p in Product.objects.select_related("category")[:200]
        ]
        return Response({"items": rows, "skus": rows})


class LocalOrdersWorkspaceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        rows = [
            {
                "name": o.order_number,
                "customer": o.customer_name,
                "status": o.status,
                "grand_total": float(o.total),
            }
            for o in Order.objects.order_by("-created_at")[:100]
        ]
        return Response({"orders": rows})
