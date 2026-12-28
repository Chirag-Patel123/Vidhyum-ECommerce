"""Who may approve, and who may act for a warehouse."""
from rest_framework.exceptions import PermissionDenied

from .models import WarehouseStaff


def _is_superadmin(user):
    return bool(user.role and user.role.slug == "superadmin")


def _is_approver(user):
    return _is_superadmin(user) or bool(user.role and user.role.permissions.filter(code="inventory.approve").exists())


def need_approver(user, creator_id):
    if not _is_approver(user):
        raise PermissionDenied("Only a Manager/Admin can do this.")
    if creator_id == user.id and not _is_superadmin(user):
        raise PermissionDenied("You cannot approve or reject your own request.")


def need_warehouse(user, warehouse_id):
    if not _is_approver(user) and not WarehouseStaff.objects.filter(user=user, warehouse_id=warehouse_id).exists():
        raise PermissionDenied("You can act only for your own warehouse.")