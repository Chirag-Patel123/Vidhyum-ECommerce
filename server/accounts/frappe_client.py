from __future__ import annotations

import json
import logging
import os
import sys
from urllib.parse import quote

import requests

logger = logging.getLogger(__name__)


def _get_frappe_config() -> tuple[str, str, str] | None:
    """Return (url, api_key, api_secret) if all Frappe env vars are configured."""
    if "test" in sys.argv:
        return None
    frappe_url = os.getenv("FRAPPE_URL", "").strip().rstrip("/")
    api_key = os.getenv("FRAPPE_API_KEY", "").strip()
    api_secret = os.getenv("FRAPPE_API_SECRET", "").strip()
    if not all([frappe_url, api_key, api_secret]):
        return None
    return frappe_url, api_key, api_secret


def _fetch_frappe_resource(
    doctype: str,
    fields: list[str],
    filters: list[list[str]] | None = None,
    limit: int = 50,
) -> list[dict]:
    """Fetch records for a Frappe DocType via the Resource API using token auth."""
    config = _get_frappe_config()
    if not config:
        return []
    frappe_url, api_key, api_secret = config

    headers = {
        "Authorization": f"token {api_key}:{api_secret}",
        "Accept": "application/json",
    }

    params: dict[str, str | int] = {
        "fields": json.dumps(fields),
        "limit_page_length": limit,
    }
    if filters:
        params["filters"] = json.dumps(filters)

    try:
        response = requests.get(
            f"{frappe_url}/api/resource/{doctype}",
            headers=headers,
            params=params,
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data", [])
    except requests.exceptions.RequestException as exc:
        logger.warning("Frappe %s API Error: %s", doctype, exc)
        return []


def get_frappe_issues(status: str = "Open", limit: int = 50) -> list[dict]:
    """Fetch issues from Frappe's Resource API."""
    return _fetch_frappe_resource(
        doctype="Issue",
        fields=["name", "subject", "status", "raised_by", "description"],
        filters=[["status", "=", status]],
        limit=limit,
    )


def create_frappe_issue(
    subject: str,
    description: str = "",
    priority: str = "Medium",
    raised_by: str | None = None,
) -> tuple[dict | None, str | None]:
    """Create a new Issue in Frappe via POST /api/resource/Issue."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    payload: dict[str, str] = {
        "subject": subject,
        "description": description,
        "priority": priority,
    }
    if raised_by:
        payload["raised_by"] = raised_by

    try:
        response = requests.post(
            f"{frappe_url}/api/resource/Issue",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data"), None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Create Issue Error: %s", detail)
        return None, detail


def get_frappe_todos(status: str = "Open", limit: int = 50) -> list[dict]:
    """Fetch ToDo tasks from Frappe's Resource API."""
    return _fetch_frappe_resource(
        doctype="ToDo",
        fields=["name", "description", "priority", "date", "status"],
        filters=[["status", "=", status]],
        limit=limit,
    )


def create_frappe_todo(
    description: str,
    priority: str = "Medium",
    due_date: str | None = None,
) -> tuple[dict | None, str | None]:
    """Create a new ToDo in Frappe via POST /api/resource/ToDo."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    payload: dict[str, str] = {
        "description": description,
        "priority": priority,
        "status": "Open",
    }
    if due_date:
        payload["date"] = due_date

    try:
        response = requests.post(
            f"{frappe_url}/api/resource/ToDo",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data"), None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Create ToDo Error: %s", detail)
        return None, detail


def _extract_frappe_error(exc: requests.exceptions.RequestException) -> str:
    """Extract a concise error message from a Frappe HTTP exception."""
    resp = getattr(exc, "response", None)
    if resp is not None:
        try:
            body = resp.json()
            if body.get("exception"):
                return str(body["exception"]).split("\n")[0]
            if body.get("message"):
                return str(body["message"])
        except ValueError:
            pass
        return f"Frappe returned HTTP {resp.status_code}"
    return str(exc)


def send_frappe_email(
    to_email: str, subject: str, message: str
) -> tuple[bool, str | None]:
    """Queue an outgoing email via a whitelisted Frappe API Server Script."""
    config = _get_frappe_config()
    if not config or not to_email:
        return False, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config
    email_method = os.getenv("FRAPPE_EMAIL_METHOD", "send_notification_email").strip()

    headers = {
        "Authorization": f"token {api_key}:{api_secret}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    payload = {
        "recipients": [to_email],
        "subject": subject,
        "message": message,
    }

    try:
        response = requests.post(
            f"{frappe_url}/api/method/{email_method}",
            headers=headers,
            json=payload,
            timeout=30,
        )
        response.raise_for_status()
        return True, None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe %s Error: %s", email_method, detail)
        return False, detail


def upload_frappe_file(file_obj, is_private: bool = True) -> dict | None:
    """Upload a file to Frappe's File DocType via /api/method/upload_file."""
    config = _get_frappe_config()
    if not config or file_obj is None:
        return None
    frappe_url, api_key, api_secret = config

    content_type = getattr(file_obj, "content_type", None) or "application/octet-stream"
    files = {"file": (file_obj.name, file_obj.read(), content_type)}
    data = {"is_private": 1 if is_private else 0}

    try:
        response = requests.post(
            f"{frappe_url}/api/method/upload_file",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Accept": "application/json",
            },
            files=files,
            data=data,
            timeout=30,
        )
        response.raise_for_status()
        return response.json().get("message")
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe File Upload Error: %s", detail)
        return None


def get_frappe_user_profile(email: str) -> tuple[dict | None, str | None]:
    """Fetch a Frappe User record via GET /api/resource/User/{email}."""
    config = _get_frappe_config()
    if not config or not email:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    encoded_email = quote(email, safe="")
    try:
        response = requests.get(
            f"{frappe_url}/api/resource/User/{encoded_email}",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Accept": "application/json",
            },
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data"), None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe User Profile Fetch Error: %s", detail)
        return None, detail


def update_frappe_user_profile(
    email: str,
    first_name: str | None = None,
    middle_name: str | None = None,
    last_name: str | None = None,
    phone: str | None = None,
    username: str | None = None,
    gender: str | None = None,
    birth_date: str | None = None,
) -> tuple[dict | None, str | None]:
    """Update a Frappe User record via PUT /api/resource/User/{email}."""
    config = _get_frappe_config()
    if not config or not email:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    payload: dict[str, str] = {}
    if first_name is not None:
        payload["first_name"] = first_name
    if middle_name is not None:
        payload["middle_name"] = middle_name
    if last_name is not None:
        payload["last_name"] = last_name
    if phone is not None:
        payload["phone"] = phone
        payload["mobile_no"] = phone
    if username is not None and username != "":
        payload["username"] = username
    if gender is not None:
        payload["gender"] = gender
    if birth_date is not None:
        payload["birth_date"] = birth_date

    if not payload:
        return None, "No profile fields provided to sync."

    encoded_email = quote(email, safe="")
    try:
        response = requests.put(
            f"{frappe_url}/api/resource/User/{encoded_email}",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data"), None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe User Profile Sync Error: %s", detail)
        return None, detail


def set_frappe_user_enabled(email: str, enabled: bool) -> tuple[bool, str | None]:
    """Enable or disable a Frappe User via PUT /api/resource/User/{email}."""
    config = _get_frappe_config()
    if not config or not email:
        return False, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    encoded_email = quote(email, safe="")
    try:
        response = requests.put(
            f"{frappe_url}/api/resource/User/{encoded_email}",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json={"enabled": 1 if enabled else 0},
            timeout=10,
        )
        response.raise_for_status()
        return True, None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe User Status Sync Error (%s): %s", email, detail)
        return False, detail


def delete_or_disable_frappe_user(email: str) -> tuple[str, str | None]:
    """Delete a Frappe User, or disable them if Frappe blocks deletion."""
    config = _get_frappe_config()
    if not config or not email:
        return "skipped", "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    encoded_email = quote(email, safe="")
    headers = {
        "Authorization": f"token {api_key}:{api_secret}",
        "Accept": "application/json",
    }
    try:
        response = requests.delete(
            f"{frappe_url}/api/resource/User/{encoded_email}",
            headers=headers,
            timeout=10,
        )
        if response.status_code == 404:
            return "not_found", None
        response.raise_for_status()
        return "deleted", None
    except requests.exceptions.RequestException as exc:
        delete_detail = _extract_frappe_error(exc)
        logger.warning("Frappe User Delete Error (%s): %s", email, delete_detail)
        disabled, disable_detail = set_frappe_user_enabled(email, False)
        if disabled:
            return "disabled", None
        return "failed", disable_detail or delete_detail


def create_frappe_user(
    email: str,
    full_name: str = "",
    username: str = "",
    phone: str = "",
    enabled: bool = True,
) -> tuple[dict | None, str | None]:
    """Create a Frappe User via POST /api/resource/User."""
    config = _get_frappe_config()
    if not config or not email:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    parts = [p for p in full_name.strip().split() if p]
    first_name = parts[0] if parts else email.split("@")[0]
    middle_name = " ".join(parts[1:-1]) if len(parts) > 2 else ""
    last_name = parts[-1] if len(parts) > 1 else ""

    payload: dict[str, object] = {
        "email": email.strip().lower(),
        "first_name": first_name,
        "enabled": 1 if enabled else 0,
        "send_welcome_email": 0,
    }
    if middle_name:
        payload["middle_name"] = middle_name
    if last_name:
        payload["last_name"] = last_name
    if username:
        payload["username"] = username.strip()
    if phone:
        payload["phone"] = phone.strip()

    try:
        response = requests.post(
            f"{frappe_url}/api/resource/User",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data"), None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe User Create Error (%s): %s", email, detail)
        return None, detail


def notify_superadmins_role_change(
    actor,
    target_user,
    previous_role: str | None,
    new_role: str | None,
) -> None:
    """Email active Superadmins and send in-app alerts whenever a role is assigned or changed."""
    from .models import InAppNotification, User
    from .notifications import create_notification_for_roles, create_notification_for_user

    actor_role = getattr(actor, "role", None)
    actor_label = f"{actor.full_name} ({actor.email})" if getattr(actor, "full_name", "") else actor.email
    target_label = (
        f"{target_user.full_name} ({target_user.email})"
        if getattr(target_user, "full_name", "")
        else target_user.email
    )
    prev_label = previous_role or "None"
    new_label = new_role or "None"

    # In-app notification for the affected user
    if target_user and getattr(actor, "id", None) != getattr(target_user, "id", None):
        create_notification_for_user(
            target_user,
            category=InAppNotification.CATEGORY_ROLE_CHANGE,
            title="Role Updated",
            message=f"Your role was changed from {prev_label} to {new_label} by {actor.full_name or actor.email}.",
            link="/dashboard",
        )

    if not actor_role or actor_role.slug != "admin":
        return

    # In-app notification for Superadmins when an Admin changes a role
    create_notification_for_roles(
        ["superadmin"],
        category=InAppNotification.CATEGORY_ROLE_CHANGE,
        title="Admin Role Assignment",
        message=f"{actor.full_name or actor.email} changed {target_user.full_name or target_user.email} from {prev_label} to {new_label}.",
        link="/users",
    )

    superadmin_emails = list(
        User.objects.filter(role__slug="superadmin", is_active=True)
        .exclude(email="")
        .values_list("email", flat=True)
    )
    if not superadmin_emails:
        return

    subject = f"Role Assignment Alert: {target_user.email} -> {new_label}"
    message = (
        f"<p><strong>Role Change Notification</strong></p>"
        f"<p><strong>Changed By (Admin):</strong> {actor_label}</p>"
        f"<p><strong>Target User:</strong> {target_label}</p>"
        f"<p><strong>Role Change:</strong> {prev_label} &rarr; <strong>{new_label}</strong></p>"
    )

    for admin_email in superadmin_emails:
        sent, detail = send_frappe_email(admin_email, subject, message)
        if not sent:
            logger.warning(
                "Failed to notify Superadmin %s of role change: %s",
                admin_email,
                detail,
            )


def get_frappe_events(limit: int = 50) -> list[dict]:
    """Fetch open Calendar Events from Frappe's Resource API."""
    return _fetch_frappe_resource(
        doctype="Event",
        fields=[
            "name",
            "subject",
            "starts_on",
            "ends_on",
            "event_type",
            "status",
            "description",
            "sync_with_google_calendar",
            "owner",
        ],
        filters=[["status", "=", "Open"]],
        limit=limit,
    )


def create_frappe_event(
    subject: str,
    starts_on: str,
    ends_on: str = "",
    event_type: str = "Public",
    description: str = "",
    sync_with_google_calendar: bool = True,
    created_by_label: str = "",
    subject_creator: str = "",
) -> tuple[dict | None, str | None]:
    """Create a Calendar Event in Frappe via POST /api/resource/Event."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    title_tag = subject_creator or created_by_label
    display_subject = (
        f"{subject} ({title_tag})"[:140] if title_tag else subject[:140]
    )

    payload: dict[str, object] = {
        "subject": display_subject,
        "starts_on": starts_on,
        "event_type": event_type,
        "status": "Open",
        "sync_with_google_calendar": 1 if sync_with_google_calendar else 0,
    }
    if sync_with_google_calendar:
        calendars = _fetch_frappe_resource(
            doctype="Google Calendar",
            fields=["name"],
            filters=[["enable", "=", 1]],
            limit=1,
        )
        if calendars:
            payload["google_calendar"] = calendars[0]["name"]
        else:
            payload["sync_with_google_calendar"] = 0
    if ends_on:
        payload["ends_on"] = ends_on
    full_description = description.strip()
    if created_by_label:
        creator_line = f"Created by: {created_by_label}"
        full_description = (
            f"{creator_line}\n{full_description}" if full_description else creator_line
        )
    if full_description:
        payload["description"] = full_description

    try:
        response = requests.post(
            f"{frappe_url}/api/resource/Event",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data"), None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Create Event Error: %s", detail)
        return None, detail


def get_frappe_event(event_name: str) -> tuple[dict | None, str | None]:
    """Fetch a single Calendar Event from Frappe via GET /api/resource/Event/{name}."""
    config = _get_frappe_config()
    if not config or not event_name:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    encoded_name = quote(event_name, safe="")
    try:
        response = requests.get(
            f"{frappe_url}/api/resource/Event/{encoded_name}",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Accept": "application/json",
            },
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data"), None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Get Event Error (%s): %s", event_name, detail)
        return None, detail


def update_frappe_event(
    event_name: str,
    subject: str | None = None,
    starts_on: str | None = None,
    ends_on: str | None = None,
    event_type: str | None = None,
    description: str | None = None,
    sync_with_google_calendar: bool | None = None,
) -> tuple[dict | None, str | None]:
    """Update a Calendar Event in Frappe via PUT /api/resource/Event/{name}."""
    config = _get_frappe_config()
    if not config or not event_name:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    payload: dict[str, object] = {}
    if subject is not None:
        payload["subject"] = subject[:140]
    if starts_on is not None:
        payload["starts_on"] = starts_on
    if ends_on is not None:
        payload["ends_on"] = ends_on
    if event_type is not None:
        payload["event_type"] = event_type
    if description is not None:
        payload["description"] = description
    if sync_with_google_calendar is not None:
        payload["sync_with_google_calendar"] = 1 if sync_with_google_calendar else 0
        if sync_with_google_calendar:
            calendars = _fetch_frappe_resource(
                doctype="Google Calendar",
                fields=["name"],
                filters=[["enable", "=", 1]],
                limit=1,
            )
            if calendars:
                payload["google_calendar"] = calendars[0]["name"]

    encoded_name = quote(event_name, safe="")
    try:
        response = requests.put(
            f"{frappe_url}/api/resource/Event/{encoded_name}",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return response.json().get("data"), None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Update Event Error (%s): %s", event_name, detail)
        return None, detail


def delete_frappe_event(event_name: str) -> tuple[bool, str | None]:
    """Delete a Calendar Event in Frappe via DELETE /api/resource/Event/{name}."""
    config = _get_frappe_config()
    if not config or not event_name:
        return False, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    encoded_name = quote(event_name, safe="")
    try:
        response = requests.delete(
            f"{frappe_url}/api/resource/Event/{encoded_name}",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Accept": "application/json",
            },
            timeout=10,
        )
        response.raise_for_status()
        return True, None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Delete Event Error (%s): %s", event_name, detail)
        return False, detail


def push_activity_log_to_frappe(
    action: str,
    actor_label: str = "System",
    target_type: str = "",
    target_label: str = "",
    details: dict | None = None,
    ip_address: str | None = None,
) -> tuple[bool, str | None]:
    """Push an audit log entry to Frappe's Activity Log DocType."""
    config = _get_frappe_config()
    if not config:
        return False, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    target_part = target_label or target_type or "-"
    subject = f"[{action}] {actor_label} -> {target_part}"[:140]
    content_lines = [
        f"Action: {action}",
        f"Actor: {actor_label}",
        f"Target: {target_type} {target_part}".strip(),
    ]
    if details:
        content_lines.append(f"Details: {json.dumps(details)}")

    payload: dict[str, str] = {
        "subject": subject,
        "content": "\n".join(content_lines),
        "status": "Success",
        "full_name": actor_label[:140],
    }
    if ip_address:
        payload["ip_address"] = ip_address

    try:
        log_method = os.getenv("FRAPPE_LOG_METHOD", "log_website_activity").strip()
        response = requests.post(
            f"{frappe_url}/api/method/{log_method}",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return True, None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Activity Log Error (%s): %s", action, detail)
        return False, detail


def sync_google_calendar(calendar_name: str = "") -> tuple[list[str] | None, str | None]:
    """Trigger Frappe Google Calendar sync via frappe.integrations...google_calendar.sync."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config

    calendar_names = [calendar_name] if calendar_name else [
        c["name"]
        for c in _fetch_frappe_resource(
            doctype="Google Calendar",
            fields=["name"],
            filters=[["enable", "=", 1]],
            limit=10,
        )
        if c.get("name")
    ]
    if not calendar_names:
        return None, "No enabled Google Calendar found in Frappe."

    messages: list[str] = []
    for name in calendar_names:
        try:
            response = requests.post(
                f"{frappe_url}/api/method/frappe.integrations.doctype.google_calendar.google_calendar.sync",
                headers={
                    "Authorization": f"token {api_key}:{api_secret}",
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                json={"g_calendar": name},
                timeout=30,
            )
            response.raise_for_status()
            msg = response.json().get("message")
            if isinstance(msg, list):
                messages.extend(str(item) for item in msg)
            elif msg:
                messages.append(str(msg))
            else:
                messages.append(f"Synced {name}")
        except requests.exceptions.RequestException as exc:
            detail = _extract_frappe_error(exc)
            logger.warning("Frappe Google Calendar Sync Error (%s): %s", name, detail)
            return None, detail

    return messages, None


def create_frappe_sales_order(order) -> tuple[dict | None, str | None]:
    """Best-effort sync of a Vidhyum Django Order to a Frappe Sales Order."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config
    headers = {
        "Authorization": f"token {api_key}:{api_secret}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    try:
        from datetime import timedelta

        # Skip if Sales Order with this po_no already exists
        existing = _fetch_frappe_resource(
            doctype="Sales Order",
            fields=["name"],
            filters=[["po_no", "=", order.order_number]],
            limit=1,
        )
        if existing:
            return existing[0], None

        # Ensure Customer exists in Frappe
        customer_name = (order.customer_name or order.customer_email or "Vidhyum Customer").strip()
        cust_exists = _fetch_frappe_resource(
            doctype="Customer",
            fields=["name"],
            filters=[["name", "=", customer_name]],
            limit=1,
        )
        if not cust_exists:
            cust_resp = requests.post(
                f"{frappe_url}/api/resource/Customer",
                headers=headers,
                json={
                    "customer_name": customer_name,
                    "customer_type": "Company",
                    "email_id": order.customer_email or "",
                },
                timeout=10,
            )
            if not cust_resp.ok:
                logger.warning(
                    "Frappe Customer create failed for %s: %s",
                    customer_name,
                    cust_resp.text[:300],
                )

        tx_date = order.created_at.strftime("%Y-%m-%d")
        delivery_date = (order.created_at + timedelta(days=7)).strftime("%Y-%m-%d")

        items_payload = [
            {
                "item_code": it.sku.strip().upper(),
                "item_name": it.name,
                "qty": float(it.quantity),
                "rate": float(it.unit_price),
                "delivery_date": delivery_date,
            }
            for it in order.items.all()
        ]
        if not items_payload:
            return None, "Order has no items."

        so_resp = requests.post(
            f"{frappe_url}/api/resource/Sales Order",
            headers=headers,
            json={
                "customer": customer_name,
                "po_no": order.order_number,
                "transaction_date": tx_date,
                "delivery_date": delivery_date,
                "items": items_payload,
            },
            timeout=15,
        )
        so_resp.raise_for_status()
        data = so_resp.json().get("data", {})
        logger.info("Synced order %s -> Frappe Sales Order %s", order.order_number, data.get("name"))
        return data, None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Sales Order sync failed (%s): %s", order.order_number, detail)
        return None, detail
    except Exception as exc:
        logger.warning("Unexpected Frappe Sales Order sync error (%s): %s", order.order_number, exc)
        return None, str(exc)


def submit_frappe_sales_order(order_number: str) -> tuple[dict | None, str | None]:
    """Submit a Draft Frappe Sales Order matching `po_no = order_number`."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config
    headers = {
        "Authorization": f"token {api_key}:{api_secret}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    try:
        rows = _fetch_frappe_resource(
            doctype="Sales Order",
            fields=["name", "docstatus", "status"],
            filters=[["po_no", "=", order_number]],
            limit=1,
        )
        if not rows:
            return None, f"No Frappe Sales Order found for {order_number}."
        so = rows[0]
        if int(so.get("docstatus", 0)) == 1:
            return so, None

        so_name = quote(so["name"], safe="")
        resp = requests.put(
            f"{frappe_url}/api/resource/Sales Order/{so_name}",
            headers=headers,
            json={"docstatus": 1},
            timeout=15,
        )
        resp.raise_for_status()
        data = resp.json().get("data", {})
        logger.info("Submitted Frappe Sales Order %s (%s) -> %s", so["name"], order_number, data.get("status"))
        return data, None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Sales Order submit failed (%s): %s", order_number, detail)
        return None, detail


def update_frappe_sales_order_status(order_number: str, target_status: str) -> tuple[dict | None, str | None]:
    """Update a Frappe Sales Order status (e.g. 'On Hold', 'Completed', 'Closed') by `po_no`."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."
    frappe_url, api_key, api_secret = config
    headers = {
        "Authorization": f"token {api_key}:{api_secret}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    try:
        rows = _fetch_frappe_resource(
            doctype="Sales Order",
            fields=["name", "docstatus", "status"],
            filters=[["po_no", "=", order_number]],
            limit=1,
        )
        if not rows:
            return None, f"No Frappe Sales Order found for {order_number}."
        so = rows[0]
        so_name = quote(so["name"], safe="")

        # Draft orders can only be updated directly via status field
        if int(so.get("docstatus", 0)) == 0:
            if target_status == "On Hold":
                target_status = "Draft"
            resp = requests.put(
                f"{frappe_url}/api/resource/Sales Order/{so_name}",
                headers=headers,
                json={"status": target_status},
                timeout=15,
            )
            resp.raise_for_status()
            return resp.json().get("data", {}), None

        # Submitted orders use ERPNext's update_status method
        resp = requests.post(
            f"{frappe_url}/api/method/erpnext.selling.doctype.sales_order.sales_order.update_status",
            headers=headers,
            json={"status": target_status, "name": so["name"]},
            timeout=15,
        )
        resp.raise_for_status()
        logger.info("Updated Frappe Sales Order %s (%s) -> %s", so["name"], order_number, target_status)
        return {"name": so["name"], "status": target_status}, None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe Sales Order status update failed (%s): %s", order_number, detail)
        return None, detail


def create_frappe_rfq(quote_obj) -> tuple[dict | None, str | None]:
    """Create an ERPNext Request for Quotation (RFQ) for a QuoteRequest.

    Uses 'Vidhyum' as the Supplier (creating it if missing) and resolves/creates
    the Item from the quote's product SKU or typed part number.
    """
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."

    frappe_url, api_key, api_secret = config
    headers = {
        "Authorization": f"token {api_key}:{api_secret}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    from datetime import date

    today_str = date.today().isoformat()
    schedule_date = (
        quote_obj.required_by.isoformat()
        if hasattr(quote_obj.required_by, "isoformat")
        else str(quote_obj.required_by)
    ) if quote_obj.required_by else today_str

    try:
        # 1. Company
        companies = _fetch_frappe_resource("Company", fields=["name"], limit=1)
        company_name = companies[0]["name"] if companies else "Scad Technologies"

        # 2. Ensure Supplier "Vidhyum" exists
        supplier_name = "Vidhyum"
        sup_check = requests.get(
            f"{frappe_url}/api/resource/Supplier/{quote(supplier_name, safe='')}",
            headers=headers,
            timeout=10,
        )
        if sup_check.status_code == 404:
            sgs = _fetch_frappe_resource("Supplier Group", fields=["name"], filters=[["is_group", "=", 0]], limit=1)
            supplier_group = sgs[0]["name"] if sgs else "Local"
            sup_create = requests.post(
                f"{frappe_url}/api/resource/Supplier",
                headers=headers,
                json={
                    "supplier_name": supplier_name,
                    "supplier_group": supplier_group,
                    "supplier_type": "Company",
                },
                timeout=15,
            )
            sup_create.raise_for_status()

        # 3. Ensure Item exists
        raw_code = (
            quote_obj.product.sku
            if quote_obj.product_id and quote_obj.product.sku
            else quote_obj.part_number
        ).strip()
        item_code = raw_code[:140]
        item_name = (
            quote_obj.product.name
            if quote_obj.product_id and quote_obj.product.name
            else quote_obj.part_number
        ).strip()[:140]

        item_check = requests.get(
            f"{frappe_url}/api/resource/Item/{quote(item_code, safe='')}",
            headers=headers,
            timeout=10,
        )
        if item_check.status_code == 404:
            igs = _fetch_frappe_resource("Item Group", fields=["name"], filters=[["is_group", "=", 0]], limit=1)
            item_group = igs[0]["name"] if igs else "Products"
            item_create = requests.post(
                f"{frappe_url}/api/resource/Item",
                headers=headers,
                json={
                    "item_code": item_code,
                    "item_name": item_name,
                    "item_group": item_group,
                    "stock_uom": "Nos",
                    "is_stock_item": 0,
                },
                timeout=15,
            )
            item_create.raise_for_status()

        # 4. Create Request for Quotation
        msg_lines = [
            f"Storefront RFQ #{quote_obj.pk}",
            f"Customer: {quote_obj.name}",
            f"Company: {quote_obj.company}",
            f"Email: {quote_obj.email}",
            f"Phone: {quote_obj.phone}",
        ]
        if quote_obj.specifications:
            msg_lines.append(f"Specifications: {quote_obj.specifications}")

        payload = {
            "company": company_name,
            "transaction_date": today_str,
            "message_for_supplier": "\n".join(msg_lines),
            "suppliers": [
                {
                    "supplier": supplier_name,
                    "email_id": quote_obj.email or "",
                }
            ],
            "items": [
                {
                    "item_code": item_code,
                    "qty": quote_obj.quantity,
                    "uom": "Nos",
                    "conversion_factor": 1,
                    "schedule_date": schedule_date,
                }
            ],
        }
        resp = requests.post(
            f"{frappe_url}/api/resource/Request for Quotation",
            headers=headers,
            json=payload,
            timeout=15,
        )
        resp.raise_for_status()
        data = resp.json().get("data", {})
        logger.info("Created Frappe RFQ %s for QuoteRequest #%s", data.get("name"), quote_obj.pk)
        return data, None
    except requests.exceptions.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe RFQ creation failed for QuoteRequest #%s: %s", quote_obj.pk, detail)
        return None, detail
