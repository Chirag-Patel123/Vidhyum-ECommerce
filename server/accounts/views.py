from __future__ import annotations

from django.db import connections
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from rbac.audit import log_audit_event
from rbac.models import AuditLog, Role
from rbac.permissions import HasPermission
from rbac.serializers import AuditLogSerializer

from .filters import UserFilter
def create_frappe_user(*args, **kwargs):
    return None, None


def delete_or_disable_frappe_user(*args, **kwargs):
    return "skipped", None


def notify_superadmins_role_change(*args, **kwargs):
    return None


def set_frappe_user_enabled(*args, **kwargs):
    return True, None
from .models import InAppNotification, User
from .notifications import create_notification_for_roles
from .throttles import LoginRateThrottle
from .serializers import (
    AdminUserCreateSerializer,
    AdminUserUpdateSerializer,
    ChangePasswordSerializer,
    LoginSerializer,
    LogoutSerializer,
    MeUpdateSerializer,
    RegisterSerializer,
    UserDetailSerializer,
    UserRoleUpdateSerializer,
    UserStatusUpdateSerializer,
    is_last_active_admin,
)


def _issue_tokens_for_user(user: User) -> dict[str, str]:
    refresh = RefreshToken.for_user(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
    }


class HealthCheckView(APIView):
    """Health check verifying API availability and database connectivity."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        try:
            with connections["default"].cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
            return Response({"status": "ok", "database": "connected"}, status=status.HTTP_200_OK)
        except Exception:
            return Response(
                {"status": "error", "database": "disconnected"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )


class RegisterView(APIView):
    """Public registration endpoint that always assigns the standard User role."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        user = User.objects.select_related("role").prefetch_related("role__permissions").get(pk=user.pk)
        create_frappe_user(
            email=user.email,
            full_name=user.full_name,
            username=user.username,
            phone=user.phone,
            enabled=user.is_active,
        )
        tokens = _issue_tokens_for_user(user)
        log_audit_event(
            actor=user,
            action=AuditLog.ACTION_REGISTER,
            target_type="user",
            target_id=user.id,
            target_label=user.email,
            details={"role": user.role.slug if user.role else None},
            request=request,
        )
        create_notification_for_roles(
            ["superadmin", "admin"],
            category=InAppNotification.CATEGORY_REGISTRATION,
            title="New Buyer Registered",
            message=f"{user.full_name or user.email} ({user.email}) registered as Buyer.",
            link="/users",
        )
        return Response(
            {
                "user": UserDetailSerializer(user).data,
                "tokens": tokens,
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    """Authenticate user with email & password and issue JWT tokens."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]

    def get_authenticate_header(self, request) -> str:
        return "Bearer"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        tokens = _issue_tokens_for_user(user)
        log_audit_event(
            actor=user,
            action=AuditLog.ACTION_LOGIN,
            target_type="user",
            target_id=user.id,
            target_label=user.email,
            details={"role": user.role.slug if user.role else None},
            request=request,
        )
        return Response(
            {
                "user": UserDetailSerializer(user).data,
                "tokens": tokens,
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    """Blacklist submitted refresh token on logout."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        refresh_token = serializer.validated_data["refresh"]
        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
        except TokenError:
            return Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"detail": "Successfully logged out."}, status=status.HTTP_200_OK)


class MeView(APIView):
    """Retrieve or update the currently authenticated user's profile."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = (
            User.objects.select_related("role")
            .prefetch_related("role__permissions")
            .get(pk=request.user.pk)
        )
        return Response(UserDetailSerializer(user).data, status=status.HTTP_200_OK)

    def patch(self, request):
        serializer = MeUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        user = (
            User.objects.select_related("role")
            .prefetch_related("role__permissions")
            .get(pk=request.user.pk)
        )
        return Response(UserDetailSerializer(user).data, status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    """Change password for the currently authenticated user."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password", "updated_at"])
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_PASSWORD_CHANGED,
            target_type="user",
            target_id=request.user.id,
            target_label=request.user.email,
            details={},
            request=request,
        )
        return Response({"detail": "Password changed successfully."}, status=status.HTTP_200_OK)


class DashboardStatsView(APIView):
    """Return role-appropriate dashboard metrics and activity summary."""

    permission_classes = [HasPermission("dashboard.view")]

    def get(self, request):
        user = request.user
        has_roles_view = user.has_rbac_permission("roles.view")
        has_audit_view = user.has_rbac_permission("audit.view")

        if has_roles_view:
            total_users = User.objects.count()
            active_users = User.objects.filter(is_active=True).count()
            inactive_users = total_users - active_users
            total_roles = Role.objects.count()
            users_by_role = list(
                Role.objects.annotate(count=Count("users", distinct=True))
                .order_by("id")
                .values("id", "name", "slug", "count")
            )
        else:
            total_users = 0
            active_users = 0
            inactive_users = 0
            total_roles = 0
            users_by_role = []

        if has_audit_view:
            recent_logs = AuditLog.objects.select_related("actor").order_by("-created_at", "-id")[:10]
            recent_activity = AuditLogSerializer(recent_logs, many=True).data
        else:
            recent_activity = []

        personal_summary = {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "department": user.department,
            "role": (
                {"id": user.role.id, "name": user.role.name, "slug": user.role.slug}
                if user.role
                else None
            ),
            "is_active": user.is_active,
            "last_login": user.last_login,
            "created_at": user.created_at,
            "permissions": user.get_permission_codes(),
        }

        return Response(
            {
                "total_users": total_users,
                "active_users": active_users,
                "inactive_users": inactive_users,
                "total_roles": total_roles,
                "users_by_role": users_by_role,
                "recent_activity": recent_activity,
                "personal_summary": personal_summary,
            },
            status=status.HTTP_200_OK,
        )


class UserViewSet(viewsets.ModelViewSet):
    """CRUD and status/role endpoints for user management."""

    filterset_class = UserFilter
    search_fields = ["full_name", "email", "department", "phone"]
    ordering_fields = [
        "created_at",
        "updated_at",
        "full_name",
        "email",
        "department",
        "role__name",
        "last_login",
        "id",
    ]
    ordering = ["-created_at", "-id"]

    def get_queryset(self):
        return (
            User.objects.select_related("role")
            .prefetch_related("role__permissions")
            .all()
        )

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [HasPermission("users.view")]
        if self.action == "create":
            return [HasPermission("users.create")]
        if self.action == "destroy":
            return [HasPermission("users.delete")]
        return [HasPermission("users.edit")]

    def get_serializer_class(self):
        if self.action == "create":
            return AdminUserCreateSerializer
        if self.action in {"update", "partial_update"}:
            return AdminUserUpdateSerializer
        if self.action == "status":
            return UserStatusUpdateSerializer
        if self.action == "role":
            return UserRoleUpdateSerializer
        return UserDetailSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        user = self.get_queryset().get(pk=user.pk)
        _, frappe_error = create_frappe_user(
            email=user.email,
            full_name=user.full_name,
            username=user.username,
            phone=user.phone,
            enabled=user.is_active,
        )
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_CREATED,
            target_type="user",
            target_id=user.id,
            target_label=user.email,
            details={
                "role": user.role.slug if user.role else None,
                "is_active": user.is_active,
                "frappe_sync": "failed" if frappe_error else "created",
                **({"frappe_error": frappe_error} if frappe_error else {}),
            },
            request=request,
        )
        if user.role:
            notify_superadmins_role_change(
                actor=request.user,
                target_user=user,
                previous_role=None,
                new_role=user.role.name,
            )
        return Response(UserDetailSerializer(user).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        old_is_active = instance.is_active
        old_role_slug = instance.role.slug if instance.role else None
        old_role_name = instance.role.name if instance.role else None

        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        user = self.get_queryset().get(pk=user.pk)

        new_role_slug = user.role.slug if user.role else None
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="user",
            target_id=user.id,
            target_label=user.email,
            details={"updated_fields": list(request.data.keys())},
            request=request,
        )
        if old_is_active != user.is_active:
            set_frappe_user_enabled(user.email, user.is_active)
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_USER_STATUS_CHANGED,
                target_type="user",
                target_id=user.id,
                target_label=user.email,
                details={"previous_is_active": old_is_active, "new_is_active": user.is_active},
                request=request,
            )
        if old_role_slug != new_role_slug:
            notify_superadmins_role_change(
                actor=request.user,
                target_user=user,
                previous_role=old_role_name,
                new_role=user.role.name if user.role else None,
            )
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_USER_ROLE_CHANGED,
                target_type="user",
                target_id=user.id,
                target_label=user.email,
                details={"previous_role": old_role_slug, "new_role": new_role_slug},
                request=request,
            )

        return Response(UserDetailSerializer(user).data, status=status.HTTP_200_OK)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        actor_is_super = bool(request.user.role and request.user.role.slug == "superadmin")
        if instance.role and instance.role.slug == "superadmin" and not actor_is_super:
            return Response(
                {"detail": "Only a Superadmin can delete a Superadmin account."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if instance.role and instance.role.slug == "admin" and not actor_is_super and instance.id != request.user.id:
            return Response(
                {"detail": "Only a Superadmin can delete another Admin account."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if is_last_active_admin(instance):
            return Response(
                {"detail": "Cannot delete the last active privileged administrator."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        target_id = instance.id
        target_email = instance.email
        target_role = instance.role.slug if instance.role else None
        instance.delete()
        frappe_outcome, frappe_error = delete_or_disable_frappe_user(target_email)
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_DELETED,
            target_type="user",
            target_id=target_id,
            target_label=target_email,
            details={
                "role": target_role,
                "frappe_sync": frappe_outcome,
                **({"frappe_error": frappe_error} if frappe_error else {}),
            },
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["patch"], url_path="status")
    def status(self, request, pk=None):
        target_user = self.get_object()
        old_is_active = target_user.is_active
        serializer = UserStatusUpdateSerializer(
            data=request.data,
            context={"target_user": target_user, "request": request},
        )
        serializer.is_valid(raise_exception=True)
        new_is_active = serializer.validated_data["is_active"]
        target_user.is_active = new_is_active
        target_user.save(update_fields=["is_active", "updated_at"])
        if old_is_active != new_is_active:
            set_frappe_user_enabled(target_user.email, new_is_active)
        target_user = self.get_queryset().get(pk=target_user.pk)

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_STATUS_CHANGED,
            target_type="user",
            target_id=target_user.id,
            target_label=target_user.email,
            details={"previous_is_active": old_is_active, "new_is_active": new_is_active},
            request=request,
        )
        return Response(UserDetailSerializer(target_user).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["patch"], url_path="role")
    def role(self, request, pk=None):
        target_user = self.get_object()
        old_role_slug = target_user.role.slug if target_user.role else None
        old_role_name = target_user.role.name if target_user.role else None
        serializer = UserRoleUpdateSerializer(
            data=request.data,
            context={"target_user": target_user, "request": request},
        )
        serializer.is_valid(raise_exception=True)
        new_role = serializer.validated_data["role_id"]
        target_user.role = new_role
        target_user.save(update_fields=["role", "updated_at"])
        target_user = self.get_queryset().get(pk=target_user.pk)
        if old_role_slug != new_role.slug:
            notify_superadmins_role_change(
                actor=request.user,
                target_user=target_user,
                previous_role=old_role_name,
                new_role=new_role.name,
            )

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_ROLE_CHANGED,
            target_type="user",
            target_id=target_user.id,
            target_label=target_user.email,
            details={"previous_role": old_role_slug, "new_role": new_role.slug},
            request=request,
        )
        return Response(UserDetailSerializer(target_user).data, status=status.HTTP_200_OK)


class NotificationListView(APIView):
    """Return recent in-app notifications and unread count for the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = InAppNotification.objects.filter(recipient=request.user).order_by("-created_at", "-id")
        unread_count = qs.filter(is_read=False).count()
        items = qs[:20]
        results = [
            {
                "id": item.id,
                "category": item.category,
                "title": item.title,
                "message": item.message,
                "link": item.link,
                "is_read": item.is_read,
                "created_at": item.created_at,
            }
            for item in items
        ]
        return Response(
            {"unread_count": unread_count, "results": results},
            status=status.HTTP_200_OK,
        )


class NotificationMarkReadView(APIView):
    """Mark a single notification belonging to the current user as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        updated = InAppNotification.objects.filter(pk=pk, recipient=request.user, is_read=False).update(
            is_read=True
        )
        unread_count = InAppNotification.objects.filter(recipient=request.user, is_read=False).count()
        return Response(
            {"marked": bool(updated), "unread_count": unread_count},
            status=status.HTTP_200_OK,
        )


class NotificationMarkAllReadView(APIView):
    """Mark all unread notifications for the current user as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        updated_count = InAppNotification.objects.filter(recipient=request.user, is_read=False).update(
            is_read=True
        )
        return Response(
            {"marked_count": updated_count, "unread_count": 0},
            status=status.HTTP_200_OK,
        )


def _build_session_summary(target_user) -> dict:
    """Return active refresh-token count and recent login history for a user."""
    now = timezone.now()
    active_sessions = (
        OutstandingToken.objects.filter(user=target_user, expires_at__gt=now)
        .exclude(blacklistedtoken__isnull=False)
        .count()
    )
    login_logs = (
        AuditLog.objects.filter(actor=target_user, action=AuditLog.ACTION_LOGIN)
        .order_by("-created_at", "-id")[:15]
    )
    logins = [
        {
            "id": entry.id,
            "ip_address": entry.ip_address or "—",
            "user_agent": (
                entry.details.get("user_agent")
                if isinstance(entry.details, dict) and entry.details.get("user_agent")
                else "Web Browser"
            ),
            "created_at": entry.created_at,
        }
        for entry in login_logs
    ]
    return {
        "user_id": target_user.id,
        "email": target_user.email,
        "active_sessions": active_sessions,
        "last_login": target_user.last_login,
        "logins": logins,
    }


class MySessionsView(APIView):
    """Return the authenticated user's active session count and login history."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(_build_session_summary(request.user), status=status.HTTP_200_OK)


class UserSessionsView(APIView):
    """Return a target user's active session count and login history (Superadmin/Admin)."""

    permission_classes = [HasPermission("users.view")]

    def get(self, request, pk: int):
        target_user = User.objects.filter(pk=pk).first()
        if not target_user:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(_build_session_summary(target_user), status=status.HTTP_200_OK)


class UserRevokeSessionsView(APIView):
    """Force-logout a user by blacklisting all active JWT refresh tokens (Superadmin only)."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        actor_role = getattr(request.user, "role", None)
        if not actor_role or actor_role.slug != "superadmin":
            return Response(
                {"detail": "Only Superadmin can revoke user sessions."},
                status=status.HTTP_403_FORBIDDEN,
            )

        target_user = User.objects.filter(pk=pk).first()
        if not target_user:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        tokens = OutstandingToken.objects.filter(user=target_user).exclude(
            blacklistedtoken__isnull=False
        )
        revoked_count = 0
        for tok in tokens:
            BlacklistedToken.objects.get_or_create(token=tok)
            revoked_count += 1

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="user",
            target_id=str(target_user.id),
            target_label=target_user.email,
            details={"source": "force_logout", "revoked_sessions": revoked_count},
            request=request,
        )
        return Response(
            {
                "user_id": target_user.id,
                "email": target_user.email,
                "revoked_count": revoked_count,
                "active_sessions": 0,
            },
            status=status.HTTP_200_OK,
        )