from django.contrib.auth import get_user_model
from django.core.management import call_command
from rest_framework.test import APITestCase

from catalog.models import Brand, Category, Product
from rbac.models import Role


class VariantTests(APITestCase):
    def setUp(self):
        call_command("seed_rbac", verbosity=0)
        user = get_user_model().objects.create_superuser(
            username="variant-test@example.com", email="variant-test@example.com", password="x-Test-12345"
        )
        user.role = Role.objects.get(slug="superadmin")
        user.save()
        self.client.force_authenticate(user)
        self.brand = Brand.objects.create(name="Acme")
        self.category = Category.objects.create(name="MCB")

    def post(self, path, body):
        return self.client.post(f"/api/v1/catalog/{path}/", body, format="json")

    def product(self, sku, family, values):
        return self.post("products", {
            "sku": sku, "name": "MCB", "brand": self.brand.id, "category": self.category.id,
            "price": "100", "family": family, "attribute_values": values,
        })

    def test_variants(self):
        poles = self.post("attributes", {"name": "Poles"}).data["id"]
        one = self.post("attribute-values", {"attribute": poles, "value": "1P"}).data["id"]
        two = self.post("attribute-values", {"attribute": poles, "value": "2P"}).data["id"]
        family = self.post("families", {"name": "C-Curve MCB"}).data["id"]

        first = self.product("M-1", family, [one])
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(first.data["variant_label"], "Poles: 1P")
        self.assertEqual(self.product("M-2", family, [two]).status_code, 201)
        self.assertEqual(self.product("M-3", family, [one]).status_code, 400)  # same combination
        self.assertEqual(self.product("M-4", family, [one, two]).status_code, 400)  # two values
        self.assertEqual(self.product("M-5", family, []).status_code, 400)  # no value

        # editing a variant without changing its values is allowed
        url = f"/api/v1/catalog/products/{Product.objects.get(sku='M-1').id}/"
        self.assertEqual(self.client.patch(url, {"price": "120"}, format="json").status_code, 200)