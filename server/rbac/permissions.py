from __future__ import annotations

from rest_framework.permissions import BasePermission


class HasPermission(BasePermission):
    """Allow access only if request.user is active and its role grants permission_code."""

    def __init__(self, permission_code: str):
        self.permission_code = permission_code

    def __call__(self) -> HasPermission:
        # DRF instantiates items in permission_classes via perm(); returning self
        # lets callers pass HasPermission("code") directly in permission_classes.
        return self

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        role = getattr(user, "role", None)
        if role is None:
            return False
        return role.permissions.filter(code=self.permission_code).exists()


class IsAdminRole(BasePermission):
    """Allow access only to active users assigned the Admin or Superadmin role."""

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        role = getattr(user, "role", None)
        return bool(role and role.slug in {"admin", "superadmin"})


class IsSuperadmin(BasePermission):
    """Allow access only to active users assigned the Superadmin role."""

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        role = getattr(user, "role", None)
        return bool(role and role.slug == "superadmin")


class IsSelfOrHasPermission(BasePermission):
    """Allow access to the target user themselves or users holding permission_code."""

    def __init__(self, permission_code: str):
        self.permission_code = permission_code

    def __call__(self) -> IsSelfOrHasPermission:
        return self

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if getattr(view, "detail", False):
            return True
        role = getattr(user, "role", None)
        return bool(role and role.permissions.filter(code=self.permission_code).exists())

    def has_object_permission(self, request, view, obj) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if obj == user:
            return True
        role = getattr(user, "role", None)
        return bool(role and role.permissions.filter(code=self.permission_code).exists())
