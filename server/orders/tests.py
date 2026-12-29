from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from catalog.models import Category, Product
from inventory.models import StockLevel, StockMovement, Warehouse
from orders.models import Coupon, Order, OrderItem, Payment, ReturnItem, ReturnRequest
from rbac.models import Permission, Role

User = get_user_model()


class EndToEndFeaturesTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Roles & permissions
        self.buyer_role, _ = Role.objects.get_or_create(slug="buyer", defaults={"name": "Buyer"})
        self.admin_role, _ = Role.objects.get_or_create(slug="superadmin", defaults={"name": "Superadmin"})
        for code in ("orders.view", "orders.manage", "inventory.view", "finance.view"):
            perm, _ = Permission.objects.get_or_create(code=code, defaults={"name": code})
            self.admin_role.permissions.add(perm)

        self.buyer = User.objects.create_user(
            email="buyer@test.com", password="Password123!", full_name="Test Buyer", role=self.buyer_role
        )
        self.admin = User.objects.create_user(
            email="admin@test.com", password="Password123!", full_name="Test Admin", role=self.admin_role
        )

        # Catalog & inventory
        self.cat = Category.objects.create(name="Contactors", slug="contactors")
        self.product = Product.objects.create(
            sku="TST-CON-01",
            name="Test Contactor",
            slug="test-contactor",
            category=self.cat,
            price=Decimal("1000.00"),
        )
        self.warehouse = Warehouse.objects.create(name="Main WH", code="MAIN")
        self.stock = StockLevel.objects.create(
            product=self.product, warehouse=self.warehouse, quantity=50, reserved_quantity=0, damaged_quantity=0
        )

        # Sample coupons
        self.c_pct = Coupon.objects.create(
            code="SAVE10",
            description="10% off above 2000 max 500",
            discount_type=Coupon.DiscountType.PERCENT,
            discount_value=Decimal("10.00"),
            min_order_amount=Decimal("2000.00"),
            max_discount_amount=Decimal("500.00"),
            is_active=True,
        )
        self.c_fixed = Coupon.objects.create(
            code="FLAT250",
            discount_type=Coupon.DiscountType.FIXED,
            discount_value=Decimal("250.00"),
            min_order_amount=Decimal("500.00"),
            is_active=True,
        )

    def _make_order(self, *, qty=3, status=Order.Status.DELIVERED, coupon_code="", discount=Decimal("0.00"), payment_method=Order.PaymentMethod.UPI):
        subtotal = self.product.price * qty
        shipping = Decimal("0.00") if subtotal > Decimal("5000.00") else Decimal("250.00")
        total = subtotal - discount + shipping
        order = Order.objects.create(
            user=self.buyer,
            customer_name="Test Buyer",
            customer_email=self.buyer.email,
            shipping_address={"street": "123 St", "city": "Mumbai", "state": "MH", "pin_code": "400001"},
            billing_address={"street": "123 St", "city": "Mumbai", "state": "MH", "pin_code": "400001"},
            subtotal=subtotal,
            coupon_code=coupon_code,
            discount_amount=discount,
            shipping_fee=shipping,
            total=total,
            payment_method=payment_method,
            payment_status=Order.PaymentStatus.PAID,
            status=status,
        )
        oi = OrderItem.objects.create(
            order=order,
            product=self.product,
            sku=self.product.sku,
            name=self.product.name,
            unit_price=self.product.price,
            quantity=qty,
            line_total=subtotal,
        )
        Payment.objects.create(order=order, method=payment_method, amount=total, status=Payment.Status.CAPTURED)
        return order, oi

    # ------------------------------------------------------------------
    # 1. Coupons tests
    # ------------------------------------------------------------------
    def test_coupons_active_filters_invalid(self):
        Coupon.objects.create(code="OFF", discount_type="fixed", discount_value=100, is_active=False)
        Coupon.objects.create(
            code="EXPIRED", discount_type="fixed", discount_value=100, end_date=timezone.now() - timedelta(days=1)
        )
        Coupon.objects.create(
            code="FUTURE", discount_type="fixed", discount_value=100, start_date=timezone.now() + timedelta(days=2)
        )
        Coupon.objects.create(
            code="MAXED", discount_type="fixed", discount_value=100, usage_limit=1, used_count=1
        )
        res = self.client.get("/api/coupons/active")
        self.assertEqual(res.status_code, 200)
        codes = {c["code"] for c in res.data["coupons"]}
        self.assertEqual(codes, {"SAVE10", "FLAT250"})

    def test_coupon_validate_rules(self):
        # Case-insensitive & capped % discount
        r = self.client.post("/api/coupons/validate", {"code": "save10", "subtotal": 8000}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["discountAmount"], 500.0)  # capped

        # Below min order
        r = self.client.post("/api/coupons/validate", {"code": "SAVE10", "subtotal": 1000}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertFalse(r.data["valid"])

        # Fixed coupon
        r = self.client.post("/api/coupons/validate", {"code": "FLAT250", "subtotal": 1000}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["discountAmount"], 250.0)

        # Unknown coupon
        r = self.client.post("/api/coupons/validate", {"code": "NOPE", "subtotal": 5000}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_order_creation_applies_and_increments_coupon(self):
        self.client.force_authenticate(self.buyer)
        payload = {
            "items": [{"productId": self.product.sku, "quantity": 3}],
            "couponCode": "SAVE10",
            "shipping": {"firstName": "A", "lastName": "B", "address": "Street 1", "city": "Mumbai", "state": "MH", "pinCode": "400001", "phone": "9999999999"},
            "billing": {"sameAsShipping": True},
            "paymentMethod": "cod",
        }
        res = self.client.post("/api/orders", payload, format="json")
        self.assertEqual(res.status_code, 201)
        order_data = res.data["order"]
        self.assertEqual(order_data["couponCode"], "SAVE10")
        self.assertEqual(order_data["discountAmount"], 300.0)
        self.assertEqual(order_data["total"], 2950.0)  # 3000 - 300 + 250 shipping
        self.c_pct.refresh_from_db()
        self.assertEqual(self.c_pct.used_count, 1)

        # Invalid coupon rejected cleanly
        payload["couponCode"] = "BADCODE"
        res2 = self.client.post("/api/orders", payload, format="json")
        self.assertEqual(res2.status_code, 400)

    # ------------------------------------------------------------------
    # 2. RFQ upload tests
    # ------------------------------------------------------------------
    def test_rfq_upload_validation_and_quote_attach(self):
        # Missing file
        r = self.client.post("/api/quotes/upload", {}, format="multipart")
        self.assertEqual(r.status_code, 400)

        # Bad extension
        bad = SimpleUploadedFile("malware.exe", b"mz", content_type="application/octet-stream")
        r = self.client.post("/api/quotes/upload", {"file": bad}, format="multipart")
        self.assertEqual(r.status_code, 400)

        # Valid PDF (mock disk write to avoid polluting repo)
        good = SimpleUploadedFile("spec.pdf", b"%PDF-1.4 test", content_type="application/pdf")
        with patch("pathlib.Path.write_bytes"), patch("pathlib.Path.mkdir"):
            r = self.client.post("/api/quotes/upload", {"file": good}, format="multipart")
        self.assertEqual(r.status_code, 201)
        url = r.data["url"]
        self.assertTrue(url.startswith("/uploads/quotes/"))

        # Submit quote with attachmentUrl
        q_res = self.client.post(
            "/api/quotes",
            {
                "name": "Buyer",
                "company": "Acme",
                "email": "buyer@test.com",
                "phone": "9999999999",
                "partNumber": self.product.sku,
                "quantity": 10,
                "attachmentUrl": url,
            },
            format="json",
        )
        self.assertEqual(q_res.status_code, 201)
        self.assertEqual(q_res.data["quote"]["attachment_url"], url)

    # ------------------------------------------------------------------
    # 3. Returns, Replacements & Refunds tests
    # ------------------------------------------------------------------
    def test_return_validation_and_pro_rata_refund(self):
        self.client.force_authenticate(self.buyer)

        # Non-delivered order rejected
        pending_order, poi = self._make_order(qty=2, status=Order.Status.CONFIRMED)
        r = self.client.post(
            "/api/returns",
            {"orderId": pending_order.order_number, "items": [{"orderItemId": poi.id, "quantity": 1}]},
            format="json",
        )
        self.assertEqual(r.status_code, 400)

        # Delivered order with coupon discount (3000 subtotal, 300 discount => 900 per unit net)
        order, oi = self._make_order(qty=3, status=Order.Status.DELIVERED, coupon_code="SAVE10", discount=Decimal("300.00"))

        # Exceeds ordered qty rejected
        r = self.client.post(
            "/api/returns",
            {"orderId": order.order_number, "items": [{"orderItemId": oi.id, "quantity": 5}]},
            format="json",
        )
        self.assertEqual(r.status_code, 400)

        # Valid partial return of 2 units (damaged)
        r = self.client.post(
            "/api/returns",
            {
                "orderId": order.order_number,
                "requestType": "return_refund",
                "reason": "damaged",
                "items": [{"orderItemId": oi.id, "quantity": 2, "condition": "damaged"}],
            },
            format="json",
        )
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["returnRequest"]["refundAmount"], 1800.0)
        rma_num = r.data["returnRequest"]["rmaNumber"]

        # Requesting 2 more exceeds remaining 1 unit
        r2 = self.client.post(
            "/api/returns",
            {"orderId": order.order_number, "items": [{"orderItemId": oi.id, "quantity": 2}]},
            format="json",
        )
        self.assertEqual(r2.status_code, 400)

        # Cancel works while requested
        c_res = self.client.post(f"/api/returns/{rma_num}/cancel")
        self.assertEqual(c_res.status_code, 200)
        self.assertEqual(c_res.data["returnRequest"]["status"], "cancelled")

    def test_admin_return_restock_damaged_and_unopened_plus_refunds(self):
        # Damaged return
        order, oi = self._make_order(qty=3, status=Order.Status.DELIVERED)
        self.client.force_authenticate(self.buyer)
        r = self.client.post(
            "/api/returns",
            {
                "orderId": order.order_number,
                "requestType": "return_refund",
                "reason": "damaged",
                "items": [{"orderItemId": oi.id, "quantity": 1, "condition": "damaged"}],
            },
            format="json",
        )
        rma_dmg_id = r.data["returnRequest"]["id"]

        # Unopened return
        r2 = self.client.post(
            "/api/returns",
            {
                "orderId": order.order_number,
                "requestType": "return_refund",
                "reason": "not_as_described",
                "items": [{"orderItemId": oi.id, "quantity": 2, "condition": "unopened"}],
            },
            format="json",
        )
        rma_good_id = r2.data["returnRequest"]["id"]

        # Admin reviews & updates status with restock=True
        self.client.force_authenticate(self.admin)

        # Reject without note fails
        bad_rej = self.client.patch(f"/api/v1/orders/returns/{rma_dmg_id}/review/", {"decision": "reject", "note": ""}, format="json")
        self.assertEqual(bad_rej.status_code, 400)

        # Approve damaged RMA
        app = self.client.patch(f"/api/v1/orders/returns/{rma_dmg_id}/review/", {"decision": "approve", "note": "Verified"}, format="json")
        self.assertEqual(app.status_code, 200)
        self.assertEqual(app.data["status"], "approved")

        # Restock DAMAGED item (must NOT crash with stock_movement_not_zero!)
        st_dmg = self.client.patch(
            f"/api/v1/orders/returns/{rma_dmg_id}/status/",
            {"status": "received", "restock": True},
            format="json",
        )
        self.assertEqual(st_dmg.status_code, 200)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 50)  # unchanged sellable
        self.assertEqual(self.stock.damaged_quantity, 1)  # quarantined
        self.assertTrue(st_dmg.data["restocked"])

        # Idempotent restock check (calling again does NOT increment damaged_quantity)
        st_dmg2 = self.client.patch(
            f"/api/v1/orders/returns/{rma_dmg_id}/status/",
            {"status": "inspected", "restock": True},
            format="json",
        )
        self.assertEqual(st_dmg2.status_code, 200)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.damaged_quantity, 1)

        # Restock UNOPENED item -> increments sellable qty + creates StockMovement
        st_good = self.client.patch(
            f"/api/v1/orders/returns/{rma_good_id}/status/",
            {"status": "received", "restock": True},
            format="json",
        )
        self.assertEqual(st_good.status_code, 200)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 52)
        self.assertTrue(StockMovement.objects.filter(product=self.product, quantity_change=2).exists())

        # Partial refund -> partially_refunded + credit note
        ref1 = self.client.post(
            f"/api/v1/orders/returns/{rma_dmg_id}/refund/",
            {"refundAmount": 1000, "refundMethod": "upi", "refundReference": "UTR123"},
            format="json",
        )
        self.assertEqual(ref1.status_code, 200)
        self.assertTrue(ref1.data["credit_note_number"].startswith("CN-"))
        order.refresh_from_db()
        self.assertEqual(order.payment_status, Order.PaymentStatus.PARTIALLY_REFUNDED)

        # Refund > order.total rejected
        bad_ref = self.client.post(
            f"/api/v1/orders/returns/{rma_good_id}/refund/",
            {"refundAmount": 99999, "refundMethod": "upi"},
            format="json",
        )
        self.assertEqual(bad_ref.status_code, 400)

        # Second refund covering remaining balance -> refunded
        remaining = float(order.total) - 1000.0
        ref2 = self.client.post(
            f"/api/v1/orders/returns/{rma_good_id}/refund/",
            {"refundAmount": remaining, "refundMethod": "original_payment", "refundReference": "rfnd_123"},
            format="json",
        )
        self.assertEqual(ref2.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.payment_status, Order.PaymentStatus.REFUNDED)

    def test_return_evidence_upload_validation(self):
        self.client.force_authenticate(self.buyer)
        bad = SimpleUploadedFile("bad.exe", b"mz", content_type="application/octet-stream")
        self.assertEqual(self.client.post("/api/returns/upload", {"file": bad}, format="multipart").status_code, 400)

        good = SimpleUploadedFile("photo.png", b"\x89PNG", content_type="image/png")
        with patch("pathlib.Path.write_bytes"), patch("pathlib.Path.mkdir"):
            res = self.client.post("/api/returns/upload", {"file": good}, format="multipart")
        self.assertEqual(res.status_code, 201)
        self.assertTrue(res.data["url"].startswith("/uploads/returns/"))
