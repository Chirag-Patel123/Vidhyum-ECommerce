from __future__ import annotations

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import AuditLogListView, PermissionListView, RoleViewSet

router = DefaultRouter()
router.register("roles", RoleViewSet, basename="role")

urlpatterns = [
    path("permissions/", PermissionListView.as_view(), name="permission-list"),
    path("audit-logs/", AuditLogListView.as_view(), name="audit-log-list"),
    path("", include(router.urls)),
]
