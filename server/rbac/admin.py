from __future__ import annotations

from django.contrib import admin

from .models import AuditLog, Permission, Role


@admin.register(Permission)
class PermissionAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "module")
    list_filter = ("module",)
    search_fields = ("code", "name")


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "is_system", "created_at")
    list_filter = ("is_system",)
    search_fields = ("name", "slug")
    filter_horizontal = ("permissions",)


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("action", "actor", "target_type", "target_label", "ip_address", "created_at")
    list_filter = ("action", "target_type")
    search_fields = ("actor__email", "target_label", "ip_address")
    readonly_fields = (
        "actor",
        "action",
        "target_type",
        "target_id",
        "target_label",
        "details",
        "ip_address",
        "created_at",
    )
