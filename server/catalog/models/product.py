from __future__ import annotations

from django.db import models
from django.db.models import F, Q
from django.utils.text import slugify
from core.models import TimeStampedModel
from ..services.product_code import next_product_code
from .attribute import AttributeValue, ProductFamily
from .brand import Brand
from .category import Category

class Product(TimeStampedModel):
    """A sellable item. One row = one SKU."""

    sku = models.CharField("SKU", max_length=64, unique=True)
    product_code = models.CharField(max_length=40, unique=True, blank=True)
    name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=300, unique=True, help_text="Used in the product URL.")
    brand = models.ForeignKey(
        Brand, null=True, blank=True, on_delete=models.PROTECT, related_name="products"
    )
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    # `category` above is the primary category; these are the extra ones.
    additional_categories = models.ManyToManyField(
        Category, blank=True, related_name="additional_products"
    )
    description = models.TextField(blank=True, default="")

    # Variants: same family, different attribute values.
    family = models.ForeignKey(
        ProductFamily, null=True, blank=True, on_delete=models.SET_NULL, related_name="variants"
    )
    attribute_values = models.ManyToManyField(AttributeValue, blank=True, related_name="products")

    # Pricing (INR). `original_price` is the crossed-out "MRP" price, optional.
    price = models.DecimalField(max_digits=12, decimal_places=2)
    original_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    unit = models.CharField(max_length=20, default="Nos", help_text="Unit of measure, e.g. Nos, Mtr.")

    # Flexible technical data, different for every category (voltage, poles, ...).
    specs = models.JSONField(default=dict, blank=True)
    applications = models.JSONField(default=list, blank=True)
    datasheet_url = models.URLField(max_length=500, blank=True, default="")

    # Reviews are not collected yet, so these start at zero (not a fake 4.5).
    rating = models.DecimalField(max_digits=2, decimal_places=1, default=0)
    review_count = models.PositiveIntegerField(default=0)

    is_popular = models.BooleanField(default=False)
    # True = Published (visible in the shop), False = Unpublished.
    is_active = models.BooleanField(default=True, help_text="Untick to unpublish.")

    class SellingMethod(models.TextChoices):
        DIRECT = "direct", "Direct Purchase"
        QUOTATION = "quotation", "Request Quotation"

    class SupplyMethod(models.TextChoices):
        STOCKED = "stocked", "Stocked"
        MADE_TO_ORDER = "made_to_order", "Made-to-Order"

    item_type = models.CharField(max_length=20, default="physical", editable=False)
    selling_method = models.CharField(
        max_length=20, choices=SellingMethod.choices, default=SellingMethod.DIRECT
    )
    supply_method = models.CharField(
        max_length=20, choices=SupplyMethod.choices, default=SupplyMethod.STOCKED
    )
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "-created_at"]
        indexes = [
            models.Index(fields=["category", "is_active"]),
            models.Index(fields=["brand", "is_active"]),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(price__gt=0), name="product_price_positive"),
            models.CheckConstraint(
                condition=Q(original_price__isnull=True) | Q(original_price__gte=F("price")),
                name="product_original_price_gte_price",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.sku} - {self.name}"

    def save(self, *args, **kwargs):
        self.sku = self.sku.strip().upper()
        self.product_code = (self.product_code or "").strip().upper() or next_product_code()
        if not self.slug:
            self.slug = slugify(f"{self.name}-{self.sku}")[:300]
        super().save(*args, **kwargs)

    # ---- stock helpers (data comes from inventory.StockLevel) -------------
    @property
    def stock_quantity(self) -> int:
        """Units physically present across all warehouses."""
        return self.stock_levels.aggregate(total=models.Sum("quantity"))["total"] or 0

    @property
    def available_quantity(self) -> int:
        """Units that can still be sold (on hand minus reserved)."""
        agg = self.stock_levels.aggregate(
            on_hand=models.Sum("quantity"), reserved=models.Sum("reserved_quantity")
        )
        return (agg["on_hand"] or 0) - (agg["reserved"] or 0)

    @property
    def in_stock(self) -> bool:
        return self.is_active and self.available_quantity > 0