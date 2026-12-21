from __future__ import annotations

from django.conf import settings
from django.db import models


class Permission(models.Model):
    """Granular RBAC permission mapped to a functional module."""

    MODULE_DASHBOARD = "dashboard"
    MODULE_USERS = "users"
    MODULE_ROLES = "roles"
    MODULE_AUDIT = "audit"
    MODULE_INVENTORY = "inventory"
    MODULE_SKU = "sku"
    MODULE_MATERIALS = "materials"
    MODULE_FINANCE = "finance"
    MODULE_ORDERS = "orders"
    MODULE_CHOICES = [
        (MODULE_DASHBOARD, "Dashboard"),
        (MODULE_USERS, "Users"),
        (MODULE_ROLES, "Roles"),
        (MODULE_AUDIT, "Audit"),
        (MODULE_INVENTORY, "Warehouse & Inventory"),
        (MODULE_SKU, "SKU Catalog"),
        (MODULE_MATERIALS, "Materials"),
        (MODULE_FINANCE, "Accounts & Finance"),
        (MODULE_ORDERS, "Buyer Orders"),
    ]

    code = models.CharField(max_length=100, unique=True, db_index=True)
    name = models.CharField(max_length=150)
    module = models.CharField(max_length=50, choices=MODULE_CHOICES, db_index=True)
    description = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return self.code


class Role(models.Model):
    """RBAC role grouping a set of permissions."""

    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=100, unique=True)
    description = models.TextField(blank=True, default="")
    permissions = models.ManyToManyField(
        Permission,
        related_name="roles",
        blank=True,
    )
    is_system = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return self.name


class AuditLog(models.Model):
    """Immutable audit trail for authentication and RBAC actions."""

    ACTION_LOGIN = "LOGIN"
    ACTION_REGISTER = "REGISTER"
    ACTION_USER_CREATED = "USER_CREATED"
    ACTION_USER_UPDATED = "USER_UPDATED"
    ACTION_USER_STATUS_CHANGED = "USER_STATUS_CHANGED"
    ACTION_USER_ROLE_CHANGED = "USER_ROLE_CHANGED"
    ACTION_USER_DELETED = "USER_DELETED"
    ACTION_ROLE_CREATED = "ROLE_CREATED"
    ACTION_ROLE_UPDATED = "ROLE_UPDATED"
    ACTION_ROLE_DELETED = "ROLE_DELETED"
    ACTION_PASSWORD_CHANGED = "PASSWORD_CHANGED"
    ACTION_EVENT_CREATED = "EVENT_CREATED"
    ACTION_EVENT_UPDATED = "EVENT_UPDATED"
    ACTION_EVENT_DELETED = "EVENT_DELETED"
    ACTION_EMAIL_SENT = "EMAIL_SENT"
    ACTION_FILE_UPLOADED = "FILE_UPLOADED"
    ACTION_PROFILE_SYNCED = "PROFILE_SYNCED"
    ACTION_PRODUCT_CREATED = "PRODUCT_CREATED"
    ACTION_PRODUCT_UPDATED = "PRODUCT_UPDATED"
    ACTION_PRODUCT_DELETED = "PRODUCT_DELETED"
    ACTION_STOCK_ADJUSTED = "STOCK_ADJUSTED"
    ACTION_ORDER_PLACED = "ORDER_PLACED"
    ACTION_ORDER_STATUS_CHANGED = "ORDER_STATUS_CHANGED"
    ACTION_PAYMENT_VERIFIED = "PAYMENT_VERIFIED"
    ACTION_PAYMENT_REJECTED = "PAYMENT_REJECTED"

    ACTION_CHOICES = [
        (ACTION_LOGIN, "Login"),
        (ACTION_REGISTER, "Register"),
        (ACTION_USER_CREATED, "User Created"),
        (ACTION_USER_UPDATED, "User Updated"),
        (ACTION_USER_STATUS_CHANGED, "User Status Changed"),
        (ACTION_USER_ROLE_CHANGED, "User Role Changed"),
        (ACTION_USER_DELETED, "User Deleted"),
        (ACTION_ROLE_CREATED, "Role Created"),
        (ACTION_ROLE_UPDATED, "Role Updated"),
        (ACTION_ROLE_DELETED, "Role Deleted"),
        (ACTION_PASSWORD_CHANGED, "Password Changed"),
        (ACTION_EVENT_CREATED, "Event Created"),
        (ACTION_EVENT_UPDATED, "Event Updated"),
        (ACTION_EVENT_DELETED, "Event Deleted"),
        (ACTION_EMAIL_SENT, "Email Sent"),
        (ACTION_FILE_UPLOADED, "File Uploaded"),
        (ACTION_PROFILE_SYNCED, "Profile Synced"),
        (ACTION_PRODUCT_CREATED, "Product Created"),
        (ACTION_PRODUCT_UPDATED, "Product Updated"),
        (ACTION_PRODUCT_DELETED, "Product Deleted"),
        (ACTION_STOCK_ADJUSTED, "Stock Adjusted"),
        (ACTION_ORDER_PLACED, "Order Placed"),
        (ACTION_ORDER_STATUS_CHANGED, "Order Status Changed"),
        (ACTION_PAYMENT_VERIFIED, "Payment Verified"),
        (ACTION_PAYMENT_REJECTED, "Payment Rejected"),
    ]

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=50, choices=ACTION_CHOICES, db_index=True)
    target_type = models.CharField(max_length=50, blank=True, default="")
    target_id = models.CharField(max_length=64, blank=True, default="")
    target_label = models.CharField(max_length=255, blank=True, default="")
    details = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        actor_label = self.actor.email if self.actor else "System"
        return f"{self.action} by {actor_label}"
