from __future__ import annotations

from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import serializers

from catalog.models import Category, Product
from inventory.models import (
    StockLevel,
    StockMovement,
    StockOutward,
    StockOutwardLine,
    StockReservation,
    Warehouse,
)
from inventory.outward import (
    OutwardSerializer,
    confirm_outward,
    dispatch_order_outward,
    release_order_reservation,
    reserve_order_stock,
)
from inventory.views import _serialize_stock_level
from orders.models import Order

User = get_user_model()


class StockOutwardAndReservationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="warehouse@test.local",
            password="Password123!",
            full_name="Warehouse Tester",
        )
        self.category = Category.objects.create(name="PCBs", slug="pcbs")
        self.product = Product.objects.create(
            sku="RDB-5V-2CH",
            name="Relay Driver Board 5V 2CH",
            category=self.category,
            price=Decimal("450.00"),
            supply_method="stocked",
        )
        self.wh1 = Warehouse.objects.create(name="Main Warehouse", code="WH1", is_active=True)
        self.wh2 = Warehouse.objects.create(name="Secondary Warehouse", code="WH2", is_active=True)
        self.sl = StockLevel.objects.create(
            product=self.product,
            warehouse=self.wh1,
            quantity=10,
            reserved_quantity=0,
            damaged_quantity=2,
            reorder_level=2,
        )

    def _make_order(self, number: str) -> Order:
        return Order.objects.create(
            order_number=number,
            user=self.user,
            customer_name="Test Buyer",
            customer_email="buyer@test.local",
            shipping_address={"line1": "Test St", "city": "Mumbai", "pincode": "400001"},
            billing_address={"line1": "Test St", "city": "Mumbai", "pincode": "400001"},
            subtotal=Decimal("2250.00"),
            total=Decimal("2250.00"),
        )

    def test_stock_overview_serializer_fields(self):
        data = _serialize_stock_level(self.sl)
        self.assertEqual(data["quantity"], 10)
        self.assertEqual(data["reserved_quantity"], 0)
        self.assertEqual(data["available_quantity"], 10)
        self.assertEqual(data["damaged_quantity"], 2)
        self.assertIn("family_name", data)
        self.assertIn("variant_label", data)

    def test_reserve_rejects_partial_fulfilment(self):
        order = self._make_order("VDH-TEST-OVER")
        err = reserve_order_stock(
            order,
            [(self.product, 11, Decimal("450.00"), Decimal("4950.00"), "")],
            self.wh1,
            user=self.user,
        )
        self.assertIsNotNone(err)
        self.assertIn("Partial fulfilment is not allowed", err)
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.reserved_quantity, 0)
        self.assertEqual(self.sl.quantity, 10)

    def test_reserve_and_release_on_cancel_idempotent(self):
        order = self._make_order("VDH-TEST-CANCEL")
        err = reserve_order_stock(
            order,
            [(self.product, 5, Decimal("450.00"), Decimal("2250.00"), "")],
            self.wh1,
            user=self.user,
        )
        self.assertIsNone(err)
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 10)
        self.assertEqual(self.sl.reserved_quantity, 5)
        self.assertEqual(self.sl.available_quantity, 5)

        released = release_order_reservation(order, user=self.user, note="Cancelled")
        self.assertEqual(released, 5)
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 10)
        self.assertEqual(self.sl.reserved_quantity, 0)
        self.assertEqual(
            StockReservation.objects.get(order=order).status, StockReservation.Status.RELEASED
        )

        # Second call is a no-op
        self.assertEqual(release_order_reservation(order, user=self.user, note="Again"), 0)

    def test_reserve_and_dispatch_auto_outward_idempotent(self):
        order = self._make_order("VDH-TEST-DISP")
        err = reserve_order_stock(
            order,
            [(self.product, 4, Decimal("450.00"), Decimal("1800.00"), "")],
            self.wh1,
            user=self.user,
        )
        self.assertIsNone(err)

        outward = dispatch_order_outward(order, user=self.user)
        self.assertIsNotNone(outward)
        self.assertEqual(outward.outward_type, StockOutward.Type.CUSTOMER_ORDER)
        self.assertEqual(outward.status, StockOutward.Status.CONFIRMED)
        self.assertEqual(outward.lines.count(), 1)
        self.assertEqual(outward.lines.first().quantity, 4)

        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 6)
        self.assertEqual(self.sl.reserved_quantity, 0)
        self.assertEqual(self.sl.available_quantity, 6)
        self.assertEqual(
            StockReservation.objects.get(order=order).status, StockReservation.Status.CONSUMED
        )
        self.assertEqual(
            StockMovement.objects.filter(
                reference=outward.number, movement_type=StockMovement.Type.ORDER_DEDUCTION
            ).count(),
            1,
        )

        # Calling dispatch again must be idempotent
        same = dispatch_order_outward(order, user=self.user)
        self.assertEqual(same.pk, outward.pk)
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 6)

    def test_manual_outward_customer_order_blocked(self):
        s = OutwardSerializer(
            data={
                "outward_date": str(date.today()),
                "outward_type": "customer_order",
                "warehouse": self.wh1.pk,
                "lines": [{"product": self.product.pk, "quantity": 1}],
            }
        )
        self.assertFalse(s.is_valid())
        self.assertIn("outward_type", s.errors)

    def test_manual_outward_transfer_and_write_off(self):
        transfer = StockOutward.objects.create(
            outward_date=date.today(),
            outward_type=StockOutward.Type.TRANSFER,
            warehouse=self.wh1,
            destination_warehouse=self.wh2,
            issued_by=self.user,
        )
        StockOutwardLine.objects.create(outward=transfer, product=self.product, quantity=3)
        confirm_outward(transfer.pk, self.user)

        self.sl.refresh_from_db()
        wh2_sl = StockLevel.objects.get(product=self.product, warehouse=self.wh2)
        self.assertEqual(self.sl.quantity, 7)
        self.assertEqual(wh2_sl.quantity, 3)

        write_off = StockOutward.objects.create(
            outward_date=date.today(),
            outward_type=StockOutward.Type.WRITE_OFF,
            warehouse=self.wh1,
            issued_by=self.user,
        )
        StockOutwardLine.objects.create(outward=write_off, product=self.product, quantity=2)
        confirm_outward(write_off.pk, self.user)
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 5)

        # Exceeding available stock fails
        bad = StockOutward.objects.create(
            outward_date=date.today(),
            outward_type=StockOutward.Type.MANUFACTURING,
            warehouse=self.wh1,
            issued_by=self.user,
        )
        StockOutwardLine.objects.create(outward=bad, product=self.product, quantity=99)
        with self.assertRaises(serializers.ValidationError):
            confirm_outward(bad.pk, self.user)
