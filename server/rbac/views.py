from __future__ import annotations

from django.db.models import Count
from rest_framework import generics, status, viewsets
from rest_framework.response import Response

from .audit import log_audit_event
from .filters import AuditLogFilter
from .models import AuditLog, Permission, Role
from .permissions import HasPermission, IsSuperadmin
from .serializers import (
    AuditLogSerializer,
    PermissionSerializer,
    RoleSerializer,
    RoleWriteSerializer,
)


class PermissionListView(generics.ListAPIView):
    """Return all 8 system RBAC permissions."""

    queryset = Permission.objects.all().order_by("id")
    serializer_class = PermissionSerializer
    permission_classes = [HasPermission("roles.view")]
    pagination_class = None


class RoleViewSet(viewsets.ModelViewSet):
    """List, create, retrieve, update, and delete RBAC roles."""

    pagination_class = None
    lookup_field = "pk"

    def get_queryset(self):
        return (
            Role.objects.prefetch_related("permissions")
            .annotate(user_count=Count("users", distinct=True))
            .order_by("id")
        )

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [HasPermission("roles.view")]
        return [HasPermission("roles.manage")]

    def get_serializer_class(self):
        if self.action in {"create", "update", "partial_update"}:
            return RoleWriteSerializer
        return RoleSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        role = serializer.save()
        role_with_counts = self.get_queryset().get(pk=role.pk)
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_ROLE_CREATED,
            target_type="role",
            target_id=role.id,
            target_label=role.name,
            details={
                "slug": role.slug,
                "permission_codes": list(
                    role.permissions.order_by("id").values_list("code", flat=True)
                ),
            },
            request=request,
        )
        return Response(RoleSerializer(role_with_counts).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        old_codes = list(instance.permissions.order_by("id").values_list("code", flat=True))
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        role = serializer.save()
        role_with_counts = self.get_queryset().get(pk=role.pk)
        new_codes = list(role.permissions.order_by("id").values_list("code", flat=True))
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_ROLE_UPDATED,
            target_type="role",
            target_id=role.id,
            target_label=role.name,
            details={
                "slug": role.slug,
                "previous_permissions": old_codes,
                "new_permissions": new_codes,
            },
            request=request,
        )
        return Response(RoleSerializer(role_with_counts).data, status=status.HTTP_200_OK)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        if instance.is_system:
            return Response(
                {"detail": "System roles cannot be deleted."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if instance.users.exists():
            return Response(
                {"detail": "Cannot delete a role that still has assigned users."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        role_id = instance.id
        role_name = instance.name
        role_slug = instance.slug
        instance.delete()
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_ROLE_DELETED,
            target_type="role",
            target_id=role_id,
            target_label=role_name,
            details={"slug": role_slug},
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AuditLogListView(generics.ListAPIView):
    """Paginated, filterable list of system logs for Superadmin only."""

    queryset = AuditLog.objects.select_related("actor").all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsSuperadmin]
    filterset_class = AuditLogFilter
    search_fields = [
        "actor__email",
        "actor__full_name",
        "target_label",
        "target_type",
        "target_id",
        "action",
        "ip_address",
    ]
    ordering_fields = ["created_at", "action", "id"]
    ordering = ["-created_at", "-id"]
