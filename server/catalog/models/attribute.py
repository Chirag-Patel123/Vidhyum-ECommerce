from __future__ import annotations

from django.db import models
from core.models import TimeStampedModel


class Attribute(TimeStampedModel):
    """A fixed characteristic, e.g. Poles, Current Rating."""

    name = models.CharField(max_length=80, unique=True)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)
    # Product form shows these attributes for these primary categories.
    categories = models.ManyToManyField("catalog.Category", blank=True, related_name="attributes")

    class Meta:
        ordering = ["sort_order", "name"]

    def __str__(self) -> str:
        return self.name


class AttributeValue(TimeStampedModel):
    """One allowed value of an attribute, e.g. Poles = 2P."""

    attribute = models.ForeignKey(Attribute, on_delete=models.CASCADE, related_name="values")
    value = models.CharField(max_length=80)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "id"]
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