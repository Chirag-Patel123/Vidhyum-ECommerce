from __future__ import annotations

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models


class UserManager(BaseUserManager):
    """Custom manager for email-based authentication."""

    def create_user(self, email: str, password: str | None = None, **extra_fields):
        if not email:
            raise ValueError("An email address is required.")
        normalized_email = self.normalize_email(email).strip().lower()
        user = self.model(email=normalized_email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        if extra_fields.get("role") is None:
            from rbac.models import Role

            admin_role = (
                Role.objects.filter(slug="superadmin").first()
                or Role.objects.filter(slug="admin").first()
            )
            if admin_role is not None:
                extra_fields["role"] = admin_role

        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """Custom user model with email login and single primary RBAC role.

    ONE table holds everybody: Superadmin, Admin, staff and shop Buyers.
    What a person may do is decided by `role` (see the rbac app).
    """

    STAFF_TYPE_CHOICES = [
        ("manager", "Manager"),
        ("sales", "Sales"),
        ("support", "Support"),
        ("inventory", "Inventory"),
    ]

    email = models.EmailField(unique=True, db_index=True)
    full_name = models.CharField(max_length=255)
    username = models.CharField(max_length=140, blank=True, default="")
    phone = models.CharField(max_length=30, blank=True, default="")
    gender = models.CharField(max_length=30, blank=True, default="")
    birth_date = models.DateField(null=True, blank=True)
    department = models.CharField(max_length=100, blank=True, default="")
    staff_type = models.CharField(
        max_length=20,
        choices=STAFF_TYPE_CHOICES,
        blank=True,
        default="",
        help_text="Sub-type for users with the Staff role (e.g. sales, support).",
    )
    avatar_url = models.CharField(max_length=500, blank=True, default="")
    role = models.ForeignKey(
        "rbac.Role",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="users",
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_superuser = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        role_name = self.role.name if self.role else "No Role"
        return f"{self.email} ({role_name})"

    def get_permission_codes(self) -> list[str]:
        if not self.role:
            return []
        return list(self.role.permissions.order_by("id").values_list("code", flat=True))

    def has_rbac_permission(self, permission_code: str) -> bool:
        if not self.is_active or not self.role_id:
            return False
        return self.role.permissions.filter(code=permission_code).exists()


class EmailOTP(models.Model):
    """One-time password for email verification, registration, reset, and staff assignment."""

    PURPOSE_REGISTER = "register"
    PURPOSE_FORGOT_PASSWORD = "forgot_password"
    PURPOSE_STAFF_ASSIGN = "staff_assign"
    PURPOSE_LOGIN = "login"

    PURPOSE_CHOICES = [
        (PURPOSE_REGISTER, "Register"),
        (PURPOSE_FORGOT_PASSWORD, "Forgot Password"),
        (PURPOSE_STAFF_ASSIGN, "Staff Assignment"),
        (PURPOSE_LOGIN, "Sign In"),
    ]

    email = models.EmailField(db_index=True)
    purpose = models.CharField(max_length=32, choices=PURPOSE_CHOICES, db_index=True)
    code = models.CharField(max_length=6)
    is_verified = models.BooleanField(default=False)
    is_used = models.BooleanField(default=False)
    attempts = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.email} ({self.purpose})"


class InAppNotification(models.Model):
    """In-app notification alert delivered to a specific user in the top navbar bell."""

    CATEGORY_ROLE_CHANGE = "role_change"
    CATEGORY_REGISTRATION = "registration"
    CATEGORY_CALENDAR = "calendar"
    CATEGORY_USER_SYNC = "user_sync"
    CATEGORY_ISSUE_SYNC = "issue_sync"
    CATEGORY_SYSTEM = "system"

    CATEGORY_CHOICES = [
        (CATEGORY_ROLE_CHANGE, "Role Change"),
        (CATEGORY_REGISTRATION, "Registration"),
        (CATEGORY_CALENDAR, "Calendar"),
        (CATEGORY_USER_SYNC, "User Sync"),
        (CATEGORY_ISSUE_SYNC, "Issue Sync"),
        (CATEGORY_SYSTEM, "System"),
    ]

    recipient = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    category = models.CharField(
        max_length=32,
        choices=CATEGORY_CHOICES,
        default=CATEGORY_SYSTEM,
        db_index=True,
    )
    title = models.CharField(max_length=160)
    message = models.TextField()
    link = models.CharField(max_length=255, blank=True, default="")
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.recipient.email}: {self.title}"


class StaffInvite(models.Model):
    """One-time registration link for a staff member. Only a hash of the token is stored."""

    email = models.EmailField(db_index=True)
    role = models.ForeignKey("rbac.Role", on_delete=models.CASCADE)
    invited_by = models.ForeignKey("accounts.User", on_delete=models.CASCADE)
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class LocalIssue(models.Model):
    """Support/operational issue stored locally in SQLite."""

    name = models.CharField(max_length=40, unique=True)
    subject = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    priority = models.CharField(max_length=20, default="Medium")
    status = models.CharField(max_length=20, default="Open", db_index=True)
    raised_by = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name}: {self.subject}"


class LocalTodo(models.Model):
    """Internal task/ToDo stored locally in SQLite."""

    name = models.CharField(max_length=40, unique=True)
    description = models.TextField()
    priority = models.CharField(max_length=20, default="Medium")
    status = models.CharField(max_length=20, default="Open", db_index=True)
    date = models.CharField(max_length=32, blank=True, default="")
    owner = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name}: {self.description[:40]}"


class LocalEvent(models.Model):
    """Calendar event stored locally in SQLite."""

    name = models.CharField(max_length=40, unique=True)
    subject = models.CharField(max_length=255)
    starts_on = models.CharField(max_length=40, blank=True, default="")
    ends_on = models.CharField(max_length=40, blank=True, default="")
    description = models.TextField(blank=True, default="")
    event_type = models.CharField(max_length=30, default="Public")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name}: {self.subject}"