from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import json
import os

from django.conf import settings
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from rbac.audit import log_audit_event
from rbac.models import AuditLog

from .models import InAppNotification, User
from .notifications import (
    create_notification_for_all_active,
    create_notification_for_roles,
    create_notification_for_user,
)


def _is_authorized_webhook(request) -> bool:
    """Verify FRAPPE_WEBHOOK_SECRET if configured, else allow localhost in DEBUG mode."""
    configured_secret = os.getenv("FRAPPE_WEBHOOK_SECRET", "").strip()
    if configured_secret:
        header_secret = (
            request.headers.get("X-Frappe-Webhook-Secret", "").strip()
            or request.query_params.get("secret", "").strip()
        )
        if header_secret and hmac.compare_digest(header_secret, configured_secret):
            return True

        signature = request.headers.get("X-Frappe-Webhook-Signature", "").strip()
        if signature:
            digest = hmac.new(
                configured_secret.encode("utf-8"),
                request.body,
                hashlib.sha256,
            ).digest()
            expected_b64 = base64.b64encode(digest).decode("utf-8")
            if hmac.compare_digest(signature, expected_b64):
                return True
        return False

    if settings.DEBUG:
        remote_addr = request.META.get("REMOTE_ADDR", "")
        if remote_addr in {"127.0.0.1", "::1", "localhost"}:
            return True
        try:
            ip_obj = ipaddress.ip_address(remote_addr)
            return ip_obj.is_loopback or ip_obj.is_private
        except ValueError:
            return False
    return False


def _parse_bool(val, default: bool = True) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, int):
        return val != 0
    if isinstance(val, str):
        return val.strip().lower() in {"1", "true", "yes", "enabled"}
    return default


class FrappeWebhookView(APIView):
    """Receive instant two-way sync webhooks from Frappe Desk."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        if not _is_authorized_webhook(request):
            return Response(
                {"error": "Unauthorized Frappe webhook request."},
                status=status.HTTP_403_FORBIDDEN,
            )

        payload = request.data
        if not isinstance(payload, dict):
            try:
                payload = json.loads(request.body.decode("utf-8") or "{}")
            except Exception:
                payload = {}

        doctype = (
            payload.get("doctype")
            or payload.get("doc_type")
            or request.headers.get("X-Frappe-Doctype")
            or ""
        ).strip()

        if not doctype:
            if "enabled" in payload and ("email" in payload or "user_type" in payload):
                doctype = "User"
            elif "starts_on" in payload or "event_type" in payload:
                doctype = "Event"
            elif "raised_by" in payload or ("subject" in payload and "priority" in payload):
                doctype = "Issue"
            elif "allocated_to" in payload or "description" in payload:
                doctype = "ToDo"

        if doctype == "User":
            return self._handle_user_webhook(payload, request)
        if doctype == "Issue":
            return self._handle_issue_webhook(payload, request)
        if doctype == "Event":
            return self._handle_event_webhook(payload, request)
        if doctype == "ToDo":
            return self._handle_todo_webhook(payload)

        return Response(
            {"status": "ignored", "reason": f"Unsupported doctype: {doctype or 'unknown'}"},
            status=status.HTTP_200_OK,
        )

    def _handle_user_webhook(self, payload: dict, request) -> Response:
        email = (payload.get("email") or payload.get("name") or "").strip().lower()
        if not email or "@" not in email:
            return Response({"status": "ignored", "reason": "Missing user email."}, status=status.HTTP_200_OK)

        user = User.objects.select_related("role").filter(email__iexact=email).first()
        if not user:
            return Response({"status": "ignored", "reason": "User not found locally."}, status=status.HTTP_200_OK)

        changed_fields: list[str] = []
        old_is_active = user.is_active

        if "enabled" in payload:
            new_is_active = _parse_bool(payload.get("enabled"), default=user.is_active)
            # Protect the last active Superadmin from accidental lockout
            if (
                not new_is_active
                and user.role
                and user.role.slug == "superadmin"
                and User.objects.filter(role__slug="superadmin", is_active=True).exclude(pk=user.pk).count() == 0
            ):
                new_is_active = True
            if new_is_active != user.is_active:
                user.is_active = new_is_active
                changed_fields.append("is_active")

        full_name = (payload.get("full_name") or "").strip()
        if not full_name:
            first = (payload.get("first_name") or "").strip()
            last = (payload.get("last_name") or "").strip()
            full_name = f"{first} {last}".strip()
        if full_name and full_name != user.full_name:
            user.full_name = full_name[:150]
            changed_fields.append("full_name")

        username = (payload.get("username") or "").strip()
        if username and username != user.username:
            if not User.objects.filter(username__iexact=username).exclude(pk=user.pk).exists():
                user.username = username[:100]
                changed_fields.append("username")

        if changed_fields:
            user.save(update_fields=[*changed_fields, "updated_at"])
            action = (
                AuditLog.ACTION_USER_STATUS_CHANGED
                if "is_active" in changed_fields and old_is_active != user.is_active
                else AuditLog.ACTION_USER_UPDATED
            )
            log_audit_event(
                actor=None,
                action=action,
                target_type="user",
                target_id=str(user.id),
                target_label=user.email,
                details={
                    "source": "frappe_webhook",
                    "changed_fields": changed_fields,
                    "is_active": user.is_active,
                },
                request=request,
            )
            status_word = "enabled" if user.is_active else "disabled"
            msg = (
                f"{user.full_name or user.email} was {status_word} from Frappe Desk."
                if "is_active" in changed_fields
                else f"{user.full_name or user.email} profile was updated from Frappe Desk."
            )
            create_notification_for_roles(
                ["superadmin", "admin"],
                category=InAppNotification.CATEGORY_USER_SYNC,
                title="Frappe User Synced",
                message=msg,
                link="/users",
            )

        return Response(
            {"status": "synced", "doctype": "User", "email": user.email, "changed_fields": changed_fields},
            status=status.HTTP_200_OK,
        )

    def _handle_issue_webhook(self, payload: dict, request) -> Response:
        issue_name = (payload.get("name") or "").strip()
        subject = (payload.get("subject") or issue_name or "Frappe Issue").strip()
        issue_status = (payload.get("status") or "Updated").strip()
        raised_by = (payload.get("raised_by") or "").strip().lower()

        create_notification_for_roles(
            ["superadmin", "admin"],
            category=InAppNotification.CATEGORY_ISSUE_SYNC,
            title=f"Frappe Issue {issue_status}",
            message=f"\"{subject}\" ({issue_name or 'Issue'}) is now {issue_status}.",
            link="/dashboard",
        )

        if raised_by:
            raiser = User.objects.filter(email__iexact=raised_by, is_active=True).first()
            if raiser and (not raiser.role or raiser.role.slug not in {"superadmin", "admin"}):
                create_notification_for_user(
                    raiser,
                    category=InAppNotification.CATEGORY_ISSUE_SYNC,
                    title=f"Issue {issue_status}",
                    message=f"Your issue \"{subject}\" is now {issue_status}.",
                    link="/dashboard",
                )

        return Response(
            {"status": "synced", "doctype": "Issue", "name": issue_name, "issue_status": issue_status},
            status=status.HTTP_200_OK,
        )

    def _handle_event_webhook(self, payload: dict, request) -> Response:
        event_name = (payload.get("name") or "").strip()
        subject = (payload.get("subject") or event_name or "Calendar Event").strip()
        starts_on = (payload.get("starts_on") or "").strip()
        webhook_event = (payload.get("event") or payload.get("hook_event") or "updated").strip()

        action = (
            AuditLog.ACTION_EVENT_DELETED
            if webhook_event == "on_trash"
            else AuditLog.ACTION_EVENT_UPDATED
        )
        log_audit_event(
            actor=None,
            action=action,
            target_type="event",
            target_id=event_name,
            target_label=subject,
            details={"source": "frappe_webhook", "starts_on": starts_on, "event": webhook_event},
            request=request,
        )

        when_text = f" ({starts_on})" if starts_on else ""
        create_notification_for_all_active(
            category=InAppNotification.CATEGORY_CALENDAR,
            title="Calendar Synced from Frappe",
            message=f"\"{subject}\"{when_text} was synced from Frappe / Google Calendar.",
            link="/calendar",
        )

        return Response(
            {"status": "synced", "doctype": "Event", "name": event_name},
            status=status.HTTP_200_OK,
        )

    def _handle_todo_webhook(self, payload: dict) -> Response:
        todo_name = (payload.get("name") or "").strip()
        todo_status = (payload.get("status") or "Updated").strip()
        allocated_to = (payload.get("allocated_to") or "").strip().lower()
        description = (payload.get("description") or todo_name or "ToDo item").strip()
        short_desc = description[:90] + ("..." if len(description) > 90 else "")

        create_notification_for_roles(
            ["superadmin", "admin"],
            category=InAppNotification.CATEGORY_ISSUE_SYNC,
            title=f"Frappe ToDo {todo_status}",
            message=f"{short_desc} ({todo_status})",
            link="/dashboard",
        )
        if allocated_to:
            assignee = User.objects.filter(email__iexact=allocated_to, is_active=True).first()
            if assignee and (not assignee.role or assignee.role.slug not in {"superadmin", "admin"}):
                create_notification_for_user(
                    assignee,
                    category=InAppNotification.CATEGORY_ISSUE_SYNC,
                    title=f"ToDo {todo_status}",
                    message=short_desc,
                    link="/dashboard",
                )

        return Response(
            {"status": "synced", "doctype": "ToDo", "name": todo_name},
            status=status.HTTP_200_OK,
        )
