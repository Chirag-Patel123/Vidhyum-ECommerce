"""Shared building blocks used by every app.

Keep this file tiny: only things that more than one app genuinely needs.
"""
from __future__ import annotations

from django.db import models


class TimeStampedModel(models.Model):
    """Abstract base: adds `created_at` / `updated_at` to a model.

    Every new model in the project should inherit from this so audit
    timestamps look the same everywhere.
    """

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class CompanyProfile(TimeStampedModel):
    """Single-row table with the seller's business details.

    Replaces the values that were hard-coded in the old Node server
    (GSTIN, address, bank account, merchant UPI). Admin edits them once;
    invoices and the checkout page read them from here.

    Always use `CompanyProfile.load()`; never create a second row.
    """

    SINGLETON_ID = 1

    name = models.CharField(max_length=200, default="Vidhyum Industrial Electricals Pvt. Ltd.")
    gstin = models.CharField("GSTIN", max_length=15, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=30, blank=True, default="")
    address = models.TextField(blank=True, default="")

    # Bank transfer details shown at checkout
    bank_beneficiary = models.CharField(max_length=200, blank=True, default="")
    bank_name = models.CharField(max_length=100, blank=True, default="")
    bank_account_number = models.CharField(max_length=32, blank=True, default="")
    bank_ifsc = models.CharField("IFSC", max_length=11, blank=True, default="")
    bank_branch = models.CharField(max_length=100, blank=True, default="")

    # Direct UPI payments
    merchant_upi_id = models.CharField(max_length=100, blank=True, default="")

    class Meta:
        verbose_name = "company profile"
        verbose_name_plural = "company profile"

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        self.pk = self.SINGLETON_ID  # force the single row
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        return 0, {}  # the singleton row can be edited but never deleted

    @classmethod
    def load(cls) -> "CompanyProfile":
        obj, _ = cls.objects.get_or_create(pk=cls.SINGLETON_ID)
        return obj
