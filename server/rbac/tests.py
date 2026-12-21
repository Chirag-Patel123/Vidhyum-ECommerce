from __future__ import annotations

from django.core.management import call_command
from rest_framework import status
from rest_framework.test import APITestCase, APIRequestFactory

from accounts.models import User
from rbac.constants import SYSTEM_PERMISSIONS, SYSTEM_ROLES
from rbac.models import AuditLog, Role
from rbac.permissions import HasPermission, IsAdminRole, IsSelfOrHasPermission


class RBACAndAuditAPITests(APITestCase):
    """Tests for 7 system roles, 18 permissions, custom role CRUD, and audit logs."""

    @classmethod
    def setUpTestData(cls):
        call_command("seed_rbac")
        cls.superadmin_user = User.objects.get(email="superadmin@example.com")
        cls.admin_user = User.objects.get(email="admin@example.com")
        cls.warehouse_user = User.objects.get(email="warehouse@example.com")
        cls.buyer_user = User.objects.get(email="buyer@example.com")
        cls.buyer_role = Role.objects.get(slug="buyer")

    def _auth_as(self, email: str, password: str):
        resp = self.client.post(
            "/api/v1/auth/login/",
            {"email": email, "password": password},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['tokens']['access']}")

    def test_permissions_and_seven_system_roles_seeded(self):
        self._auth_as("superadmin@example.com", "SuperAdmin@12345")

        perm_resp = self.client.get("/api/v1/permissions/")
        self.assertEqual(perm_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(perm_resp.data), len(SYSTEM_PERMISSIONS))

        roles_resp = self.client.get("/api/v1/roles/")
        self.assertEqual(roles_resp.status_code, status.HTTP_200_OK)
        slugs = {item["slug"] for item in roles_resp.data}
        self.assertEqual(slugs, {r["slug"] for r in SYSTEM_ROLES})

    def test_custom_role_crud_restricted_to_superadmin_and_guards(self):
        # Admin has roles.view but NOT roles.manage
        self._auth_as("admin@example.com", "Admin@12345")
        self.assertEqual(self.client.get("/api/v1/roles/").status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.post(
                "/api/v1/roles/",
                {"name": "Auditor", "permission_codes": ["dashboard.view", "audit.view"]},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Superadmin can create, update, and delete custom roles
        self._auth_as("superadmin@example.com", "SuperAdmin@12345")
        create_resp = self.client.post(
            "/api/v1/roles/",
            {
                "name": "Auditor",
                "description": "Can inspect dashboard and audit logs.",
                "permission_codes": ["dashboard.view", "audit.view"],
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        role_id = create_resp.data["id"]

        custom_role = Role.objects.get(pk=role_id)
        temp_user = User.objects.create_user(
            email="auditor@example.com",
            password="User@12345",
            full_name="Audit Specialist",
            role=custom_role,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/roles/{role_id}/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        temp_user.role = self.buyer_role
        temp_user.save(update_fields=["role"])
        self.assertEqual(
            self.client.delete(f"/api/v1/roles/{role_id}/").status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_system_roles_cannot_be_deleted_or_have_slug_renamed(self):
        self._auth_as("superadmin@example.com", "SuperAdmin@12345")

        self.assertEqual(
            self.client.delete(f"/api/v1/roles/{self.buyer_role.id}/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/roles/{self.buyer_role.id}/",
                {"slug": "customer"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_audit_logs_pagination_action_filter_and_search(self):
        self._auth_as("superadmin@example.com", "SuperAdmin@12345")
        resp = self.client.get("/api/v1/audit-logs/?action=LOGIN&search=superadmin@example.com")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(resp.data["count"], 1)
        self.assertEqual(resp.data["results"][0]["action"], AuditLog.ACTION_LOGIN)

    def test_custom_permission_classes_behavior(self):
        factory = APIRequestFactory()
        request = factory.get("/api/v1/users/")

        request.user = self.superadmin_user
        self.assertTrue(IsAdminRole().has_permission(request, None))
        self.assertTrue(HasPermission("roles.manage").has_permission(request, None))

        request.user = self.admin_user
        self.assertTrue(IsAdminRole().has_permission(request, None))
        self.assertTrue(HasPermission("users.delete").has_permission(request, None))
        self.assertFalse(HasPermission("roles.manage").has_permission(request, None))

        request.user = self.buyer_user
        self.assertFalse(IsAdminRole().has_permission(request, None))
        self.assertFalse(HasPermission("users.view").has_permission(request, None))

        perm = IsSelfOrHasPermission("users.view")
        self.assertTrue(perm.has_object_permission(request, None, self.buyer_user))
        self.assertFalse(perm.has_object_permission(request, None, self.admin_user))

        request.user = self.warehouse_user
        self.assertTrue(perm.has_object_permission(request, None, self.admin_user))
