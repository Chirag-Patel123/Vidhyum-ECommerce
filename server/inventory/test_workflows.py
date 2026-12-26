from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from catalog.models import Category, Product
from inventory.models import *
from rbac.models import Role

class Flow(TestCase):
    def client_for(self, email, role, wh=None):
        u = get_user_model().objects.create_user(email=email, password="Password123!", full_name=email)
        u.role = Role.objects.get(slug=role); u.save()
        if wh: WarehouseStaff.objects.create(user=u, warehouse=wh)
        c = APIClient(); c.force_authenticate(u); return c

    def test_flow(self):
        from django.core.management import call_command
        a = Warehouse.objects.create(name="A", code="A"); b = Warehouse.objects.create(name="B", code="B")
        for slug in ("warehouse-manager", "admin"):
            r, _ = Role.objects.get_or_create(slug=slug, defaults={"name": slug})
            from rbac.models import Permission
            for code in ("inventory.view", "inventory.manage", "inventory.approve"):
                r.permissions.add(Permission.objects.get_or_create(code=code, defaults={"name": code, "module": "inventory"})[0])
        s, _ = Role.objects.get_or_create(slug="staff", defaults={"name": "staff"})
        s.permissions.add(*Permission.objects.filter(code__in=["inventory.view", "inventory.manage"]))
        p = Product.objects.create(sku="X", name="X", category=Category.objects.create(name="c", slug="c"), price=1, supply_method="stocked")
        StockLevel.objects.create(product=p, warehouse=a, quantity=100)
        sa, sb, m = self.client_for("a@t.co", "staff", a), self.client_for("b@t.co", "staff", b), self.client_for("m@t.co", "admin")
        base = "/api/v1/inventory/"
        def post(c, url, body=None): return c.post(base + url, body or {}, format="json")
        r = post(sa, "transfers/", {"source": a.id, "destination": b.id, "lines": [{"product_id": p.id, "quantity": 30}]})
        self.assertEqual(r.status_code, 201, r.content); t = f"transfers/{r.data['id']}/"
        self.assertEqual(post(sa, t + "approve/").status_code, 403)
        self.assertEqual(post(m, t + "approve/").status_code, 200)
        self.assertEqual(post(sb, t + "dispatch/").status_code, 403)
        self.assertEqual(post(sa, t + "dispatch/", {"lines": [{"product_id": p.id, "quantity": 25}]}).status_code, 200)
        r = post(sb, t + "receive/", {"lines": [{"product_id": p.id, "good": 22, "damaged": 2}]})
        self.assertEqual(r.data["status"], "discrepancy")
        r = post(m, t + "resolve/", {"lines": [{"product_id": p.id, "write_off": 1}]})
        self.assertEqual(r.data["status"], "completed")
        x = StockLevel.objects.get(product=p, warehouse=b); self.assertEqual((x.quantity, x.damaged_quantity), (22, 2))
        r = post(sa, "adjustments/", {"warehouse": a.id, "reason": "count", "lines": [{"product_id": p.id, "actual_quantity": 73}]})
        self.assertEqual(r.status_code, 201, r.content)
        StockLevel.objects.filter(warehouse=a).update(quantity=70)  # stock changed meanwhile
        self.assertEqual(post(m, f"adjustments/{r.data['id']}/approve/").status_code, 200)
        self.assertEqual(StockLevel.objects.get(warehouse=a).quantity, 68)

    def test_superadmin_approves_own_request(self):
        a = Warehouse.objects.create(name="A", code="A"); b = Warehouse.objects.create(name="B", code="B")
        role, _ = Role.objects.get_or_create(slug="superadmin", defaults={"name": "Superadmin"})
        from rbac.models import Permission
        for code in ("inventory.view", "inventory.manage"):
            role.permissions.add(Permission.objects.get_or_create(code=code, defaults={"name": code, "module": "inventory"})[0])
        role.permissions.remove(*role.permissions.filter(code="inventory.approve"))
        p = Product.objects.create(sku="Y", name="Y", category=Category.objects.create(name="d", slug="d"), price=1, supply_method="stocked")
        StockLevel.objects.create(product=p, warehouse=a, quantity=5)
        c = self.client_for("s@t.co", "superadmin")
        r = c.post("/api/v1/inventory/transfers/", {"source": a.id, "destination": b.id, "lines": [{"product_id": p.id, "quantity": 2}]}, format="json")
        r = c.post(f"/api/v1/inventory/transfers/{r.data['id']}/approve/", {}, format="json")
        self.assertEqual(r.data["status"], "approved")