"""Product catalogue: categories, brands, products (SKUs) and images.

Stock levels are NOT stored here. They live in `inventory.StockLevel`
(one row per product per warehouse) so the catalogue stays about
"what we sell" and inventory stays about "how many we have".
"""
from __future__ import annotations

from django.db import models
from django.db.models import F, Q
from django.utils.text import slugify

from core.models import TimeStampedModel


class Category(TimeStampedModel):
    """Product group, e.g. MCB, Contactors. Can be nested via `parent`."""

    name = models.CharField(max_length=120, unique=True)
    slug = models.SlugField(max_length=140, unique=True)
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="children"
    )
    description = models.TextField(blank=True, default="")
    image_url = models.CharField(max_length=500, blank=True, default="")
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["sort_order", "name"]
        verbose_name_plural = "categories"

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)


class Brand(TimeStampedModel):
    """Manufacturer, e.g. Schneider Electric, Siemens."""

    name = models.CharField(max_length=120, unique=True)
    slug = models.SlugField(max_length=140, unique=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)


class Attribute(TimeStampedModel):
    """A fixed characteristic, e.g. Poles, Current Rating."""

    name = models.CharField(max_length=80, unique=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class AttributeValue(TimeStampedModel):
    """One allowed value of an attribute, e.g. Poles = 2P."""

    attribute = models.ForeignKey(Attribute, on_delete=models.CASCADE, related_name="values")
    value = models.CharField(max_length=80)

    class Meta:
        ordering = ["id"]
        constraints = [models.UniqueConstraint(fields=["attribute", "value"], name="uniq_attribute_value")]

    def __str__(self) -> str:
        return f"{self.attribute.name}: {self.value}"


class ProductFamily(TimeStampedModel):
    """Groups the variants of one product. Each variant is its own SKU (Product)."""

    name = models.CharField(max_length=255, unique=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "product families"

    def __str__(self) -> str:
        return self.name


class Product(TimeStampedModel):
    """A sellable item. One row = one SKU."""

    sku = models.CharField("SKU", max_length=64, unique=True)
    name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=300, unique=True, help_text="Used in the product URL.")
    brand = models.ForeignKey(Brand, on_delete=models.PROTECT, related_name="products")
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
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
    is_active = models.BooleanField(default=True, help_text="Untick to hide from the shop.")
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


class ProductImage(TimeStampedModel):
    """Gallery image of a product. Exactly one can be marked primary."""

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="images")
    url = models.CharField(max_length=500)
    alt_text = models.CharField(max_length=200, blank=True, default="")
    is_primary = models.BooleanField(default=False)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["product"],
                condition=Q(is_primary=True),
                name="one_primary_image_per_product",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.product.sku} image #{self.pk}"