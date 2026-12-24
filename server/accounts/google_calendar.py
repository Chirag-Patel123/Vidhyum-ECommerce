"""Google Calendar OAuth2 sync using an existing Google Cloud web client JSON.

Set in server/.env:
  GOOGLE_CLIENT_SECRET_FILE=C:\\path\\to\\client_secret_*.json
  GOOGLE_REDIRECT_URI=http://localhost:8001/api/v1/google/callback/
"""
from __future__ import annotations

import logging
import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from django.conf import settings

logger = logging.getLogger(__name__)

SCOPES = ["https://www.googleapis.com/auth/calendar"]
TOKEN_PATH = Path(settings.BASE_DIR) / ".google_token.json"
DEFAULT_REDIRECT = "http://localhost:8001/api/v1/google/callback/"


def get_client_secret_file() -> str | None:
    path = (os.getenv("GOOGLE_CLIENT_SECRET_FILE") or "").strip()
    if path and os.path.exists(path):
        return path
    return None


def get_redirect_uri() -> str:
    return (os.getenv("GOOGLE_REDIRECT_URI") or DEFAULT_REDIRECT).strip()


def is_connected() -> bool:
    return TOKEN_PATH.exists()


def get_auth_url() -> tuple[str | None, str | None]:
    secret_file = get_client_secret_file()
    if not secret_file:
        return None, "GOOGLE_CLIENT_SECRET_FILE is not set or does not exist."
    try:
        from google_auth_oauthlib.flow import Flow

        flow = Flow.from_client_secrets_file(
            secret_file,
            scopes=SCOPES,
            redirect_uri=get_redirect_uri(),
            autogenerate_code_verifier=False,
        )
        auth_url, _ = flow.authorization_url(access_type="offline", prompt="consent", include_granted_scopes="true")
        return auth_url, None
    except Exception as exc:
        return None, str(exc)


def handle_callback(code: str) -> tuple[bool, str | None]:
    secret_file = get_client_secret_file()
    if not secret_file:
        return False, "GOOGLE_CLIENT_SECRET_FILE is not configured."
    try:
        from google_auth_oauthlib.flow import Flow

        flow = Flow.from_client_secrets_file(
            secret_file,
            scopes=SCOPES,
            redirect_uri=get_redirect_uri(),
            autogenerate_code_verifier=False,
        )
        flow.fetch_token(code=code)
        TOKEN_PATH.write_text(flow.credentials.to_json(), encoding="utf-8")
        return True, None
    except Exception as exc:
        logger.warning("Google OAuth callback failed: %s", exc)
        return False, str(exc)


def _get_credentials():
    if not TOKEN_PATH.exists():
        return None
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    creds = Credentials.from_authorized_user_file(str(TOKEN_PATH), SCOPES)
    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
        TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")
    return creds


def _build_service():
    creds = _get_credentials()
    if not creds:
        return None
    from googleapiclient.discovery import build

    return build("calendar", "v3", credentials=creds, cache_discovery=False)


def _to_rfc3339(raw: str, fallback_hours: int = 0) -> str:
    raw = (raw or "").strip()
    if raw:
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d"):
            try:
                dt = datetime.strptime(raw[:19], fmt)
                return dt.replace(tzinfo=timezone(timedelta(hours=5, minutes=30))).isoformat()
            except ValueError:
                continue
    return (datetime.now(timezone(timedelta(hours=5, minutes=30))) + timedelta(hours=fallback_hours)).isoformat()


def push_event(ev) -> tuple[dict | None, str | None]:
    service = _build_service()
    if not service:
        return None, "Google Calendar not connected yet. Open http://localhost:8001/api/v1/google/connect/ to sign in."
    try:
        body = {
            "summary": ev.subject,
            "description": ev.description or "",
            "start": {"dateTime": _to_rfc3339(ev.starts_on, 0)},
            "end": {"dateTime": _to_rfc3339(ev.ends_on, 1)},
        }
        created = service.events().insert(calendarId="primary", body=body).execute()
        return created, None
    except Exception as exc:
        logger.warning("Google Calendar push failed: %s", exc)
        return None, str(exc)


def sync_events() -> tuple[dict | None, str | None]:
    service = _build_service()
    if not service:
        return None, "Google Calendar not connected yet. Open http://localhost:8001/api/v1/google/connect/ to sign in."
    try:
        from .models import LocalEvent

        now_iso = datetime.now(timezone.utc).isoformat()
        resp = (
            service.events()
            .list(calendarId="primary", timeMin=now_iso, maxResults=50, singleEvents=True, orderBy="startTime")
            .execute()
        )
        items = resp.get("items", [])
        imported = 0
        for item in items:
            summary = (item.get("summary") or "Untitled Event").strip()
            start = item.get("start", {}).get("dateTime") or item.get("start", {}).get("date") or ""
            end = item.get("end", {}).get("dateTime") or item.get("end", {}).get("date") or ""
            start_norm = start[:19].replace("T", " ")
            end_norm = end[:19].replace("T", " ")
            if not LocalEvent.objects.filter(subject=summary, starts_on=start_norm).exists():
                LocalEvent.objects.create(
                    name=f"GCL-{uuid.uuid4().hex[:6].upper()}",
                    subject=summary,
                    starts_on=start_norm,
                    ends_on=end_norm,
                    description=item.get("description") or "",
                    event_type="Public",
                )
                imported += 1
        return {"imported": imported, "total_remote": len(items)}, None
    except Exception as exc:
        logger.warning("Google Calendar sync failed: %s", exc)
        return None, str(exc)
