from __future__ import annotations

import django_filters

from .models import User


class UserFilter(django_filters.FilterSet):
    """FilterSet supporting ?role= (slug or id), ?exclude_role=, and ?is_active=."""

    role = django_filters.CharFilter(method="filter_role")
    exclude_role = django_filters.CharFilter(method="filter_exclude_role")
    is_active = django_filters.BooleanFilter(field_name="is_active")

    class Meta:
        model = User
        fields = ["role", "exclude_role", "is_active"]

    def filter_role(self, queryset, name: str, value: str):
        cleaned = (value or "").strip()
        if not cleaned:
            return queryset
        if cleaned.isdigit():
            return queryset.filter(role_id=int(cleaned))
        return queryset.filter(role__slug__iexact=cleaned)

    def filter_exclude_role(self, queryset, name: str, value: str):
        cleaned = (value or "").strip()
        if not cleaned:
            return queryset
        if cleaned.isdigit():
            return queryset.exclude(role_id=int(cleaned))
        return queryset.exclude(role__slug__iexact=cleaned)
