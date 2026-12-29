"""Buyer addresses, orders, payments and invoices.

Design rules:
  * An order keeps a SNAPSHOT of the customer, address, product name and
    price at purchase time. Later edits to the product or the user must
    never change an old order or its invoice.
  * Money is always `DecimalField` (never float), currency is INR.
  * `user` on Order is SET_NULL, so deleting a user keeps the sales history.
"""
from __future__ import annotations

import secrets

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from core.models import TimeStampedModel


# --------------------------------------------------------------------------
# Address book
# --------------------------------------------------------------------------
class Address(TimeStampedModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="addresses")
    label = models.CharField(max_length=50, default="Shipping")
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    company = models.CharField(max_length=200, blank=True, default="")
    street = models.CharField("street address", max_length=255)
    city = models.CharField(max_length=100)
    state = models.CharField(max_length=100)
    pin_code = models.CharField(max_length=6)
    phone = models.CharField(max_length=20)
    is_default = models.BooleanField(default=False)

    class Meta:
        ordering = ["-is_default", "-created_at"]
        verbose_name_plural = "addresses"
        constraints = [
            # at most ONE default address per user
            models.UniqueConstraint(
                fields=["user"], condition=Q(is_default=True), name="one_default_address_per_user"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.first_name} {self.last_name}, {self.city} {self.pin_code}"

    def as_snapshot(self) -> dict:
        """Plain dict stored on an Order so the order never depends on this row."""
        return {
            "first_name": self.first_name,
            "last_name": self.last_name,
            "company": self.company,
            "street": self.street,
            "city": self.city,
            "state": self.state,
            "pin_code": self.pin_code,
            "phone": self.phone,
        }


# --------------------------------------------------------------------------
# Orders
# --------------------------------------------------------------------------
class Order(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING_PAYMENT = "pending_payment", "Pending payment"
        AWAITING_VERIFICATION = "awaiting_verification", "Awaiting payment verification"
        PENDING_PO_APPROVAL = "pending_po_approval", "Pending PO approval"
        CONFIRMED = "confirmed", "Confirmed"
        PROCESSING = "processing", "Processing"
        PACKED = "packed", "Packed"
        IN_TRANSIT = "in_transit", "In transit"
        DELIVERED = "delivered", "Delivered"
        PAYMENT_REJECTED = "payment_rejected", "Payment rejected"
        CANCELLED = "cancelled", "Cancelled"

    class PaymentMethod(models.TextChoices):
        RAZORPAY = "razorpay", "Razorpay (card / UPI / netbanking)"
        UPI = "upi", "UPI transfer"
        BANK_TRANSFER = "bank_transfer", "Bank transfer (NEFT/RTGS/IMPS)"
        PURCHASE_ORDER = "purchase_order", "Purchase order"
        COD = "cod", "Cash on delivery"

    class PaymentStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        PENDING_VERIFICATION = "pending_verification", "Pending verification"
        PO_PENDING = "po_pending", "PO pending"
        COD_PENDING = "cod_pending", "COD pending"
        PAID = "paid", "Paid"
        REJECTED = "rejected", "Rejected"
        PARTIALLY_REFUNDED = "partially_refunded", "Partially refunded"
        REFUNDED = "refunded", "Refunded"

    order_number = models.CharField(max_length=32, unique=True, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="orders"
    )

    # Customer snapshot
    customer_name = models.CharField(max_length=255)
    customer_email = models.EmailField()
    customer_phone = models.CharField(max_length=30, blank=True, default="")

    # Address snapshots (see Address.as_snapshot)
    shipping_address = models.JSONField()
    billing_address = models.JSONField()
    billing_same_as_shipping = models.BooleanField(default=True)
    gstin = models.CharField("buyer GSTIN", max_length=15, blank=True, default="")

    # Money
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    coupon_code = models.CharField(max_length=40, blank=True, default="")
    discount_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    shipping_fee = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=12, decimal_places=2)

    # Payment & fulfilment state
    payment_method = models.CharField(max_length=20, choices=PaymentMethod.choices)
    payment_status = models.CharField(
        max_length=24, choices=PaymentStatus.choices, default=PaymentStatus.PENDING, db_index=True
    )
    payment_summary = models.CharField(max_length=255, blank=True, default="")
    payment_meta = models.JSONField(default=dict, blank=True, help_text="PO number, UTR, Razorpay ids...")
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.PENDING_PAYMENT, db_index=True)
    stock_deducted = models.BooleanField(default=False, help_text="True once stock was taken from inventory.")
    estimated_delivery = models.CharField(max_length=60, default="3-5 Business Days")

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "-created_at"])]
        constraints = [
            models.CheckConstraint(
                condition=Q(total=F("subtotal") - F("discount_amount") + F("shipping_fee")),
                name="order_total_matches_parts",
            ),
        ]

    def __str__(self) -> str:
        return self.order_number

    def save(self, *args, **kwargs):
        if not self.order_number:
            self.order_number = self.generate_number()
        super().save(*args, **kwargs)

    @staticmethod
    def generate_number() -> str:
        """Human-friendly id like VDH-MABC123-4F2A (time part + random part)."""
        digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
        n, time_part = int(timezone.now().timestamp() * 1000), ""
        while n:
            n, rem = divmod(n, 36)
            time_part = digits[rem] + time_part
        return f"VDH-{time_part}-{secrets.token_hex(2).upper()}"


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(
        "catalog.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="order_items"
    )
    # Product snapshot at purchase time
    sku = models.CharField(max_length=64)
    name = models.CharField(max_length=255)
    brand_name = models.CharField(max_length=120, blank=True, default="")
    image_url = models.CharField(max_length=500, blank=True, default="")
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    quantity = models.PositiveIntegerField()
    line_total = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gte=1), name="order_item_quantity_min_1"),
            models.CheckConstraint(
                condition=Q(line_total=F("unit_price") * F("quantity")), name="order_item_line_total_matches"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} x {self.sku}"


class OrderStatusHistory(models.Model):
    """Who moved an order from one status to another, and when."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="status_history")
    from_status = models.CharField(max_length=24, blank=True, default="")
    to_status = models.CharField(max_length=24, choices=Order.Status.choices)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    note = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name_plural = "order status history"

    def __str__(self) -> str:
        return f"{self.order.order_number}: {self.from_status or '-'} -> {self.to_status}"


# --------------------------------------------------------------------------
# Payments & invoices
# --------------------------------------------------------------------------
class Payment(TimeStampedModel):
    """One payment attempt/record against an order."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        CAPTURED = "captured", "Captured"
        FAILED = "failed", "Failed"
        REJECTED = "rejected", "Rejected by accountant"
        REFUNDED = "refunded", "Refunded"

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="payments")
    method = models.CharField(max_length=20, choices=Order.PaymentMethod.choices)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING, db_index=True)
    gateway_order_id = models.CharField(max_length=64, blank=True, default="")
    gateway_payment_id = models.CharField(max_length=64, blank=True, default="")
    utr = models.CharField("UTR / reference", max_length=32, blank=True, default="")
    meta = models.JSONField(default=dict, blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="payment_amount_positive"),
            # the same Razorpay payment id must never be recorded twice
            models.UniqueConstraint(
                fields=["gateway_payment_id"],
                condition=~Q(gateway_payment_id=""),
                name="uniq_gateway_payment_id",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.order.order_number} {self.method} {self.amount} ({self.status})"


class Invoice(TimeStampedModel):
    """Tax invoice, created once an order is confirmed. One per order."""

    order = models.OneToOneField(Order, on_delete=models.PROTECT, related_name="invoice")
    invoice_number = models.CharField(max_length=40, unique=True)
    issued_at = models.DateTimeField(default=timezone.now)
    seller_snapshot = models.JSONField(
        default=dict, help_text="Copy of CompanyProfile at issue time (name, GSTIN, address)."
    )

    class Meta:
        ordering = ["-issued_at"]

    def __str__(self) -> str:
        return self.invoice_number


# --------------------------------------------------------------------------
# Shipments & Live Logistics Tracking (Shiprocket + Ship24 + Rider GPS)
# --------------------------------------------------------------------------
class Shipment(TimeStampedModel):
    class Provider(models.TextChoices):
        SHIPROCKET = "shiprocket", "Shiprocket"
        SHIP24 = "ship24", "Ship24"

    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name="shipment")
    provider = models.CharField(max_length=20, choices=Provider.choices, default=Provider.SHIPROCKET)
    courier_name = models.CharField(max_length=120, default="Shiprocket Courier")
    awb_number = models.CharField(max_length=80, blank=True, default="", db_index=True)
    shiprocket_order_id = models.CharField(max_length=64, blank=True, default="")
    shiprocket_shipment_id = models.CharField(max_length=64, blank=True, default="")
    tracking_url = models.CharField(max_length=500, blank=True, default="")
    current_status = models.CharField(max_length=80, default="Label Created")
    current_location = models.CharField(max_length=255, blank=True, default="")
    last_lat = models.FloatField(null=True, blank=True)
    last_lng = models.FloatField(null=True, blank=True)
    estimated_delivery = models.CharField(max_length=80, blank=True, default="3-5 Business Days")
    delivered_at = models.DateTimeField(null=True, blank=True)
    rider_token = models.CharField(max_length=64, unique=True, editable=False)
    delivery_rating = models.PositiveSmallIntegerField(null=True, blank=True)
    delivery_feedback = models.TextField(blank=True, default="")
    feedback_submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-updated_at"]

    def save(self, *args, **kwargs):
        if not self.rider_token:
            self.rider_token = f"rdr-{secrets.token_hex(12)}"
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.order.order_number} · {self.provider} ({self.awb_number or 'pending AWB'})"


class ShipmentEvent(models.Model):
    shipment = models.ForeignKey(Shipment, on_delete=models.CASCADE, related_name="events")
    status = models.CharField(max_length=100)
    location = models.CharField(max_length=255, blank=True, default="")
    description = models.TextField(blank=True, default="")
    event_time = models.DateTimeField(default=timezone.now)
    source = models.CharField(max_length=32, default="shiprocket")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-event_time", "-id"]

    def __str__(self) -> str:
        return f"{self.shipment_id}: {self.status}"


# --------------------------------------------------------------------------
# Promotional Coupons
# --------------------------------------------------------------------------
class Coupon(TimeStampedModel):
    class DiscountType(models.TextChoices):
        PERCENT = "percent", "Percentage (%)"
        FIXED = "fixed", "Fixed amount (₹)"

    code = models.CharField(max_length=40, unique=True, db_index=True)
    description = models.CharField(max_length=255, blank=True, default="")
    discount_type = models.CharField(max_length=12, choices=DiscountType.choices, default=DiscountType.PERCENT)
    discount_value = models.DecimalField(max_digits=10, decimal_places=2)
    min_order_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    max_discount_amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    usage_limit = models.PositiveIntegerField(null=True, blank=True)
    used_count = models.PositiveIntegerField(default=0)
    start_date = models.DateTimeField(null=True, blank=True)
    end_date = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["-is_active", "-created_at"]

    def save(self, *args, **kwargs):
        self.code = str(self.code or "").strip().upper()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.code} ({self.discount_type}: {self.discount_value})"


# --------------------------------------------------------------------------
# Returns, Replacements & Refunds (RMA)
# --------------------------------------------------------------------------
class ReturnRequest(TimeStampedModel):
    class RequestType(models.TextChoices):
        RETURN_REFUND = "return_refund", "Return & Refund"
        REPLACEMENT = "replacement", "Replacement"
        EXCHANGE = "exchange", "Exchange"

    class Reason(models.TextChoices):
        DAMAGED = "damaged", "Damaged in transit"
        DEFECTIVE = "defective", "Defective / Not working"
        WRONG_ITEM = "wrong_item", "Wrong item received"
        MISSING_PARTS = "missing_parts", "Missing parts / accessories"
        NOT_AS_DESCRIBED = "not_as_described", "Not as described"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        REQUESTED = "requested", "Requested"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        PICKUP_SCHEDULED = "pickup_scheduled", "Pickup scheduled"
        RECEIVED = "received", "Received at warehouse"
        INSPECTED = "inspected", "Inspected"
        REFUND_INITIATED = "refund_initiated", "Refund initiated"
        REFUNDED = "refunded", "Refunded"
        REPLACEMENT_SHIPPED = "replacement_shipped", "Replacement shipped"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    class RefundMethod(models.TextChoices):
        ORIGINAL_PAYMENT = "original_payment", "Original payment method"
        BANK_TRANSFER = "bank_transfer", "Bank transfer (NEFT/IMPS)"
        UPI = "upi", "UPI transfer"
        STORE_CREDIT = "store_credit", "Store credit"

    rma_number = models.CharField(max_length=32, unique=True, editable=False)
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="returns")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="return_requests"
    )
    request_type = models.CharField(max_length=20, choices=RequestType.choices, default=RequestType.RETURN_REFUND)
    reason = models.CharField(max_length=24, choices=Reason.choices, default=Reason.DAMAGED)
    description = models.TextField(blank=True, default="")
    evidence_urls = models.JSONField(default=list, blank=True)
    payout_details = models.JSONField(default=dict, blank=True, help_text="Buyer bank/UPI details for COD refunds.")

    status = models.CharField(max_length=24, choices=Status.choices, default=Status.REQUESTED, db_index=True)
    resolution_note = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    # Refund & accounting
    refund_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    refund_method = models.CharField(max_length=24, choices=RefundMethod.choices, blank=True, default="")
    refund_reference = models.CharField(max_length=120, blank=True, default="", help_text="Razorpay refund_id or UTR.")
    refunded_at = models.DateTimeField(null=True, blank=True)
    credit_note_number = models.CharField(max_length=40, blank=True, default="")

    # Inventory
    restocked = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        if not self.rma_number:
            self.rma_number = f"RMA-{timezone.now().strftime('%y%m%d')}-{secrets.token_hex(2).upper()}"
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.rma_number} ({self.order.order_number})"


class ReturnItem(models.Model):
    class Condition(models.TextChoices):
        UNOPENED = "unopened", "Unopened / Resellable"
        OPENED = "opened", "Opened"
        DAMAGED = "damaged", "Damaged"
        DEFECTIVE = "defective", "Defective"

    return_request = models.ForeignKey(ReturnRequest, on_delete=models.CASCADE, related_name="items")
    order_item = models.ForeignKey(OrderItem, on_delete=models.CASCADE, related_name="return_items")
    quantity = models.PositiveIntegerField(default=1)
    condition = models.CharField(max_length=16, choices=Condition.choices, default=Condition.DAMAGED)
    refund_line_total = models.DecimalField(max_digits=12, decimal_places=2, default=0)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.return_request.rma_number}: {self.quantity} x {self.order_item.sku}"
