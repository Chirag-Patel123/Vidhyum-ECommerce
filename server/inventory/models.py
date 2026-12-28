"""Warehouses, stock, suppliers and raw materials.

Two ideas to remember:
  * `StockLevel`   = how many units of a product are in a warehouse *right now*.
  * `StockMovement`= an append-only history of every change to that number.
Code should change stock by writing a StockMovement and updating the
StockLevel in the same transaction, never by editing the number silently.
"""
from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from core.models import TimeStampedModel


# --------------------------------------------------------------------------
# Warehouses & finished-goods stock
# --------------------------------------------------------------------------
class Warehouse(TimeStampedModel):
    name = models.CharField(max_length=120, unique=True)
    code = models.CharField(max_length=20, unique=True)
    address = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)

    class Type(models.TextChoices):
        OWN = "own", "SCAD Warehouse"
        PARTNER = "partner", "Partner Warehouse"

    warehouse_type = models.CharField(max_length=20, choices=Type.choices, default=Type.OWN)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class StockLevel(TimeStampedModel):
    """Units of one product in one warehouse."""

    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="stock_levels")
    damaged_quantity = models.PositiveIntegerField(default=0)  # never sold
    # Optional place inside the warehouse.
    rack = models.CharField(max_length=40, blank=True, default="")
    shelf = models.CharField(max_length=40, blank=True, default="")
    bin = models.CharField(max_length=40, blank=True, default="")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="stock_levels")
    quantity = models.PositiveIntegerField(default=0, help_text="Physically on the shelf.")
    reserved_quantity = models.PositiveIntegerField(default=0, help_text="Promised to open orders.")
    reorder_level = models.PositiveIntegerField(default=0, help_text="Alert when stock falls to this.")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["product", "warehouse"], name="uniq_stock_product_warehouse"),
            models.CheckConstraint(
                condition=Q(reserved_quantity__lte=F("quantity")),
                name="stock_reserved_lte_quantity",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.product.sku} @ {self.warehouse.code}: {self.quantity}"

    @property
    def available_quantity(self) -> int:
        return self.quantity - self.reserved_quantity

    @property
    def needs_reorder(self) -> bool:
        return self.available_quantity <= self.reorder_level


class StockMovement(models.Model):
    """Append-only ledger of stock changes. Never edit or delete rows."""

    class Type(models.TextChoices):
        RECEIPT = "receipt", "Goods received"
        ORDER_DEDUCTION = "order_deduction", "Deducted for order"
        ORDER_RESTORE = "order_restore", "Restored from cancelled order"
        ADJUSTMENT = "adjustment", "Manual adjustment"
        TRANSFER_OUT = "transfer_out", "Sent to another warehouse"
        TRANSFER_IN = "transfer_in", "Received from another warehouse"
        MANUFACTURING_ISSUE = "manufacturing_issue", "Manufacturing issue"
        SUPPLIER_RETURN = "supplier_return", "Returned to supplier"
        WRITE_OFF = "write_off", "Stock write-off"
        DAMAGED_CONVERSION = "damaged_conversion", "Damaged stock conversion"

    product = models.ForeignKey("catalog.Product", on_delete=models.PROTECT, related_name="stock_movements")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="stock_movements")
    movement_type = models.CharField(max_length=24, choices=Type.choices, db_index=True)
    quantity_change = models.IntegerField(help_text="Positive adds stock, negative removes it.")
    balance_after = models.PositiveIntegerField(help_text="Stock level after this movement.")
    reference = models.CharField(max_length=64, blank=True, default="", help_text="e.g. the order number.")
    note = models.CharField(max_length=255, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=~Q(quantity_change=0), name="stock_movement_not_zero"),
        ]

    def __str__(self) -> str:
        return f"{self.product.sku} {self.quantity_change:+d} ({self.movement_type})"


# --------------------------------------------------------------------------
# Suppliers & raw materials
# --------------------------------------------------------------------------
class Supplier(TimeStampedModel):
    class Type(models.TextChoices):
        COMPANY = "company", "Company"
        INDIVIDUAL = "individual", "Individual"

    name = models.CharField(max_length=200, unique=True)
    supplier_type = models.CharField(max_length=20, choices=Type.choices, default=Type.COMPANY)
    group = models.CharField(max_length=100, blank=True, default="")
    contact_person = models.CharField(max_length=150, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=30, blank=True, default="")
    gstin = models.CharField("GSTIN", max_length=15, blank=True, default="")
    address = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Material(TimeStampedModel):
    """Raw material or consumable used to build products."""

    class Kind(models.TextChoices):
        RAW_MATERIAL = "raw_material", "Raw material"
        COMPONENT = "component", "Component"
        CONSUMABLE = "consumable", "Consumable"

    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=200)
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.RAW_MATERIAL)
    unit = models.CharField(max_length=20, default="Nos")
    unit_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    reorder_level = models.DecimalField(max_digits=12, decimal_places=3, default=0)
    preferred_supplier = models.ForeignKey(
        Supplier, null=True, blank=True, on_delete=models.SET_NULL, related_name="materials"
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["code"]

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class MaterialStock(TimeStampedModel):
    """Quantity of one material in one warehouse."""

    material = models.ForeignKey(Material, on_delete=models.CASCADE, related_name="stock")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="material_stock")
    quantity = models.DecimalField(max_digits=14, decimal_places=3, default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["material", "warehouse"], name="uniq_material_stock_per_warehouse"),
            models.CheckConstraint(condition=Q(quantity__gte=0), name="material_stock_not_negative"),
        ]

    def __str__(self) -> str:
        return f"{self.material.code} @ {self.warehouse.code}: {self.quantity}"


class BillOfMaterialItem(TimeStampedModel):
    """One line of a product's recipe: 'to build 1 unit we need N of this material'."""

    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="bom_items")
    material = models.ForeignKey(Material, on_delete=models.PROTECT, related_name="bom_items")
    quantity_required = models.DecimalField(max_digits=12, decimal_places=3)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["product", "material"], name="uniq_bom_product_material"),
            models.CheckConstraint(condition=Q(quantity_required__gt=0), name="bom_quantity_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.product.sku} needs {self.quantity_required} x {self.material.code}"


class MaterialRequest(TimeStampedModel):
    """A request to buy materials (procurement)."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SUBMITTED = "submitted", "Submitted"
        APPROVED = "approved", "Approved"
        ORDERED = "ordered", "Ordered"
        RECEIVED = "received", "Received"
        CANCELLED = "cancelled", "Cancelled"

    request_number = models.CharField(max_length=32, unique=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True)
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="material_requests"
    )
    required_by = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.request_number


class MaterialRequestItem(models.Model):
    request = models.ForeignKey(MaterialRequest, on_delete=models.CASCADE, related_name="items")
    material = models.ForeignKey(Material, on_delete=models.PROTECT, related_name="request_items")
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    supplier = models.ForeignKey(Supplier, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["request", "material"], name="uniq_request_material"),
            models.CheckConstraint(condition=Q(quantity__gt=0), name="request_item_quantity_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} x {self.material.code}"


class StockInward(TimeStampedModel):
    """A receipt of stock. Stock changes only when it is confirmed."""

    class Type(models.TextChoices):
        MANUFACTURING = "manufacturing", "Manufacturing Completed"
        PURCHASE = "purchase", "Supplier Purchase"
        TRANSFER = "transfer", "Partner Warehouse Receipt"
        RETURN = "return", "Customer Return"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        CONFIRMED = "confirmed", "Confirmed"

    inward_date = models.DateField()
    inward_type = models.CharField(max_length=20, choices=Type.choices)
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="inwards")
    source_warehouse = models.ForeignKey(Warehouse, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    reference = models.CharField(max_length=64, blank=True, default="")
    remarks = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    received_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    confirmed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["-id"]

    @property
    def number(self) -> str:
        return f"INW-{self.pk:05d}"


class StockInwardLine(models.Model):
    inward = models.ForeignKey(StockInward, on_delete=models.CASCADE, related_name="lines")
    product = models.ForeignKey("catalog.Product", on_delete=models.PROTECT, related_name="+")
    received = models.PositiveIntegerField()
    accepted = models.PositiveIntegerField()
    rejected = models.PositiveIntegerField(default=0)


class StockReservation(TimeStampedModel):
    """Temporarily allocates stocked units to a confirmed/open customer order."""

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        RELEASED = "released", "Released"
        CONSUMED = "consumed", "Consumed"

    order = models.ForeignKey("orders.Order", on_delete=models.CASCADE, related_name="stock_reservations")
    product = models.ForeignKey("catalog.Product", on_delete=models.PROTECT, related_name="stock_reservations")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="stock_reservations")
    quantity = models.PositiveIntegerField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    released_at = models.DateTimeField(null=True, blank=True)
    consumed_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="stock_reservation_qty_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.order.order_number}: {self.product.sku} x{self.quantity} ({self.status})"


class StockOutward(TimeStampedModel):
    """An issue or dispatch of stock. Physical stock decreases when confirmed."""

    class Type(models.TextChoices):
        CUSTOMER_ORDER = "customer_order", "Customer Order"
        MANUFACTURING = "manufacturing", "Manufacturing Issue"
        TRANSFER = "transfer", "Warehouse Transfer"
        SUPPLIER_RETURN = "supplier_return", "Supplier Return"
        WRITE_OFF = "write_off", "Stock Write-off"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        CONFIRMED = "confirmed", "Confirmed"

    outward_date = models.DateField()
    outward_type = models.CharField(max_length=24, choices=Type.choices)
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="outwards")
    destination_warehouse = models.ForeignKey(
        Warehouse, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    order = models.ForeignKey(
        "orders.Order", null=True, blank=True, on_delete=models.SET_NULL, related_name="stock_outwards"
    )
    reference = models.CharField(max_length=64, blank=True, default="")
    remarks = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        ordering = ["-id"]

    @property
    def number(self) -> str:
        return f"OUT-{self.pk:05d}"

    def __str__(self) -> str:
        return f"{self.number} ({self.outward_type})"


class StockOutwardLine(models.Model):
    outward = models.ForeignKey(StockOutward, on_delete=models.CASCADE, related_name="lines")
    product = models.ForeignKey("catalog.Product", on_delete=models.PROTECT, related_name="+")
    quantity = models.PositiveIntegerField()

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="stock_outward_line_qty_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.product.sku} x{self.quantity}"


class StockTransfer(TimeStampedModel):
    """Multi-SKU warehouse-to-warehouse transfer with 5-stage workflow."""

    class Status(models.TextChoices):
        REQUESTED = "requested", "Requested"
        APPROVED = "approved", "Approved"
        IN_TRANSIT = "in_transit", "In Transit"
        RECEIVED = "received", "Received (Discrepancy)"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    transfer_date = models.DateField()
    source_warehouse = models.ForeignKey(
        Warehouse, on_delete=models.PROTECT, related_name="outgoing_transfers"
    )
    destination_warehouse = models.ForeignKey(
        Warehouse, on_delete=models.PROTECT, related_name="incoming_transfers"
    )
    reason = models.CharField(max_length=160, blank=True, default="")
    remarks = models.CharField(max_length=255, blank=True, default="")
    resolution_note = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.REQUESTED, db_index=True
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    dispatched_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    dispatched_at = models.DateTimeField(null=True, blank=True)
    received_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]

    @property
    def number(self) -> str:
        return f"TRF-{self.pk:05d}"

    def __str__(self) -> str:
        return f"{self.number} ({self.source_warehouse.code} -> {self.destination_warehouse.code})"


class StockTransferLine(models.Model):
    transfer = models.ForeignKey(StockTransfer, on_delete=models.CASCADE, related_name="lines")
    product = models.ForeignKey("catalog.Product", on_delete=models.PROTECT, related_name="+")
    requested_qty = models.PositiveIntegerField()
    dispatched_qty = models.PositiveIntegerField(default=0)
    good_qty = models.PositiveIntegerField(default=0)
    damaged_qty = models.PositiveIntegerField(default=0)
    missing_qty = models.PositiveIntegerField(default=0)
    remarks = models.CharField(max_length=200, blank=True, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["transfer", "product"], name="uniq_transfer_product"
            ),
            models.CheckConstraint(
                condition=Q(requested_qty__gt=0), name="stock_transfer_line_qty_positive"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.transfer.number}: {self.product.sku} x{self.requested_qty}"


class StockAdjustment(TimeStampedModel):
    """Warehouse stock adjustment with approval workflow (Draft -> Pending -> Approved/Rejected)."""

    class Type(models.TextChoices):
        INCREASE = "increase", "Increase Stock"
        DECREASE = "decrease", "Decrease Stock"
        GOOD_TO_DAMAGED = "good_to_damaged", "Good to Damaged"
        DAMAGED_TO_GOOD = "damaged_to_good", "Damaged to Good"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PENDING_APPROVAL = "pending_approval", "Pending Approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    adjustment_date = models.DateField()
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="adjustments")
    adjustment_type = models.CharField(max_length=24, choices=Type.choices)
    reason = models.CharField(max_length=160)
    remarks = models.CharField(max_length=255, blank=True, default="")
    rejection_note = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]

    @property
    def number(self) -> str:
        return f"ADJ-{self.pk:05d}"

    def __str__(self) -> str:
        return f"{self.number} ({self.adjustment_type})"


class StockAdjustmentLine(models.Model):
    adjustment = models.ForeignKey(StockAdjustment, on_delete=models.CASCADE, related_name="lines")
    product = models.ForeignKey("catalog.Product", on_delete=models.PROTECT, related_name="+")
    system_qty = models.PositiveIntegerField(default=0)
    actual_qty = models.PositiveIntegerField(default=0)
    difference = models.IntegerField(default=0)
    condition_qty = models.PositiveIntegerField(
        default=0, help_text="Units converted between Good and Damaged."
    )
    remarks = models.CharField(max_length=200, blank=True, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["adjustment", "product"], name="uniq_adjustment_product"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.adjustment.number}: {self.product.sku}"


class WarehouseStaff(models.Model):
    """The one warehouse a staff member works for."""
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="warehouse_staff")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.CASCADE, related_name="staff")