from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from rbac.constants import SYSTEM_PERMISSIONS, SYSTEM_ROLES
from rbac.models import AuditLog, Permission, Role

User = get_user_model()

DEMO_USERS = [
    {
        "email": "superadmin@example.com",
        "password": "SuperAdmin@12345",
        "full_name": "Vikram Mehta",
        "phone": "+1-555-0100",
        "department": "Executive & Governance",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=VM",
        "role_slug": "superadmin",
        "is_active": True,
        "is_staff": True,
        "is_superuser": True,
    },
    {
        "email": "admin@example.com",
        "password": "Admin@12345",
        "full_name": "Aarav Sharma",
        "phone": "+1-555-0101",
        "department": "Platform Administration",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=AS",
        "role_slug": "admin",
        "is_active": True,
        "is_staff": True,
        "is_superuser": False,
    },
    {
        "email": "warehouse@example.com",
        "password": "Warehouse@12345",
        "full_name": "Priya Nair",
        "phone": "+1-555-0102",
        "department": "Warehouse Operations",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=PN",
        "role_slug": "warehouse-manager",
        "is_active": True,
        "is_staff": False,
        "is_superuser": False,
    },
    {
        "email": "sku@example.com",
        "password": "Sku@12345",
        "full_name": "Madhav Parmar",
        "phone": "+1-555-0103",
        "department": "SKU & Catalog",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=MP",
        "role_slug": "sku-manager",
        "is_active": True,
        "is_staff": False,
        "is_superuser": False,
    },
    {
        "email": "materials@example.com",
        "password": "Materials@12345",
        "full_name": "Chirag Patel",
        "phone": "+1-555-0104",
        "department": "Materials & Procurement",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=CP",
        "role_slug": "materials",
        "is_active": True,
        "is_staff": False,
        "is_superuser": False,
    },
    {
        "email": "account@example.com",
        "password": "Account@12345",
        "full_name": "David Kim",
        "phone": "+1-555-0105",
        "department": "Accounts & Finance",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=DK",
        "role_slug": "accountant",
        "is_active": True,
        "is_staff": False,
        "is_superuser": False,
    },
    {
        "email": "buyer@example.com",
        "password": "Buyer@12345",
        "full_name": "Rohan Verma",
        "phone": "+1-555-0106",
        "department": "Purchasing",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=RV",
        "role_slug": "buyer",
        "is_active": True,
        "is_staff": False,
        "is_superuser": False,
    },
]

SAMPLE_TEAM_MEMBERS = [
    {
        "email": "arham.fofriya@example.com",
        "password": "User@12345",
        "full_name": "Arham Fofriya",
        "phone": "+1-555-0107",
        "department": "Purchasing",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=AF",
        "role_slug": "buyer",
        "is_active": True,
    },
    {
        "email": "elena.rostova@example.com",
        "password": "User@12345",
        "full_name": "Elena Rostova",
        "phone": "+1-555-0108",
        "department": "SKU & Catalog",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=ER",
        "role_slug": "sku-manager",
        "is_active": True,
    },
    {
        "email": "lucas.bennett@example.com",
        "password": "User@12345",
        "full_name": "Lucas Bennett",
        "phone": "+1-555-0109",
        "department": "Warehouse Operations",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=LB",
        "role_slug": "warehouse-manager",
        "is_active": True,
    },
    {
        "email": "ananya.rao@example.com",
        "password": "User@12345",
        "full_name": "Ananya Rao",
        "phone": "+1-555-0110",
        "department": "Materials & Procurement",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=AR",
        "role_slug": "materials",
        "is_active": True,
    },
    {
        "email": "sofia.martinez@example.com",
        "password": "User@12345",
        "full_name": "Sofia Martinez",
        "phone": "+1-555-0111",
        "department": "Accounts & Finance",
        "avatar_url": "https://api.dicebear.com/7.x/initials/svg?seed=SM",
        "role_slug": "accountant",
        "is_active": False,
    },
]


class Command(BaseCommand):
    help = "Idempotently seed RBAC permissions, the 7 system roles, demo accounts, and sample users."

    @transaction.atomic
    def handle(self, *args, **options):
        permission_map: dict[str, Permission] = {}
        for perm_data in SYSTEM_PERMISSIONS:
            perm, _ = Permission.objects.update_or_create(
                code=perm_data["code"],
                defaults={
                    "name": perm_data["name"],
                    "module": perm_data["module"],
                    "description": perm_data["description"],
                },
            )
            permission_map[perm.code] = perm

        role_map: dict[str, Role] = {}
        for role_data in SYSTEM_ROLES:
            role, _ = Role.objects.update_or_create(
                slug=role_data["slug"],
                defaults={
                    "name": role_data["name"],
                    "description": role_data["description"],
                    "is_system": role_data["is_system"],
                },
            )
            role.permissions.set([permission_map[c] for c in role_data["permission_codes"]])
            role_map[role.slug] = role

        # Migrate legacy demo roles (manager/user) cleanly if upgrading an existing database
        legacy_mapping = {
            "manager": role_map["warehouse-manager"],
            "user": role_map["buyer"],
        }
        for old_slug, target_role in legacy_mapping.items():
            old_role = Role.objects.filter(slug=old_slug).first()
            if old_role is not None:
                User.objects.filter(role=old_role).update(role=target_role)
                old_role.delete()

        for old_email in ("manager@example.com", "user@example.com"):
            User.objects.filter(email=old_email).delete()

        created_users = 0
        for entry in DEMO_USERS + SAMPLE_TEAM_MEMBERS:
            role = role_map[entry["role_slug"]]
            user, created = User.objects.get_or_create(
                email=entry["email"].lower(),
                defaults={
                    "full_name": entry["full_name"],
                    "phone": entry.get("phone", ""),
                    "department": entry.get("department", ""),
                    "avatar_url": entry.get("avatar_url", ""),
                    "role": role,
                    "is_active": entry.get("is_active", True),
                    "is_staff": entry.get("is_staff", False),
                    "is_superuser": entry.get("is_superuser", False),
                },
            )
            if created:
                user.set_password(entry["password"])
                user.save()
                created_users += 1
            elif entry in DEMO_USERS:
                user.full_name = entry["full_name"]
                user.department = entry.get("department", "")
                user.role = role
                user.is_active = entry.get("is_active", True)
                user.is_staff = entry.get("is_staff", False)
                user.is_superuser = entry.get("is_superuser", False)
                user.set_password(entry["password"])
                user.save()

        admin_user = User.objects.filter(email="superadmin@example.com").first() or User.objects.filter(
            email="admin@example.com"
        ).first()
        if not AuditLog.objects.exists() and admin_user is not None:
            AuditLog.objects.create(
                actor=admin_user,
                action=AuditLog.ACTION_USER_CREATED,
                target_type="system",
                target_id=str(admin_user.id),
                target_label="RBAC Seed Initialization",
                details={"permissions": len(permission_map), "roles": len(role_map)},
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {len(permission_map)} permissions, {len(role_map)} system roles, "
                f"and {created_users} new user(s) (total users: {User.objects.count()})."
            )
        )
