import hashlib
import hmac
import os
from decimal import Decimal
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from rest_framework.test import APITestCase

from catalog.models import Attribute, AttributeValue, Brand, Category, Product, ProductFamily
from orders.models import Order, Payment
from rbac.models import Role
from shop.models import QuoteRequest

SECRET = "test_secret"


@patch.dict(os.environ, {"RAZORPAY_KEY_SECRET": SECRET})
class RazorpayVerifyTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="buyer@example.com", email="buyer@example.com", password="x-Test-12345"
        )
        self.client.force_authenticate(self.user)

    def make_order(self, number, rzp_order_id, total):
        order = Order.objects.create(
            order_number=number,
            user=self.user,
            shipping_address={"city": "Mumbai"},
            billing_address={"city": "Mumbai"},
            subtotal=Decimal(total),
            total=Decimal(total),
            payment_method=Order.PaymentMethod.RAZORPAY,
        )
        Payment.objects.create(
            order=order, method=order.payment_method, amount=order.total, gateway_order_id=rzp_order_id
        )
        return order

    def pay(self, order, rzp_order_id, payment_id):
        signature = hmac.new(SECRET.encode(), f"{rzp_order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
        return self.client.post(
            f"/api/orders/{order.order_number}/pay",
            {"razorpay_order_id": rzp_order_id, "razorpay_payment_id": payment_id, "razorpay_signature": signature},
            format="json",
        )

    def test_correct_payment_is_accepted_and_repeat_is_harmless(self):
        order = self.make_order("T-1", "order_A", "100")
        self.assertEqual(self.pay(order, "order_A", "pay_1").status_code, 200)
        self.assertEqual(self.pay(order, "order_A", "pay_1").status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(order.status_history.count(), 1)

    def test_proof_from_cheap_order_cannot_pay_costly_order(self):
        cheap = self.make_order("T-1", "order_A", "100")
        costly = self.make_order("T-2", "order_B", "90000")
        self.assertEqual(self.pay(costly, "order_A", "pay_1").status_code, 400)
        costly.refresh_from_db()
        self.assertNotEqual(costly.payment_status, Order.PaymentStatus.PAID)


class VariantStorefrontTests(APITestCase):
    def test_product_list_sends_attributes(self):
        family = ProductFamily.objects.create(name="C-Curve MCB")
        poles = Attribute.objects.create(name="Poles")
        product = Product.objects.create(
            sku="M-1", name="MCB", price=Decimal("100"), family=family,
            brand=Brand.objects.create(name="Acme"), category=Category.objects.create(name="MCB"),
        )
        product.attribute_values.add(AttributeValue.objects.create(attribute=poles, value="1P"))
        row = self.client.get("/api/products").data["products"][0]
        self.assertEqual(row["familyId"], family.id)
        self.assertEqual(row["attributes"], {"Poles": "1P"})


class AdminQuoteAccessTests(APITestCase):
    def setUp(self):
        call_command("seed_rbac", verbosity=0, stdout=StringIO())
        self.quote = QuoteRequest.objects.create(
            name="A", company="B", email="a@example.com", phone="1", part_number="P1", quantity=5
        )
        self.url = f"/api/admin/quotes/{self.quote.pk}"

    def login(self, role_slug):
        role = Role.objects.get(slug=role_slug) if role_slug else None
        email = f"{role_slug or 'norole'}@test.com"
        user = get_user_model().objects.create_user(
            username=email, email=email, password="x-Test-12345", role=role
        )
        self.client.force_authenticate(user)

    def assert_blocked(self):
        self.assertEqual(self.client.get("/api/admin/quotes").status_code, 403)
        self.assertEqual(self.client.patch(self.url, {"decision": "approve"}, format="json").status_code, 403)
        self.assertEqual(self.client.patch(self.url, {"decision": "reject"}, format="json").status_code, 403)
        self.assertEqual(self.client.post(self.url).status_code, 403)
        self.quote.refresh_from_db()
        self.assertEqual(self.quote.internal_notes or "", "")

    def test_buyer_is_blocked(self):
        self.login("buyer")
        self.assert_blocked()

    def test_user_without_role_is_blocked(self):
        self.login(None)
        self.assert_blocked()

    def test_staff_can_list_and_reject(self):
        self.login("staff")
        self.assertEqual(self.client.get("/api/admin/quotes").status_code, 200)
        res = self.client.patch(self.url, {"decision": "reject", "reason": "no stock"}, format="json")
        self.assertEqual(res.status_code, 200)