from django.db import migrations


def add_cms_role_and_permissions(apps, schema_editor):
    Permission = apps.get_model("rbac", "Permission")
    Role = apps.get_model("rbac", "Role")

    dash_perm = Permission.objects.filter(code="dashboard.view").first()
    cms_view, _ = Permission.objects.get_or_create(
        code="cms.view",
        defaults={
            "name": "View CMS",
            "module": "cms",
            "description": "View storefront banners, ads, and site content settings.",
        },
    )
    cms_manage, _ = Permission.objects.get_or_create(
        code="cms.manage",
        defaults={
            "name": "Manage CMS",
            "module": "cms",
            "description": "Create, edit, publish, and delete storefront banners and site content.",
        },
    )

    for role in Role.objects.filter(slug__in=["superadmin", "admin"]):
        role.permissions.add(cms_view, cms_manage)

    cms_role, _ = Role.objects.get_or_create(
        slug="cms-manager",
        defaults={
            "name": "CMS Manager",
            "description": "Manages storefront banners, festival hoardings, GIF/video ads, logos, and footer content.",
            "is_system": True,
        },
    )
    perms = [p for p in (dash_perm, cms_view, cms_manage) if p is not None]
    cms_role.permissions.add(*perms)


class Migration(migrations.Migration):
    dependencies = [("rbac", "0007_inventory_approve_permission")]
    operations = [migrations.RunPython(add_cms_role_and_permissions, migrations.RunPython.noop)]
