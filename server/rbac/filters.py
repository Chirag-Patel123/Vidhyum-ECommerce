from __future__ import annotations

import django_filters

from .models import AuditLog

CATEGORY_ACTIONS = {
    "audit": [
        AuditLog.ACTION_LOGIN,
        AuditLog.ACTION_REGISTER,
        AuditLog.ACTION_PASSWORD_CHANGED,
        AuditLog.ACTION_USER_CREATED,
        AuditLog.ACTION_USER_UPDATED,
        AuditLog.ACTION_USER_STATUS_CHANGED,
        AuditLog.ACTION_USER_DELETED,
    ],
    "calendar": [
        AuditLog.ACTION_EVENT_CREATED,
        AuditLog.ACTION_EVENT_UPDATED,
        AuditLog.ACTION_EVENT_DELETED,
    ],
    "role_change": [
        AuditLog.ACTION_USER_ROLE_CHANGED,
        AuditLog.ACTION_ROLE_CREATED,
        AuditLog.ACTION_ROLE_UPDATED,
        AuditLog.ACTION_ROLE_DELETED,
    ],
    "other": [
        AuditLog.ACTION_EMAIL_SENT,
        AuditLog.ACTION_FILE_UPLOADED,
        AuditLog.ACTION_PROFILE_SYNCED,
    ],
}


class AuditLogFilter(django_filters.FilterSet):
    """FilterSet supporting ?action= and ?category= filtering on system logs."""

    action = django_filters.CharFilter(field_name="action", lookup_expr="iexact")
    category = django_filters.CharFilter(method="filter_category")

    class Meta:
        model = AuditLog
        fields = ["action", "category"]

    def filter_category(self, queryset, name, value):
        actions = CATEGORY_ACTIONS.get((value or "").strip().lower())
        if not actions:
            return queryset
        return queryset.filter(action__in=actions)
