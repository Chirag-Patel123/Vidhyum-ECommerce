from __future__ import annotations

from datetime import timedelta
import secrets

from django.contrib.auth.password_validation import validate_password
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from rbac.audit import log_audit_event
from rbac.models import AuditLog, Role

from .frappe_client import create_frappe_user, notify_superadmins_role_change
from .models import EmailOTP, InAppNotification, User
from .notifications import create_notification_for_roles
from .otp_service import generate_and_send_otp, get_valid_otp
from .serializers import UserDetailSerializer
from .throttles import OTPSendRateThrottle


class SendOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    purpose = serializers.ChoiceField(
        choices=[
            EmailOTP.PURPOSE_REGISTER,
            EmailOTP.PURPOSE_FORGOT_PASSWORD,
            EmailOTP.PURPOSE_STAFF_ASSIGN,
        ]
    )


class VerifyOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    purpose = serializers.ChoiceField(
        choices=[
            EmailOTP.PURPOSE_REGISTER,
            EmailOTP.PURPOSE_FORGOT_PASSWORD,
            EmailOTP.PURPOSE_STAFF_ASSIGN,
        ]
    )
    code = serializers.CharField(min_length=6, max_length=6)


class RegisterWithOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(min_length=6, max_length=6)
    full_name = serializers.CharField(max_length=255)
    username = serializers.CharField(max_length=140)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True)

    def validate(self, attrs: dict) -> dict:
        if attrs["password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        validate_password(attrs["password"])
        return attrs


class ForgotPasswordResetSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(min_length=6, max_length=6)
    new_password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True)

    def validate(self, attrs: dict) -> dict:
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError(
                {"confirm_password": "Confirm password does not match new password."}
            )
        validate_password(attrs["new_password"])
        return attrs


class AssignStaffWithOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(min_length=6, max_length=6)
    role_id = serializers.IntegerField()
    full_name = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")


class SendOTPView(APIView):
    """Send a 6-digit OTP to an email for registration, password reset, or staff assignment."""

    permission_classes = [AllowAny]
    throttle_classes = [OTPSendRateThrottle]

    RESEND_COOLDOWN_SECONDS = 30

    def post(self, request):
        serializer = SendOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data["email"].strip().lower()
        purpose = serializer.validated_data["purpose"]

        if purpose == EmailOTP.PURPOSE_REGISTER:
            if User.objects.filter(email__iexact=email).exists():
                return Response(
                    {"error": "An account with this email already exists."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        elif purpose == EmailOTP.PURPOSE_FORGOT_PASSWORD:
            if not User.objects.filter(email__iexact=email, is_active=True).exists():
                return Response(
                    {"error": "No active account found with this email."},
                    status=status.HTTP_404_NOT_FOUND,
                )
        elif purpose == EmailOTP.PURPOSE_STAFF_ASSIGN:
            user = getattr(request, "user", None)
            role = getattr(user, "role", None)
            if not user or not user.is_authenticated or not role or role.slug not in {"superadmin", "admin"}:
                return Response(
                    {"error": "Only Superadmin or Admin can send role verification OTPs."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        recent_otp = EmailOTP.objects.filter(
            email=email,
            purpose=purpose,
            created_at__gt=timezone.now() - timedelta(seconds=self.RESEND_COOLDOWN_SECONDS),
        ).first()
        if recent_otp:
            elapsed = (timezone.now() - recent_otp.created_at).total_seconds()
            retry_after = max(1, int(self.RESEND_COOLDOWN_SECONDS - elapsed))
            return Response(
                {
                    "error": f"Please wait {retry_after} seconds before requesting another OTP.",
                    "retry_after": retry_after,
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        _, sent, error_detail = generate_and_send_otp(email, purpose)
        if not sent:
            return Response(
                {"error": error_detail or "Failed to send OTP email via Frappe."},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response({"status": "ok", "message": f"OTP sent to {email}."})


class VerifyOTPView(APIView):
    """Verify a 6-digit OTP code without consuming it yet."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = VerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        otp_obj = get_valid_otp(
            email=serializer.validated_data["email"],
            purpose=serializer.validated_data["purpose"],
            code=serializer.validated_data["code"],
        )
        if not otp_obj:
            return Response(
                {"error": "Invalid or expired OTP code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        otp_obj.is_verified = True
        otp_obj.save(update_fields=["is_verified"])
        return Response({"verified": True, "message": "OTP verified successfully."})


class RegisterWithOTPView(APIView):
    """Register a new Buyer account after verifying the email OTP."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterWithOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data["email"].strip().lower()
        otp_code = serializer.validated_data["otp"]

        if User.objects.filter(email__iexact=email).exists():
            return Response(
                {"error": "An account with this email already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        otp_obj = get_valid_otp(
            email=email,
            purpose=EmailOTP.PURPOSE_REGISTER,
            code=otp_code,
            require_verified=True,
        )
        if not otp_obj:
            return Response(
                {"error": "Please verify a valid OTP before completing registration."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        staff_role = Role.objects.filter(slug="staff").first() or Role.objects.filter(slug="buyer").first()
        user = User.objects.create_user(
            email=email,
            password=serializer.validated_data["password"],
            full_name=serializer.validated_data["full_name"].strip(),
            username=serializer.validated_data["username"].strip(),
            phone=serializer.validated_data["phone"].strip(),
            role=staff_role,
        )

        otp_obj.is_used = True
        otp_obj.save(update_fields=["is_used"])

        create_frappe_user(
            email=user.email,
            full_name=user.full_name,
            username=user.username,
            phone=user.phone,
            enabled=user.is_active,
        )

        log_audit_event(
            actor=user,
            action=AuditLog.ACTION_REGISTER,
            target_type="user",
            target_id=str(user.id),
            details={"email": user.email, "role": "staff", "via": "otp"},
            request=request,
        )
        create_notification_for_roles(
            ["superadmin", "admin"],
            category=InAppNotification.CATEGORY_REGISTRATION,
            title="New Staff Registered",
            message=f"{user.full_name or user.email} ({user.email}) registered via OTP as Staff.",
            link="/users",
        )

        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": UserDetailSerializer(user).data,
            },
            status=status.HTTP_201_CREATED,
        )


class ForgotPasswordResetView(APIView):
    """Reset a user's password after confirming the forgot-password OTP."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ForgotPasswordResetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data["email"].strip().lower()
        otp_obj = get_valid_otp(
            email=email,
            purpose=EmailOTP.PURPOSE_FORGOT_PASSWORD,
            code=serializer.validated_data["otp"],
        )
        if not otp_obj:
            return Response(
                {"error": "Invalid or expired OTP code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if not user:
            return Response(
                {"error": "No active account found with this email."},
                status=status.HTTP_404_NOT_FOUND,
            )

        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password", "updated_at"])

        otp_obj.is_verified = True
        otp_obj.is_used = True
        otp_obj.save(update_fields=["is_verified", "is_used"])

        log_audit_event(
            actor=user,
            action=AuditLog.ACTION_PASSWORD_CHANGED,
            target_type="user",
            target_id=str(user.id),
            details={"email": user.email, "via": "forgot_password_otp"},
            request=request,
        )
        return Response({"status": "ok", "message": "Password reset successfully."})


class AssignStaffWithOTPView(APIView):
    """Superadmin-only endpoint to assign a staff role after email OTP verification."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        actor_role = getattr(request.user, "role", None)
        if not actor_role or actor_role.slug not in {"superadmin", "admin"}:
            return Response(
                {"error": "Only Superadmin or Admin can assign roles."},
                status=status.HTTP_403_FORBIDDEN,
            )
        actor_is_super = actor_role.slug == "superadmin"

        serializer = AssignStaffWithOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data["email"].strip().lower()
        otp_code = serializer.validated_data["otp"]
        role_id = serializer.validated_data["role_id"]

        target_role = Role.objects.filter(id=role_id).first()
        if not target_role:
            return Response(
                {"error": "Please select a valid role."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if target_role.slug == "superadmin" and not actor_is_super:
            return Response(
                {"error": "Only Superadmin can assign the Superadmin role."},
                status=status.HTTP_403_FORBIDDEN,
            )

        otp_obj = get_valid_otp(
            email=email,
            purpose=EmailOTP.PURPOSE_STAFF_ASSIGN,
            code=otp_code,
        )
        if not otp_obj:
            return Response(
                {"error": "Invalid or expired staff verification OTP."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing_user = User.objects.filter(email__iexact=email).first()
        if existing_user:
            target_slug = existing_user.role.slug if existing_user.role else None
            if not actor_is_super and target_slug in {"superadmin", "admin"}:
                return Response(
                    {"error": "Only Superadmin can change the role of a Superadmin or Admin."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            old_role = existing_user.role.name if existing_user.role else "None"
            existing_user.role = target_role
            update_fields = ["role", "updated_at"]
            if serializer.validated_data["full_name"].strip():
                existing_user.full_name = serializer.validated_data["full_name"].strip()
                update_fields.append("full_name")
            if serializer.validated_data["phone"].strip():
                existing_user.phone = serializer.validated_data["phone"].strip()
                update_fields.append("phone")
            existing_user.save(update_fields=update_fields)
            target_user = existing_user
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_USER_ROLE_CHANGED,
                target_type="user",
                target_id=str(target_user.id),
                details={"from_role": old_role, "to_role": target_role.name, "via": "otp"},
                request=request,
            )
            notify_superadmins_role_change(
                actor=request.user,
                target_user=target_user,
                previous_role=old_role,
                new_role=target_role.name,
            )
        else:
            full_name = serializer.validated_data["full_name"].strip() or email.split("@")[0]
            temp_password = secrets.token_urlsafe(16)
            target_user = User.objects.create_user(
                email=email,
                password=temp_password,
                full_name=full_name,
                phone=serializer.validated_data["phone"].strip(),
                role=target_role,
            )
            create_frappe_user(
                email=target_user.email,
                full_name=target_user.full_name,
                phone=target_user.phone,
                enabled=target_user.is_active,
            )
            log_audit_event(
                actor=request.user,
                action=AuditLog.ACTION_USER_CREATED,
                target_type="user",
                target_id=str(target_user.id),
                details={"email": target_user.email, "role": target_role.name, "via": "otp"},
                request=request,
            )
            notify_superadmins_role_change(
                actor=request.user,
                target_user=target_user,
                previous_role=None,
                new_role=target_role.name,
            )

        otp_obj.is_verified = True
        otp_obj.is_used = True
        otp_obj.save(update_fields=["is_verified", "is_used"])

        return Response(
            {
                "status": "ok",
                "message": f"{target_user.email} assigned to {target_role.name}.",
                "user": UserDetailSerializer(target_user).data,
            }
        )
