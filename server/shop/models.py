"""Storefront extras: saved cart, wishlist and quote requests (RFQ).

These used to live in the browser's localStorage (cart, wishlist) or were
not saved at all (RFQ form). Now they are stored in the same database.
"""
from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import TimeStampedModel


class CartItem(TimeStampedModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="cart_items")
    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="+")
    quantity = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(fields=["user", "product"], name="uniq_cart_user_product"),
            models.CheckConstraint(condition=Q(quantity__gte=1), name="cart_quantity_min_1"),
        ]

    def __str__(self) -> str:
        return f"{self.user_id}: {self.quantity} x {self.product_id}"


class WishlistItem(TimeStampedModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="wishlist_items")
    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="+")

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["user", "product"], name="uniq_wishlist_user_product"),
        ]

    def __str__(self) -> str:
        return f"{self.user_id} likes {self.product_id}"


class QuoteRequest(TimeStampedModel):
    """'Request for Quotation' submitted from the RFQ page (guests allowed)."""

    class Status(models.TextChoices):
        NEW = "new", "New"
        IN_PROGRESS = "in_progress", "In progress"
        QUOTED = "quoted", "Quote sent"
        CLOSED = "closed", "Closed"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="quote_requests"
    )
    name = models.CharField(max_length=150)
    company = models.CharField(max_length=200)
    email = models.EmailField()
    phone = models.CharField(max_length=30)
    product = models.ForeignKey(
        "catalog.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="quote_requests",
        help_text="Filled when the typed part number matches a catalogue SKU.",
    )
    part_number = models.CharField(max_length=200, help_text="Exactly what the customer typed.")
    quantity = models.PositiveIntegerField()
    required_by = models.DateField(null=True, blank=True)
    specifications = models.TextField(blank=True, default="")
    attachment_url = models.CharField(max_length=500, blank=True, default="")
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.NEW, db_index=True)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="assigned_quotes"
    )
    internal_notes = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gte=1), name="quote_quantity_min_1"),
        ]

    def __str__(self) -> str:
        return f"RFQ #{self.pk}: {self.part_number} x {self.quantity}"
