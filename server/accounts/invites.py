"""Staff registration by invite link."""
import hashlib
import os
import secrets
from datetime import timedelta

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from rbac.audit import log_audit_event
from rbac.models import AuditLog, Role
from rbac.permissions import HasPermission

from .frappe_client import create_frappe_user, send_frappe_email
from .models import StaffInvite, User

INVITE_HOURS = 48


def can_give(inviter, role) -> bool:
    """Superadmin can give any staff role. Others only roles within their own permissions."""
    if not inviter.is_active or not inviter.role or role.slug == "buyer":
        return False
    if inviter.role.slug == "superadmin":
        return True
    if role.slug in {"admin", "superadmin"}:
        return False
    mine = set(inviter.get_permission_codes())
    return "users.invite" in mine and set(role.permissions.values_list("code", flat=True)) <= mine


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _find(token):
    invite = (
        StaffInvite.objects.select_related("role", "invited_by__role")
        .filter(token_hash=_hash(str(token or "")), used_at__isnull=True, expires_at__gt=timezone.now())
        .first()
    )
    return invite if invite and can_give(invite.invited_by, invite.role) else None


BAD_LINK = {"detail": "This invite link is invalid, used or expired. Ask for a new one."}


class InviteView(APIView):
    permission_classes = [HasPermission("users.invite")]

    def get(self, request):
        roles = [r for r in Role.objects.order_by("id") if can_give(request.user, r)]
        return Response({"roles": [{"id": r.id, "name": r.name} for r in roles]})

    def post(self, request):
        email = serializers.EmailField().run_validation(request.data.get("email")).strip().lower()
        role_id = serializers.IntegerField().run_validation(request.data.get("role_id"))
        role = Role.objects.filter(pk=role_id).first()
        if not role or not can_give(request.user, role):
            return Response({"detail": "You cannot invite someone with this role."}, status=403)
        if User.objects.filter(email__iexact=email).exists():
            return Response({"detail": "An account with this email already exists."}, status=400)

        token = secrets.token_urlsafe(32)
        StaffInvite.objects.filter(email=email, used_at__isnull=True).delete()
        StaffInvite.objects.create(
            email=email,
            role=role,
            invited_by=request.user,
            token_hash=_hash(token),
            expires_at=timezone.now() + timedelta(hours=INVITE_HOURS),
        )
        base = os.getenv("ADMIN_APP_URL", "http://localhost:5173").rstrip("/")
        link = f"{base}/auth/invite?token={token}"
        sent, _ = send_frappe_email(
            email,
            "Your Vidhyum staff invite",
            f"<p>You are invited as {role.name}.</p><p><a href='{link}'>Create your account</a></p>"
            f"<p>The link works once and expires in {INVITE_HOURS} hours.</p>",
        )
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="invite",
            target_id=email,
            target_label=email,
            details={"source": "staff_invite", "role": role.slug},
            request=request,
        )
        return Response({"link": link, "email_sent": sent}, status=201)


class InviteAcceptView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        invite = _find(request.query_params.get("token"))
        if not invite:
            return Response(BAD_LINK, status=400)
        return Response({"email": invite.email, "role": invite.role.name})

    @transaction.atomic
    def post(self, request):
        invite = _find(request.data.get("token"))
        if not invite or User.objects.filter(email__iexact=invite.email).exists():
            return Response(BAD_LINK, status=400)
        full_name = str(request.data.get("full_name") or "").strip()
        password = str(request.data.get("password") or "")
        if not full_name:
            return Response({"detail": "Full name is required."}, status=400)
        try:
            validate_password(password)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=400)
        # Claim the link first, so two requests cannot both use it.
        if not StaffInvite.objects.filter(pk=invite.pk, used_at__isnull=True).update(used_at=timezone.now()):
            return Response(BAD_LINK, status=400)
        user = User.objects.create_user(email=invite.email, password=password, full_name=full_name, role=invite.role)
        create_frappe_user(email=user.email, full_name=user.full_name, username=user.username, phone="", enabled=True)
        log_audit_event(
            actor=user,
            action=AuditLog.ACTION_REGISTER,
            target_type="user",
            target_id=user.id,
            target_label=user.email,
            details={"role": invite.role.slug, "via": "invite"},
            request=request,
        )
        return Response({"detail": "Account created. You can sign in now."}, status=201)