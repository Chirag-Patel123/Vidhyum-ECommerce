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


class CmsBanner(TimeStampedModel):
    """Promotional hoardings, hero slides, announcement strips, and festival popups."""

    class Placement(models.TextChoices):
        ANNOUNCEMENT_BAR = "announcement_bar", "Announcement Bar"
        HERO = "hero", "Hero Banner"
        SUB_BANNER = "sub_banner", "Promo Sub-Banner"
        MID_STRIP = "mid_strip", "Mid-Page Promo Strip"
        POPUP = "popup", "Festival Popup"

    title = models.CharField(max_length=160)
    subtitle = models.CharField(max_length=320, blank=True, default="")
    badge_text = models.CharField(max_length=60, blank=True, default="")
    coupon_code = models.CharField(max_length=40, blank=True, default="")
    placement = models.CharField(
        max_length=30,
        choices=Placement.choices,
        default=Placement.HERO,
        db_index=True,
    )
    class MediaType(models.TextChoices):
        IMAGE = "image", "Image"
        GIF = "gif", "Animated GIF"
        VIDEO = "video", "Short Video (MP4 / WebM)"

    class AnimationStyle(models.TextChoices):
        NONE = "none", "None"
        KEN_BURNS = "ken_burns", "Slow Zoom (Ken Burns)"
        FADE_SLIDE = "fade_slide", "Fade & Slide In"
        FLOAT = "float", "Gentle Float"
        PULSE_GLOW = "pulse_glow", "Pulse Glow"

    image_url = models.CharField(max_length=500, blank=True, default="")
    mobile_image_url = models.CharField(max_length=500, blank=True, default="")
    media_type = models.CharField(
        max_length=16,
        choices=MediaType.choices,
        default=MediaType.IMAGE,
    )
    animation_style = models.CharField(
        max_length=24,
        choices=AnimationStyle.choices,
        default=AnimationStyle.NONE,
    )
    cta_text = models.CharField(max_length=60, blank=True, default="")
    cta_link = models.CharField(max_length=300, blank=True, default="")
    bg_color = models.CharField(max_length=20, blank=True, default="#6C4CF1")
    text_color = models.CharField(max_length=20, blank=True, default="#FFFFFF")
    start_date = models.DateTimeField(null=True, blank=True)
    end_date = models.DateTimeField(null=True, blank=True)
    sort_order = models.PositiveIntegerField(default=0)
    show_on_all_pages = models.BooleanField(default=False)
    target_pages = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["placement", "sort_order", "-created_at"]

    def __str__(self) -> str:
        return f"[{self.placement}] {self.title}"


class CmsSiteSettings(TimeStampedModel):
    """Singleton storing editable storefront logo, footer about, links, contact & copyright."""

    header_logo_url = models.CharField(max_length=500, blank=True, default="")
    footer_logo_url = models.CharField(max_length=500, blank=True, default="")
    footer_description = models.TextField(
        blank=True,
        default="India's trusted supplier of industrial electrical components for engineers, contractors, and panel builders.",
    )
    footer_categories_limit = models.PositiveIntegerField(default=6)
    quick_links = models.JSONField(default=list, blank=True)
    contact_email = models.CharField(max_length=150, blank=True, default="sales@vidhyum.com")
    contact_phone = models.CharField(max_length=60, blank=True, default="+91 98200 12345")
    contact_hours = models.CharField(max_length=120, blank=True, default="Mon–Sat: 9:00 AM – 6:00 PM")
    copyright_text = models.CharField(max_length=200, blank=True, default="© 2026 Vidhyum. All rights reserved.")

    class Meta:
        verbose_name = "CMS Site Settings"
        verbose_name_plural = "CMS Site Settings"

    @classmethod
    def get_solo(cls) -> "CmsSiteSettings":
        obj, created = cls.objects.get_or_create(pk=1)
        if created and not obj.quick_links:
            obj.quick_links = [
                {"label": "All Products", "href": "/products"},
                {"label": "Request Quote", "href": "/rfq"},
                {"label": "Shopping Cart", "href": "/cart"},
                {"label": "My Account", "href": "/account"},
            ]
            obj.save(update_fields=["quick_links"])
        return obj
