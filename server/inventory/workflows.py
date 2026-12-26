"""Stock Transfer and Stock Adjustment with approval."""
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from rbac.permissions import HasPermission
from .models import (StockAdjustment, StockLevel, StockMovement, StockTransfer,
                     Warehouse, WarehouseStaff)

APPROVE = "inventory.approve"


def is_superadmin(user):
    return bool(user.role and user.role.slug == "superadmin")


def is_approver(user):
    return is_superadmin(user) or bool(user.role and user.role.permissions.filter(code=APPROVE).exists())


def need_approver(user, creator_id):
    if not is_approver(user):
        raise PermissionDenied("Only a Manager/Admin can do this.")
    if creator_id == user.id and not is_superadmin(user):
        raise PermissionDenied("You cannot approve or reject your own request.")


def need_warehouse(user, warehouse_id):
    if not is_approver(user) and not WarehouseStaff.objects.filter(user=user, warehouse_id=warehouse_id).exists():
        raise PermissionDenied("You can act only for your own warehouse.")


def need_status(doc, *allowed):
    if doc.status not in allowed:
        raise ValidationError(f"Not allowed when status is '{doc.status}'.")


def whole(value):
    try:
        number = int(str(value))
    except ValueError:
        raise ValidationError("Quantities must be whole numbers.")
    if number < 0:
        raise ValidationError("Quantities cannot be negative.")
    return number


def rows(data):
    """Request lines keyed by product_id; duplicates are refused."""
    out = {}
    for row in data.get("lines") or []:
        pid = whole(row.get("product_id"))
        if pid in out:
            raise ValidationError("The same product is listed twice.")
        out[pid] = row
    return out


def level(product_id, warehouse_id):
    StockLevel.objects.get_or_create(product_id=product_id, warehouse_id=warehouse_id)
    return StockLevel.objects.select_for_update().get(product_id=product_id, warehouse_id=warehouse_id)


def check_available(product_id, warehouse_id, qty):
    sl = level(product_id, warehouse_id)
    if qty > sl.available_quantity:
        raise ValidationError(f"Only {sl.available_quantity} available for {sl.product.sku}.")
    return sl


def move(sl, change, kind, ref, user):
    if not change:
        return
    sl.quantity += change
    sl.save(update_fields=["quantity", "updated_at"])
    StockMovement.objects.create(product_id=sl.product_id, warehouse_id=sl.warehouse_id, movement_type=kind,
                                 quantity_change=change, balance_after=sl.quantity, reference=ref, created_by=user)


def show_transfer(t):
    return {"id": t.id, "number": t.number, "status": t.status, "source": t.source_id,
            "destination": t.destination_id, "reason": t.reason, "remarks": t.remarks,
            "requested_by": t.requested_by_id, "approved_by": t.approved_by_id,
            "dispatched_by": t.dispatched_by_id, "received_by": t.received_by_id,
            "lines": [{f: getattr(l, f) for f in ("product_id", "requested", "dispatched", "good",
                       "damaged", "missing", "written_off")} for l in t.lines.all()]}


def show_adjustment(a):
    return {"id": a.id, "number": a.number, "status": a.status, "warehouse": a.warehouse_id,
            "reason": a.reason, "created_by": a.created_by_id, "approved_by": a.approved_by_id,
            "lines": [{"product_id": l.product_id, "system_quantity": l.system_quantity,
                       "actual_quantity": l.actual_quantity,
                       "difference": l.actual_quantity - l.system_quantity} for l in a.lines.all()]}


class Base(APIView):
    def get_permissions(self):
        return [HasPermission("inventory.view" if self.request.method == "GET" else "inventory.manage")]


class TransferList(Base):
    def get(self, request):
        return Response({"transfers": [show_transfer(t) for t in StockTransfer.objects.prefetch_related("lines")]})

    @transaction.atomic
    def post(self, request):
        d, lines = request.data, rows(request.data)
        ids = [whole(d.get("source")), whole(d.get("destination"))]
        if ids[0] == ids[1] or Warehouse.objects.filter(id__in=ids, is_active=True).count() != 2:
            raise ValidationError("Choose two different active warehouses.")
        if not lines:
            raise ValidationError("Add at least one product.")
        t = StockTransfer.objects.create(source_id=ids[0], destination_id=ids[1], reason=d.get("reason", ""),
                                         remarks=d.get("remarks", ""), requested_by=request.user)
        for pid, row in lines.items():
            qty = whole(row.get("quantity"))
            if not qty or not StockLevel.objects.filter(product_id=pid, warehouse_id=ids[0]).exists():
                raise ValidationError("Each product must be in the source warehouse with quantity above 0.")
            check_available(pid, ids[0], qty)
            t.lines.create(product_id=pid, requested=qty)
        return Response(show_transfer(t), status=201)


class TransferAction(Base):
    @transaction.atomic
    def post(self, request, pk, action):
        t = StockTransfer.objects.select_for_update().filter(pk=pk).first()
        if not t:
            return Response({"detail": "Transfer not found."}, status=404)
        user, data, lines = request.user, rows(request.data), list(t.lines.all())
        if set(data) - {l.product_id for l in lines}:
            raise ValidationError("A product is not part of this transfer.")

        if action in ("approve", "reject"):
            need_status(t, "requested")
            need_approver(user, t.requested_by_id)
            if action == "approve":
                for l in lines:
                    check_available(l.product_id, t.source_id, l.requested)
            t.status, t.approved_by = ("approved" if action == "approve" else "rejected"), user

        elif action == "cancel":
            need_status(t, "requested", "approved")
            if user.id != t.requested_by_id and not is_approver(user):
                raise PermissionDenied("Only the requester or a Manager/Admin can cancel.")
            t.status = "cancelled"

        elif action == "dispatch":
            need_status(t, "approved")
            need_warehouse(user, t.source_id)
            for l in lines:  # a product left out of the request is sent in full
                l.dispatched = whole(data.get(l.product_id, {}).get("quantity", l.requested))
                if l.dispatched > l.requested:
                    raise ValidationError("Cannot send more than approved.")
                sl = check_available(l.product_id, t.source_id, l.dispatched)
                move(sl, -l.dispatched, StockMovement.Type.TRANSFER_OUT, t.number, user)
                l.save()
            if not any(l.dispatched for l in lines):
                raise ValidationError("Send at least one item.")
            t.status, t.dispatched_by, t.dispatched_at = "in_transit", user, timezone.now()

        elif action == "receive":
            need_status(t, "in_transit")
            need_warehouse(user, t.destination_id)
            for l in lines:
                row = data.get(l.product_id)
                if l.dispatched and (row is None or "good" not in row):
                    raise ValidationError("Enter the good quantity for every dispatched product.")
                row = row or {}
                l.good, l.damaged = whole(row.get("good", 0)), whole(row.get("damaged", 0))
                l.missing = l.dispatched - l.good - l.damaged
                if l.missing < 0:
                    raise ValidationError("Received cannot be more than dispatched.")
                sl = level(l.product_id, t.destination_id)
                sl.damaged_quantity += l.damaged
                sl.save(update_fields=["damaged_quantity", "updated_at"])
                move(sl, l.good, StockMovement.Type.TRANSFER_IN, t.number, user)
                l.save()
            short = any(l.missing or l.damaged for l in lines)
            t.status = "discrepancy" if short else "completed"
            t.received_by, t.received_at = user, timezone.now()

        elif action == "resolve":
            need_status(t, "discrepancy")
            need_approver(user, t.requested_by_id)
            for l in lines:
                row = data.get(l.product_id, {})
                found, lost = whole(row.get("found", 0)), whole(row.get("write_off", 0))
                if found + lost > l.missing:
                    raise ValidationError("More than the missing quantity.")
                move(level(l.product_id, t.destination_id), found, StockMovement.Type.TRANSFER_IN, t.number, user)
                l.good, l.written_off, l.missing = l.good + found, l.written_off + lost, l.missing - found - lost
                l.save()
            if not any(l.missing for l in lines):
                t.status = "completed"
        else:
            return Response({"detail": "Unknown action."}, status=404)

        t.save()
        return Response(show_transfer(StockTransfer.objects.get(pk=t.pk)))


class AdjustmentList(Base):
    def get(self, request):
        qs = StockAdjustment.objects.prefetch_related("lines")
        return Response({"adjustments": [show_adjustment(a) for a in qs]})

    @transaction.atomic
    def post(self, request):
        lines, reason = rows(request.data), str(request.data.get("reason") or "").strip()
        wid = whole(request.data.get("warehouse"))
        if not reason or not lines:
            raise ValidationError("Reason and at least one product are required.")
        need_warehouse(request.user, wid)
        a = StockAdjustment.objects.create(warehouse_id=wid, reason=reason[:255], created_by=request.user)
        for pid, row in lines.items():
            sl = StockLevel.objects.filter(product_id=pid, warehouse_id=wid).first()
            if not sl:
                raise ValidationError("Product has no stock record in this warehouse.")
            actual = whole(row.get("actual_quantity"))
            if actual == sl.quantity:
                raise ValidationError("Actual quantity is the same as system quantity.")
            a.lines.create(product_id=pid, system_quantity=sl.quantity, actual_quantity=actual)
        return Response(show_adjustment(a), status=201)


class AdjustmentAction(Base):
    @transaction.atomic
    def post(self, request, pk, action):
        a = StockAdjustment.objects.select_for_update().filter(pk=pk).first()
        if not a or action not in ("approve", "reject"):
            return Response({"detail": "Not found."}, status=404)
        need_status(a, "pending")
        need_approver(request.user, a.created_by_id)
        if action == "approve":
            for l in a.lines.all():  # apply the difference to today's stock
                sl = level(l.product_id, a.warehouse_id)
                change = l.actual_quantity - l.system_quantity
                if sl.quantity + change < sl.reserved_quantity:
                    raise ValidationError(f"{sl.product.sku}: stock would go below reserved quantity.")
                move(sl, change, StockMovement.Type.ADJUSTMENT, a.number, request.user)
        a.status, a.approved_by = ("approved" if action == "approve" else "rejected"), request.user
        a.save()
        return Response(show_adjustment(a))