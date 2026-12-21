from __future__ import annotations

from django.core.management import call_command
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from rbac.models import AuditLog, Role


class AuthAndUserManagementAPITests(APITestCase):
    """Comprehensive tests for auth, 7-role RBAC user management, and self-lockout protection."""

    @classmethod
    def setUpTestData(cls):
        call_command("seed_rbac")
        cls.superadmin_user = User.objects.get(email="superadmin@example.com")
        cls.admin_user = User.objects.get(email="admin@example.com")
        cls.warehouse_user = User.objects.get(email="warehouse@example.com")
        cls.buyer_user = User.objects.get(email="buyer@example.com")

        cls.superadmin_role = Role.objects.get(slug="superadmin")
        cls.admin_role = Role.objects.get(slug="admin")
        cls.warehouse_role = Role.objects.get(slug="warehouse-manager")
        cls.buyer_role = Role.objects.get(slug="buyer")

    def _login(self, email: str, password: str) -> dict:
        response = self.client.post(
            "/api/v1/auth/login/",
            {"email": email, "password": password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return response.data

    def _auth_as(self, email: str, password: str) -> dict:
        data = self._login(email, password)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {data['tokens']['access']}")
        return data

    def test_health_check(self):
        response = self.client.get("/api/v1/health/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {"status": "ok", "database": "connected"})

    def test_register_always_assigns_buyer_role_and_ignores_privilege_fields(self):
        payload = {
            "email": "new.staff@example.com",
            "full_name": "New Staff",
            "password": "StrongPass@123",
            "confirm_password": "StrongPass@123",
            "department": "Operations",
            "role": "superadmin",
            "role_id": self.superadmin_role.id,
            "is_staff": True,
            "is_superuser": True,
        }
        response = self.client.post("/api/v1/auth/register/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["user"]["role"]["slug"], "staff")

        created = User.objects.get(email="new.staff@example.com")
        self.assertEqual(created.role.slug, "staff")
        self.assertFalse(created.is_staff)
        self.assertFalse(created.is_superuser)
        self.assertTrue(
            AuditLog.objects.filter(action=AuditLog.ACTION_REGISTER, actor=created).exists()
        )

    def test_login_includes_role_permissions_and_rejects_inactive_user(self):
        data = self._login("superadmin@example.com", "SuperAdmin@12345")
        self.assertEqual(data["user"]["role"]["slug"], "superadmin")
        self.assertEqual(len(data["user"]["permissions"]), 21)

        inactive = User.objects.get(email="sofia.martinez@example.com")
        self.assertFalse(inactive.is_active)
        resp = self.client.post(
            "/api/v1/auth/login/",
            {"email": inactive.email, "password": "User@12345"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_refresh_rotates_and_blacklists_old_token_and_logout_blacklists(self):
        login_data = self._login("sku@example.com", "Sku@12345")
        old_refresh = login_data["tokens"]["refresh"]

        refresh_resp = self.client.post(
            "/api/v1/auth/refresh/",
            {"refresh": old_refresh},
            format="json",
        )
        self.assertEqual(refresh_resp.status_code, status.HTTP_200_OK)
        new_refresh = refresh_resp.data["refresh"]
        self.assertNotEqual(old_refresh, new_refresh)

        reuse_resp = self.client.post(
            "/api/v1/auth/refresh/",
            {"refresh": old_refresh},
            format="json",
        )
        self.assertEqual(reuse_resp.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh_resp.data['access']}")
        logout_resp = self.client.post(
            "/api/v1/auth/logout/",
            {"refresh": new_refresh},
            format="json",
        )
        self.assertIn(logout_resp.status_code, (status.HTTP_200_OK, status.HTTP_204_NO_CONTENT))

        after_logout_resp = self.client.post(
            "/api/v1/auth/refresh/",
            {"refresh": new_refresh},
            format="json",
        )
        self.assertEqual(after_logout_resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_get_and_restricted_patch(self):
        self._auth_as("sku@example.com", "Sku@12345")

        get_resp = self.client.get("/api/v1/auth/me/")
        self.assertEqual(get_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(get_resp.data["email"], "sku@example.com")
        self.assertEqual(get_resp.data["role"]["slug"], "sku-manager")

        patch_resp = self.client.patch(
            "/api/v1/auth/me/",
            {
                "full_name": "SKU Updated",
                "phone": "+1-555-9999",
                "department": "Catalog Ops",
                "avatar_url": "https://example.com/avatar.png",
                "role": self.superadmin_role.id,
                "role_id": self.superadmin_role.id,
                "is_active": False,
            },
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["full_name"], "SKU Updated")
        sku_user = User.objects.get(email="sku@example.com")
        self.assertEqual(sku_user.role.slug, "sku-manager")
        self.assertTrue(sku_user.is_active)

    def test_change_password(self):
        self._auth_as("sku@example.com", "Sku@12345")

        wrong_resp = self.client.post(
            "/api/v1/auth/change-password/",
            {
                "current_password": "WrongPassword!",
                "new_password": "NewStrong@123",
                "confirm_password": "NewStrong@123",
            },
            format="json",
        )
        self.assertEqual(wrong_resp.status_code, status.HTTP_400_BAD_REQUEST)

        ok_resp = self.client.post(
            "/api/v1/auth/change-password/",
            {
                "current_password": "Sku@12345",
                "new_password": "NewStrong@123",
                "confirm_password": "NewStrong@123",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        sku_user = User.objects.get(email="sku@example.com")
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditLog.ACTION_PASSWORD_CHANGED, actor=sku_user
            ).exists()
        )

    def test_dashboard_stats_by_role_omits_sensitive_logs_for_non_audit_roles(self):
        AuditLog.objects.create(
            actor=self.admin_user,
            action=AuditLog.ACTION_USER_DELETED,
            target_type="user",
            target_id="999",
            target_label="secret.deleted@example.com",
        )

        self._auth_as("sku@example.com", "Sku@12345")
        sku_resp = self.client.get("/api/v1/dashboard/stats/")
        self.assertEqual(sku_resp.status_code, status.HTTP_200_OK)
        labels = [item["target_label"] for item in sku_resp.data["recent_activity"]]
        self.assertNotIn("secret.deleted@example.com", labels)

        self._auth_as("admin@example.com", "Admin@12345")
        admin_resp = self.client.get("/api/v1/dashboard/stats/")
        self.assertEqual(admin_resp.status_code, status.HTTP_200_OK)
        admin_labels = [item["target_label"] for item in admin_resp.data["recent_activity"]]
        self.assertIn("secret.deleted@example.com", admin_labels)

    def test_rbac_buyer_and_sku_and_materials_forbidden_on_user_admin_endpoints(self):
        # Buyers are blocked from logging into the Admin Panel altogether
        buyer_login = self.client.post(
            "/api/v1/auth/login/",
            {"email": "buyer@example.com", "password": "Buyer@12345"},
            format="json",
        )
        self.assertEqual(buyer_login.status_code, status.HTTP_401_UNAUTHORIZED)

        for email, pwd in (
            ("sku@example.com", "Sku@12345"),
            ("materials@example.com", "Materials@12345"),
        ):
            self._auth_as(email, pwd)
            self.assertEqual(self.client.get("/api/v1/users/").status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(self.client.get("/api/v1/roles/").status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(self.client.get("/api/v1/audit-logs/").status_code, status.HTTP_403_FORBIDDEN)

    def test_rbac_warehouse_manager_and_account_read_only_users(self):
        for email, pwd in (
            ("warehouse@example.com", "Warehouse@12345"),
            ("account@example.com", "Account@12345"),
        ):
            self._auth_as(email, pwd)
            self.assertEqual(self.client.get("/api/v1/users/").status_code, status.HTTP_200_OK)
            self.assertEqual(
                self.client.post(
                    "/api/v1/users/",
                    {
                        "email": "blocked@example.com",
                        "full_name": "Blocked",
                        "password": "User@12345",
                        "role_id": self.buyer_role.id,
                    },
                    format="json",
                ).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(self.client.get("/api/v1/audit-logs/").status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_users_crud_and_superadmin_hierarchy_guard(self):
        self._auth_as("admin@example.com", "Admin@12345")

        list_resp = self.client.get("/api/v1/users/?page=1&page_size=5")
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data["count"], 12)

        by_slug = self.client.get("/api/v1/users/?role=warehouse-manager")
        self.assertEqual(by_slug.status_code, status.HTTP_200_OK)
        self.assertEqual(by_slug.data["count"], 2)

        # Admin cannot create a Superadmin or modify/delete an existing Superadmin
        blocked_super_create = self.client.post(
            "/api/v1/users/",
            {
                "email": "bad.super@example.com",
                "full_name": "Bad Super",
                "password": "User@12345",
                "role_id": self.superadmin_role.id,
            },
            format="json",
        )
        self.assertEqual(blocked_super_create.status_code, status.HTTP_400_BAD_REQUEST)

        blocked_super_del = self.client.delete(f"/api/v1/users/{self.superadmin_user.id}/")
        self.assertEqual(blocked_super_del.status_code, status.HTTP_403_FORBIDDEN)

        # Admin can create, toggle status, reassign role, and delete Buyer
        create_resp = self.client.post(
            "/api/v1/users/",
            {
                "email": "created.buyer@example.com",
                "full_name": "Created Buyer",
                "password": "User@12345",
                "department": "Purchasing",
                "role_id": self.buyer_role.id,
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        created_id = create_resp.data["id"]

        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{created_id}/role/",
                {"role_id": self.warehouse_role.id},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/users/{created_id}/").status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_last_active_superadmin_self_lockout_prevention(self):
        self._auth_as("superadmin@example.com", "SuperAdmin@12345")

        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{self.superadmin_user.id}/status/",
                {"is_active": False},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{self.superadmin_user.id}/role/",
                {"role_id": self.admin_role.id},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/users/{self.superadmin_user.id}/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Once a second active Superadmin exists, demotion succeeds
        User.objects.create_user(
            email="second.super@example.com",
            password="SuperAdmin@12345",
            full_name="Second Superadmin",
            role=self.superadmin_role,
            is_active=True,
        )
        allowed_demote = self.client.patch(
            f"/api/v1/users/{self.superadmin_user.id}/role/",
            {"role_id": self.admin_role.id},
            format="json",
        )
        self.assertEqual(allowed_demote.status_code, status.HTTP_200_OK)
