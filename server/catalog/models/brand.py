from __future__ import annotations

from django.db import models
from django.utils.text import slugify
from core.models import TimeStampedModel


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
