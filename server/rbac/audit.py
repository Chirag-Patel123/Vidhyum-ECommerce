from __future__ import annotations

import sys
import threading
from typing import Any

from .models import AuditLog


def get_client_ip(request) -> str | None:
    """Extract client IP address from request headers or REMOTE_ADDR."""
    if request is None:
        return None
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _sync_log_async(entry: AuditLog, actor_label: str) -> None:
    from accounts.frappe_client import push_activity_log_to_frappe

    push_activity_log_to_frappe(
        action=entry.action,
        actor_label=actor_label,
        target_type=entry.target_type,
        target_label=entry.target_label,
        details=entry.details,
        ip_address=entry.ip_address,
    )


def log_audit_event(
    *,
    actor=None,
    action: str,
    target_type: str = "",
    target_id: Any = "",
    target_label: str = "",
    details: dict[str, Any] | None = None,
    request=None,
) -> AuditLog:
    """Persist an audit log entry and mirror it asynchronously to Frappe Activity Log."""
    auth_actor = actor if getattr(actor, "is_authenticated", False) else None
    entry = AuditLog.objects.create(
        actor=auth_actor,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id is not None else "",
        target_label=target_label,
        details=details or {},
        ip_address=get_client_ip(request),
    )

    if "test" not in sys.argv:
        actor_label = (
            getattr(auth_actor, "email", None)
            or getattr(auth_actor, "full_name", None)
            or "System"
        )
        threading.Thread(
            target=_sync_log_async,
            args=(entry, actor_label),
            daemon=True,
        ).start()

    return entry
