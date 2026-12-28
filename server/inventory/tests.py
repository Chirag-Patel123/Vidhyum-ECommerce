from __future__ import annotations

from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import serializers

from catalog.models import Category, Product
from inventory.models import (
    StockAdjustment,
    StockAdjustmentLine,
    StockLevel,
    StockMovement,
    StockOutward,
    StockOutwardLine,
    StockReservation,
    StockTransfer,
    StockTransferLine,
    Warehouse,
)
from inventory.adjustments import (
    approve_adjustment,
    reject_adjustment,
    submit_adjustment,
)
from inventory.outward import (
    OutwardSerializer,
    confirm_outward,
    dispatch_order_outward,
    release_order_reservation,
    reserve_order_stock,
)
from inventory.transfers import (
    approve_transfer,
    cancel_transfer,
    dispatch_transfer,
    receive_transfer,
    resolve_transfer,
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
        from rbac.models import Role
        self.user.role, _ = Role.objects.get_or_create(slug="superadmin", defaults={"name": "Superadmin"})
        self.user.save()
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

    def test_stock_transfer_clean_multi_sku_workflow(self):
        p2 = Product.objects.create(
            sku="RDB-12V-4CH",
            name="Relay Driver Board 12V 4CH",
            category=self.category,
            price=Decimal("650.00"),
            supply_method="stocked",
        )
        sl2 = StockLevel.objects.create(product=p2, warehouse=self.wh1, quantity=20, reorder_level=2)

        t = StockTransfer.objects.create(
            transfer_date=date.today(),
            source_warehouse=self.wh1,
            destination_warehouse=self.wh2,
            reason="Replenishment",
            requested_by=self.user,
        )
        StockTransferLine.objects.create(transfer=t, product=self.product, requested_qty=4)
        StockTransferLine.objects.create(transfer=t, product=p2, requested_qty=5)

        approve_transfer(t.pk, self.user)
        # No physical stock change on approve
        self.sl.refresh_from_db()
        sl2.refresh_from_db()
        self.assertEqual(self.sl.quantity, 10)
        self.assertEqual(sl2.quantity, 20)

        dispatch_transfer(t.pk, self.user)
        t.refresh_from_db()
        self.assertEqual(t.status, StockTransfer.Status.IN_TRANSIT)
        self.sl.refresh_from_db()
        sl2.refresh_from_db()
        self.assertEqual(self.sl.quantity, 6)
        self.assertEqual(sl2.quantity, 15)
        # Cannot cancel after dispatch
        with self.assertRaises(serializers.ValidationError):
            cancel_transfer(t.pk, self.user)

        receive_transfer(t.pk, self.user)
        t.refresh_from_db()
        self.assertEqual(t.status, StockTransfer.Status.COMPLETED)
        wh2_p1 = StockLevel.objects.get(product=self.product, warehouse=self.wh2)
        wh2_p2 = StockLevel.objects.get(product=p2, warehouse=self.wh2)
        self.assertEqual(wh2_p1.quantity, 4)
        self.assertEqual(wh2_p2.quantity, 5)
        # Source and destination movements share the same transfer number
        self.assertEqual(
            StockMovement.objects.filter(
                reference=t.number, movement_type=StockMovement.Type.TRANSFER_OUT
            ).count(),
            2,
        )
        self.assertEqual(
            StockMovement.objects.filter(
                reference=t.number, movement_type=StockMovement.Type.TRANSFER_IN
            ).count(),
            2,
        )

    def test_stock_transfer_discrepancy_and_resolve(self):
        t = StockTransfer.objects.create(
            transfer_date=date.today(),
            source_warehouse=self.wh1,
            destination_warehouse=self.wh2,
            requested_by=self.user,
        )
        StockTransferLine.objects.create(transfer=t, product=self.product, requested_qty=6)
        approve_transfer(t.pk, self.user)
        dispatch_transfer(t.pk, self.user)

        receive_transfer(
            t.pk,
            self.user,
            [{"product": self.product.pk, "good_qty": 3, "damaged_qty": 2, "missing_qty": 1}],
        )
        t.refresh_from_db()
        self.assertEqual(t.status, StockTransfer.Status.RECEIVED)
        dest = StockLevel.objects.get(product=self.product, warehouse=self.wh2)
        self.assertEqual(dest.quantity, 3)
        self.assertEqual(dest.damaged_quantity, 2)

        resolve_transfer(t.pk, self.user, "Carrier claim filed for 1 missing unit")
        t.refresh_from_db()
        self.assertEqual(t.status, StockTransfer.Status.COMPLETED)

    def test_stock_adjustment_approval_and_damaged_conversion(self):
        # Decrease 10 -> 8
        adj = StockAdjustment.objects.create(
            adjustment_date=date.today(),
            warehouse=self.wh1,
            adjustment_type=StockAdjustment.Type.DECREASE,
            reason="Physical counting difference",
            created_by=self.user,
        )
        StockAdjustmentLine.objects.create(
            adjustment=adj, product=self.product, system_qty=10, actual_qty=8, difference=-2
        )
        submit_adjustment(adj.pk)
        adj.refresh_from_db()
        self.assertEqual(adj.status, StockAdjustment.Status.PENDING_APPROVAL)
        # Stock unchanged until approved
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 10)

        approve_adjustment(adj.pk, self.user)
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 8)
        self.assertEqual(
            StockMovement.objects.filter(
                reference=adj.number, movement_type=StockMovement.Type.ADJUSTMENT
            ).count(),
            1,
        )

        # Good to Damaged (8 -> 6 good, 2 -> 4 damaged)
        conv = StockAdjustment.objects.create(
            adjustment_date=date.today(),
            warehouse=self.wh1,
            adjustment_type=StockAdjustment.Type.GOOD_TO_DAMAGED,
            reason="Defective on inspection",
            created_by=self.user,
        )
        StockAdjustmentLine.objects.create(
            adjustment=conv, product=self.product, system_qty=8, actual_qty=6, difference=-2, condition_qty=2
        )
        approve_adjustment(conv.pk, self.user)
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 6)
        self.assertEqual(self.sl.damaged_quantity, 4)

        # Reject retains record without changing stock
        rej = StockAdjustment.objects.create(
            adjustment_date=date.today(),
            warehouse=self.wh1,
            adjustment_type=StockAdjustment.Type.INCREASE,
            reason="Recount needed",
            created_by=self.user,
        )
        StockAdjustmentLine.objects.create(
            adjustment=rej, product=self.product, system_qty=6, actual_qty=10, difference=4
        )
        reject_adjustment(rej.pk, self.user, "Recount did not match")
        rej.refresh_from_db()
        self.assertEqual(rej.status, StockAdjustment.Status.REJECTED)
        self.sl.refresh_from_db()
        self.assertEqual(self.sl.quantity, 6)