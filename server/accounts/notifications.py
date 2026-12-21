from __future__ import annotations

from django.contrib.auth import get_user_model

from .models import InAppNotification

User = get_user_model()


def create_notification_for_user(
    recipient,
    *,
    category: str,
    title: str,
    message: str,
    link: str = "",
) -> InAppNotification | None:
    """Create a single in-app notification for one active user."""
    if not recipient or not getattr(recipient, "is_active", False):
        return None
    return InAppNotification.objects.create(
        recipient=recipient,
        category=category,
        title=title[:160],
        message=message,
        link=link[:255],
    )


def create_notification_for_roles(
    role_slugs: list[str] | tuple[str, ...],
    *,
    category: str,
    title: str,
    message: str,
    link: str = "",
    exclude_user_id: int | None = None,
) -> int:
    """Bulk-create in-app notifications for all active users matching any role slug."""
    qs = User.objects.filter(is_active=True, role__slug__in=list(role_slugs))
    if exclude_user_id is not None:
        qs = qs.exclude(id=exclude_user_id)

    recipients = list(qs.only("id"))
    if not recipients:
        return 0

    rows = [
        InAppNotification(
            recipient=u,
            category=category,
            title=title[:160],
            message=message,
            link=link[:255],
        )
        for u in recipients
    ]
    InAppNotification.objects.bulk_create(rows)
    return len(rows)


def create_notification_for_all_active(
    *,
    category: str,
    title: str,
    message: str,
    link: str = "",
    exclude_user_id: int | None = None,
) -> int:
    """Bulk-create in-app notifications for all active users (e.g., calendar events)."""
    qs = User.objects.filter(is_active=True)
    if exclude_user_id is not None:
        qs = qs.exclude(id=exclude_user_id)

    recipients = list(qs.only("id"))
    if not recipients:
        return 0

    rows = [
        InAppNotification(
            recipient=u,
            category=category,
            title=title[:160],
            message=message,
            link=link[:255],
        )
        for u in recipients
    ]
    InAppNotification.objects.bulk_create(rows)
    return len(rows)
