from __future__ import annotations

from django.db import models
from django.db.models import Q
from core.models import TimeStampedModel
from .product import Product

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
