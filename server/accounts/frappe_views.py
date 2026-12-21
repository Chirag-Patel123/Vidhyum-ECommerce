from __future__ import annotations

import re
from datetime import datetime

from rest_framework import serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from rbac.audit import log_audit_event
from rbac.models import AuditLog
from rbac.permissions import IsAdminRole

from .frappe_client import (
    create_frappe_event,
    create_frappe_issue,
    create_frappe_todo,
    delete_frappe_event,
    get_frappe_event,
    get_frappe_events,
    get_frappe_issues,
    get_frappe_todos,
    get_frappe_user_profile,
    send_frappe_email,
    sync_google_calendar,
    update_frappe_event,
    update_frappe_user_profile,
    upload_frappe_file,
)
from .models import InAppNotification, User
from .notifications import create_notification_for_all_active

MAX_FRAPPE_FILE_SIZE = 10 * 1024 * 1024  # 10 MB


class EmailValidationSerializer(serializers.Serializer):
    """Validate outgoing Frappe email notification payloads."""

    to = serializers.EmailField()
    subject = serializers.CharField(max_length=200)
    message = serializers.CharField()


class IssueCreateSerializer(serializers.Serializer):
    """Validate Frappe Issue creation payloads."""

    subject = serializers.CharField(max_length=200)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    priority = serializers.ChoiceField(
        choices=["Low", "Medium", "High"],
        required=False,
        default="Medium",
    )


class TodoCreateSerializer(serializers.Serializer):
    """Validate Frappe ToDo creation payloads."""

    description = serializers.CharField()
    priority = serializers.ChoiceField(
        choices=["Low", "Medium", "High"],
        required=False,
        default="Medium",
    )
    date = serializers.DateField(required=False, allow_null=True, default=None)


class FrappeProfileSyncSerializer(serializers.Serializer):
    """Validate Frappe User profile sync payloads."""

    first_name = serializers.CharField(max_length=140, required=False, allow_blank=True)
    middle_name = serializers.CharField(max_length=140, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=140, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    username = serializers.CharField(max_length=140, required=False, allow_blank=True)
    gender = serializers.CharField(max_length=30, required=False, allow_blank=True)
    birth_date = serializers.DateField(required=False, allow_null=True, default=None)


class EventCreateSerializer(serializers.Serializer):
    """Validate Frappe Calendar Event creation payloads."""

    subject = serializers.CharField(max_length=200)
    starts_on = serializers.DateTimeField()
    ends_on = serializers.DateTimeField(required=False, allow_null=True, default=None)
    event_type = serializers.ChoiceField(
        choices=["Public", "Private"],
        required=False,
        default="Public",
    )
    description = serializers.CharField(required=False, allow_blank=True, default="")
    sync_with_google_calendar = serializers.BooleanField(required=False, default=True)


class EventUpdateSerializer(serializers.Serializer):
    """Validate Frappe Calendar Event update payloads."""

    subject = serializers.CharField(max_length=200, required=False)
    starts_on = serializers.DateTimeField(required=False)
    ends_on = serializers.DateTimeField(required=False, allow_null=True)
    event_type = serializers.ChoiceField(choices=["Public", "Private"], required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    sync_with_google_calendar = serializers.BooleanField(required=False)


class FrappeIssuesView(APIView):
    """Return active Frappe issues for authenticated users."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        issue_status = request.query_params.get("status", "Open")
        issues = get_frappe_issues(status=issue_status)
        return Response({"issues": issues})


class FrappeCreateIssueView(APIView):
    """Create a new Frappe Issue for authenticated users."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = IssueCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        issue, error_detail = create_frappe_issue(
            subject=serializer.validated_data["subject"],
            description=serializer.validated_data["description"],
            priority=serializer.validated_data["priority"],
            raised_by=getattr(request.user, "email", None),
        )
        if issue:
            return Response({"issue": issue}, status=status.HTTP_201_CREATED)
        return Response(
            {"error": error_detail or "Failed to create issue in Frappe"},
            status=status.HTTP_502_BAD_GATEWAY,
        )


class FrappeTodosView(APIView):
    """Return Frappe ToDo tasks for authenticated users."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        todo_status = request.query_params.get("status", "Open")
        todos = get_frappe_todos(status=todo_status)
        return Response({"todos": todos})


class FrappeCreateTodoView(APIView):
    """Create a new Frappe ToDo task for authenticated users."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = TodoCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        due_date = serializer.validated_data.get("date")
        todo, error_detail = create_frappe_todo(
            description=serializer.validated_data["description"],
            priority=serializer.validated_data["priority"],
            due_date=due_date.isoformat() if due_date else None,
        )
        if todo:
            return Response({"todo": todo}, status=status.HTTP_201_CREATED)
        return Response(
            {"error": error_detail or "Failed to create ToDo in Frappe"},
            status=status.HTTP_502_BAD_GATEWAY,
        )


class FrappeEmailView(APIView):
    """Trigger an outgoing email through Frappe (Admin / Superadmin only)."""

    permission_classes = [IsAdminRole]

    def post(self, request):
        serializer = EmailValidationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        success, error_detail = send_frappe_email(
            to_email=serializer.validated_data["to"],
            subject=serializer.validated_data["subject"],
            message=serializer.validated_data["message"],
        )
        if success:
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_EMAIL_SENT,
                target_type="email",
                target_label=serializer.validated_data["to"],
                details={"subject": serializer.validated_data["subject"]},
                request=request,
            )
            return Response({"status": "ok", "message": "Email queued successfully"})
        return Response(
            {"error": error_detail or "Failed to send email via Frappe"},
            status=status.HTTP_502_BAD_GATEWAY,
        )


class FrappeFileUploadView(APIView):
    """Upload a file to Frappe's File DocType (Admin / Superadmin only)."""

    permission_classes = [IsAdminRole]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded_file = request.FILES.get("file")
        if not uploaded_file:
            return Response(
                {"error": "No file provided"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if uploaded_file.size > MAX_FRAPPE_FILE_SIZE:
            return Response(
                {"error": f"File size exceeds {MAX_FRAPPE_FILE_SIZE} bytes"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = upload_frappe_file(uploaded_file)
        if result:
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_FILE_UPLOADED,
                target_type="file",
                target_label=result.get("file_name") or uploaded_file.name,
                details={"file_url": result.get("file_url")},
                request=request,
            )
            return Response(
                {
                    "file_url": result.get("file_url"),
                    "file_name": result.get("file_name"),
                }
            )
        return Response(
            {"error": "Failed to upload file to Frappe"},
            status=status.HTTP_502_BAD_GATEWAY,
        )


class FrappeUserProfileView(APIView):
    """Two-way sync between the authenticated user's profile and their Frappe User record."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user_email = getattr(request.user, "email", "")
        data, error_detail = get_frappe_user_profile(user_email)
        if data is None:
            return Response(
                {"error": error_detail or "Failed to fetch profile from Frappe"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        first_name = (data.get("first_name") or "").strip()
        middle_name = (data.get("middle_name") or "").strip()
        last_name = (data.get("last_name") or "").strip()
        name_parts = [part for part in [first_name, middle_name, last_name] if part]
        frappe_full_name = " ".join(name_parts) or (data.get("full_name") or "").strip()
        frappe_phone = (data.get("phone") or data.get("mobile_no") or "").strip()[:30]
        frappe_username = (data.get("username") or "").strip()[:140]
        frappe_gender = (data.get("gender") or "").strip()[:30]
        raw_birth_date = (data.get("birth_date") or "").strip()

        update_fields: list[str] = []
        if frappe_full_name and frappe_full_name[:255] != request.user.full_name:
            request.user.full_name = frappe_full_name[:255]
            update_fields.append("full_name")
        if frappe_phone != request.user.phone:
            request.user.phone = frappe_phone
            update_fields.append("phone")
        if frappe_username != request.user.username:
            request.user.username = frappe_username
            update_fields.append("username")
        if frappe_gender != request.user.gender:
            request.user.gender = frappe_gender
            update_fields.append("gender")

        current_bd = request.user.birth_date.isoformat() if request.user.birth_date else ""
        if raw_birth_date != current_bd:
            if raw_birth_date:
                from datetime import date as dt_date

                try:
                    request.user.birth_date = dt_date.fromisoformat(raw_birth_date)
                    update_fields.append("birth_date")
                except ValueError:
                    pass
            else:
                request.user.birth_date = None
                update_fields.append("birth_date")

        if update_fields:
            request.user.save(update_fields=[*update_fields, "updated_at"])

        return Response(
            {
                "status": "ok",
                "updated": bool(update_fields),
                "full_name": request.user.full_name,
                "username": request.user.username,
                "phone": request.user.phone,
                "gender": request.user.gender,
                "birth_date": (
                    request.user.birth_date.isoformat() if request.user.birth_date else None
                ),
            }
        )

    def patch(self, request):
        serializer = FrappeProfileSyncSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user_email = getattr(request.user, "email", "")
        birth_date_val = serializer.validated_data.get("birth_date")
        data, error_detail = update_frappe_user_profile(
            email=user_email,
            first_name=serializer.validated_data.get("first_name"),
            middle_name=serializer.validated_data.get("middle_name"),
            last_name=serializer.validated_data.get("last_name"),
            phone=serializer.validated_data.get("phone"),
            username=serializer.validated_data.get("username"),
            gender=serializer.validated_data.get("gender"),
            birth_date=birth_date_val.isoformat() if birth_date_val else "",
        )
        if data is not None:
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_PROFILE_SYNCED,
                target_type="user",
                target_id=str(request.user.id),
                target_label=user_email,
                details={"direction": "to_frappe"},
                request=request,
            )
            return Response({"status": "ok", "frappe_user": data})
        return Response(
            {"error": error_detail or "Failed to sync profile to Frappe"},
            status=status.HTTP_502_BAD_GATEWAY,
        )


def _role_tier(role_slug: str | None) -> int:
    if role_slug == "superadmin":
        return 3
    if role_slug == "admin":
        return 2
    if not role_slug or role_slug == "buyer":
        return 0
    return 1


def _extract_event_creator(event_doc: dict) -> tuple[str, str]:
    """Return (creator_display, creator_email) parsed from Event description or owner."""
    raw_desc = re.sub(r"<[^>]*>", "\n", str(event_doc.get("description") or ""))
    match = re.search(r"Created by:\s*(.+)", raw_desc)
    if match:
        creator_full = match.group(1).strip()
        email_match = re.search(r"\(([^()\s]+@[^()\s]+)\)", creator_full)
        creator_email = email_match.group(1).strip().lower() if email_match else ""
        return creator_full, creator_email
    owner = (event_doc.get("owner") or "").strip()
    return owner, owner.lower() if "@" in owner else ""


def _can_manage_event(actor, creator_email: str, users_by_email: dict[str, User]) -> bool:
    """Enforce hierarchy: Superadmin > Admin > Staff (own only) > Buyer (read-only)."""
    actor_role = getattr(actor, "role", None)
    actor_slug = actor_role.slug if actor_role else None
    actor_tier = _role_tier(actor_slug)
    if actor_tier == 0:
        return False
    if actor_tier == 3:
        return True
    if creator_email and creator_email == (getattr(actor, "email", "") or "").lower():
        return True
    if actor_tier == 2:
        creator_user = users_by_email.get(creator_email)
        creator_slug = creator_user.role.slug if (creator_user and creator_user.role) else None
        return _role_tier(creator_slug) < 2
    return False


def _is_event_upcoming(event_doc: dict) -> bool:
    """Return True if the event's end time (or start time) has not passed yet."""
    raw_dt = str(event_doc.get("ends_on") or event_doc.get("starts_on") or "").strip()
    if not raw_dt:
        return True
    try:
        event_dt = datetime.fromisoformat(raw_dt.replace(" ", "T"))
        return event_dt >= datetime.now()
    except ValueError:
        return True


class FrappeEventsView(APIView):
    """Return open Frappe Calendar Events with completion status for authenticated users."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        role = getattr(request.user, "role", None)
        is_super = bool(role and role.slug == "superadmin")
        events = get_frappe_events()

        parsed = []
        creator_emails: set[str] = set()
        for ev in events:
            creator_full, creator_email = _extract_event_creator(ev)
            parsed.append((ev, creator_full, creator_email))
            if creator_email:
                creator_emails.add(creator_email)

        users_by_email = {
            u.email.lower(): u
            for u in User.objects.select_related("role").filter(email__in=creator_emails)
        }

        for ev, creator_full, creator_email in parsed:
            if is_super:
                ev["created_by"] = creator_full
            else:
                stripped = re.sub(r"\s*\([^)]*@[^)]*\)", "", creator_full).strip()
                ev["created_by"] = stripped.split("@")[0] if ("@" in stripped and not stripped.startswith("@")) else stripped
            ev["can_manage"] = _can_manage_event(request.user, creator_email, users_by_email)
            ev["is_completed"] = not _is_event_upcoming(ev)

        return Response({"events": events})


class FrappeCreateEventView(APIView):
    """Create a new Frappe Calendar Event (non-Buyer roles only)."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        role = getattr(request.user, "role", None)
        if not role or role.slug == "buyer":
            return Response(
                {"error": "Buyers have read-only calendar access."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = EventCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        starts_on = serializer.validated_data["starts_on"].strftime("%Y-%m-%d %H:%M:%S")
        ends_on_dt = serializer.validated_data.get("ends_on")
        ends_on = ends_on_dt.strftime("%Y-%m-%d %H:%M:%S") if ends_on_dt else ""

        username = getattr(request.user, "username", "") or ""
        full_name = getattr(request.user, "full_name", "") or ""
        email = getattr(request.user, "email", "") or ""
        name_part = f"@{username}" if username else full_name
        created_by_label = f"{name_part} ({email})".strip() if name_part else email
        subject_creator = f"@{username}" if username else (full_name or email.split("@")[0])

        event_doc, error_detail = create_frappe_event(
            subject=serializer.validated_data["subject"],
            starts_on=starts_on,
            ends_on=ends_on,
            event_type=serializer.validated_data["event_type"],
            description=serializer.validated_data["description"],
            sync_with_google_calendar=serializer.validated_data["sync_with_google_calendar"],
            created_by_label=created_by_label,
            subject_creator=subject_creator,
        )
        if event_doc:
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_EVENT_CREATED,
                target_type="event",
                target_id=str(event_doc.get("name") or ""),
                target_label=event_doc.get("subject") or serializer.validated_data["subject"],
                details={
                    "starts_on": starts_on,
                    **({"ends_on": ends_on} if ends_on else {}),
                    "event_type": serializer.validated_data["event_type"],
                },
                request=request,
            )
            create_notification_for_all_active(
                category=InAppNotification.CATEGORY_CALENDAR,
                title="New Calendar Event",
                message=f"{subject_creator} scheduled \"{serializer.validated_data['subject']}\" for {starts_on}.",
                link="/calendar",
                exclude_user_id=request.user.id,
            )
            return Response({"event": event_doc}, status=status.HTTP_201_CREATED)
        return Response(
            {"error": error_detail or "Failed to create event in Frappe"},
            status=status.HTTP_502_BAD_GATEWAY,
        )


class FrappeEventDetailView(APIView):
    """Update or delete a Frappe Calendar Event with role hierarchy enforcement."""

    permission_classes = [IsAuthenticated]

    def _authorize_event(self, request, event_name: str) -> Response | None:
        role = getattr(request.user, "role", None)
        if not role or role.slug == "buyer":
            return Response(
                {"error": "Buyers have read-only calendar access."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if role.slug == "superadmin":
            return None

        event_doc, error_detail = get_frappe_event(event_name)
        if event_doc is None:
            return Response(
                {"error": error_detail or "Event not found in Frappe."},
                status=status.HTTP_404_NOT_FOUND,
            )
        _, creator_email = _extract_event_creator(event_doc)
        users_by_email = {}
        if creator_email:
            creator_user = User.objects.select_related("role").filter(email__iexact=creator_email).first()
            if creator_user:
                users_by_email[creator_email] = creator_user
        if not _can_manage_event(request.user, creator_email, users_by_email):
            return Response(
                {"error": "You do not have permission to modify this event."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return None

    def patch(self, request, event_name: str):
        denied = self._authorize_event(request, event_name)
        if denied is not None:
            return denied

        serializer = EventUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        starts_on = data["starts_on"].strftime("%Y-%m-%d %H:%M:%S") if "starts_on" in data else None
        ends_on = None
        if "ends_on" in data:
            ends_on = data["ends_on"].strftime("%Y-%m-%d %H:%M:%S") if data["ends_on"] else ""

        event_doc, error_detail = update_frappe_event(
            event_name=event_name,
            subject=data.get("subject"),
            starts_on=starts_on,
            ends_on=ends_on,
            event_type=data.get("event_type"),
            description=data.get("description"),
            sync_with_google_calendar=data.get("sync_with_google_calendar"),
        )
        if event_doc:
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_EVENT_UPDATED,
                target_type="event",
                target_id=event_name,
                target_label=event_doc.get("subject") or event_name,
                details={
                    "updated_fields": list(data.keys()),
                    **({"starts_on": starts_on} if starts_on else {}),
                    **({"ends_on": ends_on} if ends_on else {}),
                },
                request=request,
            )
            actor_name = getattr(request.user, "username", "") or request.user.full_name or request.user.email
            event_title = event_doc.get("subject") or data.get("subject") or event_name
            create_notification_for_all_active(
                category=InAppNotification.CATEGORY_CALENDAR,
                title="Calendar Event Updated",
                message=f"{actor_name} updated \"{event_title}\".",
                link="/calendar",
                exclude_user_id=request.user.id,
            )
            return Response({"event": event_doc})
        return Response(
            {"error": error_detail or "Failed to update event in Frappe"},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    def delete(self, request, event_name: str):
        denied = self._authorize_event(request, event_name)
        if denied is not None:
            return denied

        deleted, error_detail = delete_frappe_event(event_name)
        if deleted:
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_EVENT_DELETED,
                target_type="event",
                target_id=event_name,
                target_label=event_name,
                request=request,
            )
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(
            {"error": error_detail or "Failed to delete event in Frappe"},
            status=status.HTTP_502_BAD_GATEWAY,
        )


class FrappeGoogleCalendarSyncView(APIView):
    """Trigger Frappe <-> Google Calendar sync (Admin / Superadmin only)."""

    permission_classes = [IsAdminRole]

    def post(self, request):
        calendar_name = str(request.data.get("calendar_name") or "").strip()
        messages, error_detail = sync_google_calendar(calendar_name=calendar_name)
        if messages is None:
            return Response(
                {"error": error_detail or "Failed to sync Google Calendar."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_EVENT_UPDATED,
            target_type="calendar",
            target_label=calendar_name or "Google Calendar",
            details={"google_calendar_sync": messages},
            request=request,
        )
        return Response({"status": "ok", "messages": messages})
