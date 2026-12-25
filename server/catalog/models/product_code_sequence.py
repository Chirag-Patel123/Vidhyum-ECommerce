from django.db import models


class ProductCodeSequence(models.Model):
    """Last number used for automatic Product Codes."""

    prefix = models.CharField(max_length=10, unique=True)
    last_number = models.PositiveIntegerField(default=0)
