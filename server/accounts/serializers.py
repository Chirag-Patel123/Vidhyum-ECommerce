from __future__ import annotations

from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed

from rbac.models import Role
from rbac.serializers import RoleSummarySerializer

from .models import User


def is_last_active_admin(user: User) -> bool:
    """Return True if user is the last active Superadmin, or last active Admin when no Superadmin exists."""
    if not user.is_active or not user.role:
        return False
    if user.role.slug == "superadmin":
        return not User.objects.filter(role__slug="superadmin", is_active=True).exclude(pk=user.pk).exists()
    if user.role.slug == "admin":
        has_other_super_or_admin = (
            User.objects.filter(role__slug__in=["superadmin", "admin"], is_active=True)
            .exclude(pk=user.pk)
            .exists()
        )
        return not has_other_super_or_admin
    return False


def _actor_is_superadmin(context: dict) -> bool:
    request = context.get("request")
    actor = getattr(request, "user", None)
    return bool(actor and actor.is_authenticated and actor.role and actor.role.slug == "superadmin")


class UserDetailSerializer(serializers.ModelSerializer):
    """Full read serializer for User including nested role and flat permission codes."""

    role = RoleSummarySerializer(read_only=True)
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "full_name",
            "username",
            "phone",
            "gender",
            "birth_date",
            "department",
            "avatar_url",
            "role",
            "permissions",
            "is_active",
            "last_login",
            "created_at",
            "updated_at",
        ]

    def get_permissions(self, obj: User) -> list[str]:
        return obj.get_permission_codes()


class RegisterSerializer(serializers.Serializer):
    """Public registration serializer that always enforces the standard User role."""

    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=255)
    username = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True, required=False)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    department = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    avatar_url = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return normalized

    def validate_full_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Full name cannot be blank.")
        return cleaned

    def validate(self, attrs: dict) -> dict:
        confirm = attrs.get("confirm_password")
        if confirm is not None and attrs["password"] != confirm:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        validate_password(attrs["password"])
        return attrs

    def create(self, validated_data: dict) -> User:
        validated_data.pop("confirm_password", None)
        password = validated_data.pop("password")
        user_role = (
            Role.objects.filter(slug="buyer").first()
            or Role.objects.filter(slug="user").first()
        )
        if user_role is None:
            raise serializers.ValidationError(
                {"detail": "Default 'Buyer' role is not configured. Run seed_rbac first."}
            )
        return User.objects.create_user(
            password=password,
            role=user_role,
            is_active=True,
            is_staff=False,
            is_superuser=False,
            **validated_data,
        )


class LoginSerializer(serializers.Serializer):
    """Email + password login serializer."""

    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs: dict) -> dict:
        email = attrs.get("email", "").strip().lower()
        password = attrs.get("password", "")

        user = User.objects.select_related("role").prefetch_related("role__permissions").filter(
            email__iexact=email
        ).first()
        if user is None or not user.check_password(password):
            raise AuthenticationFailed("Invalid email or password.")
        if not user.is_active:
            raise AuthenticationFailed("This account is inactive. Contact an administrator.")
        if user.role and user.role.slug == "buyer":
            raise AuthenticationFailed("Buyer accounts can only sign in on the Vidhyum Storefront.")

        attrs["user"] = user
        return attrs


class LogoutSerializer(serializers.Serializer):
    """Refresh token payload for logout blacklisting."""

    refresh = serializers.CharField()


class MeUpdateSerializer(serializers.ModelSerializer):
    """Restricted self-profile update serializer (never touches role or is_active)."""

    class Meta:
        model = User
        fields = [
            "full_name",
            "username",
            "phone",
            "gender",
            "birth_date",
            "department",
            "avatar_url",
        ]

    def validate_full_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Full name cannot be blank.")
        return cleaned

    def validate_username(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Username cannot be blank.")
        return cleaned


class ChangePasswordSerializer(serializers.Serializer):
    """Password change serializer validating current, new, and confirmation passwords."""

    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)
    confirm_password = serializers.CharField(write_only=True)

    def validate(self, attrs: dict) -> dict:
        user = self.context["request"].user
        if not user.check_password(attrs["current_password"]):
            raise serializers.ValidationError({"current_password": "Current password is incorrect."})
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "New passwords do not match."})
        validate_password(attrs["new_password"], user=user)
        return attrs


class AdminUserCreateSerializer(serializers.Serializer):
    """Admin serializer to create users with an explicit RBAC role."""

    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=255)
    username = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    password = serializers.CharField(write_only=True, min_length=8)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    department = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    avatar_url = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    role_id = serializers.IntegerField(required=False)
    is_active = serializers.BooleanField(required=False, default=True)

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return normalized

    def validate_full_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Full name cannot be blank.")
        return cleaned

    def validate_password(self, value: str) -> str:
        validate_password(value)
        return value

    def validate_role_id(self, value: int) -> Role:
        role = Role.objects.filter(pk=value).first()
        if role is None:
            raise serializers.ValidationError("Specified role does not exist.")
        if role.slug == "superadmin" and not _actor_is_superadmin(self.context):
            raise serializers.ValidationError("Only a Superadmin can assign the Superadmin role.")
        return role

    def create(self, validated_data: dict) -> User:
        role = validated_data.pop("role_id", None)
        if role is None:
            role = (
                Role.objects.filter(slug="staff").first()
                or Role.objects.filter(slug="buyer").first()
                or Role.objects.filter(slug="user").first()
            )
        if role is None:
            raise serializers.ValidationError(
                {"role_id": "A valid role_id is required."}
            )
        password = validated_data.pop("password")
        return User.objects.create_user(password=password, role=role, **validated_data)


class AdminUserUpdateSerializer(serializers.ModelSerializer):
    """Admin serializer to update user profile, status, or role."""

    role_id = serializers.IntegerField(required=False)
    password = serializers.CharField(write_only=True, required=False, min_length=8)

    class Meta:
        model = User
        fields = [
            "email",
            "full_name",
            "username",
            "phone",
            "gender",
            "birth_date",
            "department",
            "avatar_url",
            "role_id",
            "is_active",
            "password",
        ]

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        qs = User.objects.filter(email__iexact=normalized)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return normalized

    def validate_full_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Full name cannot be blank.")
        return cleaned

    def validate_username(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Username cannot be blank.")
        return cleaned

    def validate_role_id(self, value: int) -> Role:
        role = Role.objects.filter(pk=value).first()
        if role is None:
            raise serializers.ValidationError("Specified role does not exist.")
        if role.slug == "superadmin" and not _actor_is_superadmin(self.context):
            raise serializers.ValidationError("Only a Superadmin can assign the Superadmin role.")
        return role

    def validate_password(self, value: str) -> str:
        validate_password(value, user=self.instance)
        return value

    def validate(self, attrs: dict) -> dict:
        user = self.instance
        if user is not None:
            actor = self.context.get("request").user if self.context.get("request") else None
            is_super = _actor_is_superadmin(self.context)
            if actor == user:
                raise serializers.ValidationError(
                    {"detail": "Use My Profile to edit your own details."}
                )
            if user.role and user.role.slug == "superadmin" and not is_super:
                raise serializers.ValidationError(
                    {"detail": "Only a Superadmin can modify a Superadmin account."}
                )
            if user.role and user.role.slug == "admin" and not is_super:
                raise serializers.ValidationError(
                    {"detail": "Only a Superadmin can modify an Admin account from User Management."}
                )
            if is_last_active_admin(user):
                new_is_active = attrs.get("is_active", user.is_active)
                new_role = attrs.get("role_id", user.role)
                if not new_is_active:
                    raise serializers.ValidationError(
                        {"is_active": "Cannot deactivate the last active privileged administrator."}
                    )
                if new_role is None or new_role.slug not in {"superadmin", "admin"}:
                    raise serializers.ValidationError(
                        {"role_id": "Cannot demote the last active privileged administrator."}
                    )
                if user.role.slug == "superadmin" and new_role.slug != "superadmin":
                    raise serializers.ValidationError(
                        {"role_id": "Cannot demote the last active Superadmin."}
                    )
        return attrs

    def update(self, instance: User, validated_data: dict) -> User:
        new_role = validated_data.pop("role_id", None)
        password = validated_data.pop("password", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if new_role is not None:
            instance.role = new_role
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class UserStatusUpdateSerializer(serializers.Serializer):
    """Serializer for PATCH /api/v1/users/{id}/status/."""

    is_active = serializers.BooleanField()

    def validate_is_active(self, value: bool) -> bool:
        target_user: User = self.context["target_user"]
        actor = self.context.get("request").user if self.context.get("request") else None
        is_super = _actor_is_superadmin(self.context)
        if target_user.role and target_user.role.slug == "superadmin" and not is_super:
            raise serializers.ValidationError("Only a Superadmin can change a Superadmin's status.")
        if target_user.role and target_user.role.slug == "admin" and not is_super and actor != target_user:
            raise serializers.ValidationError("Only a Superadmin can change another Admin's status.")
        if not value and is_last_active_admin(target_user):
            raise serializers.ValidationError("Cannot deactivate the last active privileged administrator.")
        return value


class UserRoleUpdateSerializer(serializers.Serializer):
    """Serializer for PATCH /api/v1/users/{id}/role/."""

    role_id = serializers.IntegerField()

    def validate_role_id(self, value: int) -> Role:
        role = Role.objects.filter(pk=value).first()
        if role is None:
            raise serializers.ValidationError("Specified role does not exist.")
        target_user: User = self.context["target_user"]
        actor = self.context.get("request").user if self.context.get("request") else None
        is_super = _actor_is_superadmin(self.context)
        if (role.slug == "superadmin" or (target_user.role and target_user.role.slug == "superadmin")) and not is_super:
            raise serializers.ValidationError("Only a Superadmin can assign or modify the Superadmin role.")
        if target_user.role and target_user.role.slug == "admin" and not is_super:
            raise serializers.ValidationError("Only a Superadmin can change an Admin's role.")
        if target_user.role and target_user.role.slug == "superadmin" and role.slug != "superadmin" and is_last_active_admin(target_user):
            raise serializers.ValidationError("Cannot demote the last active Superadmin.")
        if role.slug not in {"superadmin", "admin"} and is_last_active_admin(target_user):
            raise serializers.ValidationError("Cannot demote the last active privileged administrator.")
        return role