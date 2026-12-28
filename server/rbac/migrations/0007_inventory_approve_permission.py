from django.db import migrations


def add_permission(apps, schema_editor):
    Permission = apps.get_model("rbac", "Permission")
    Role = apps.get_model("rbac", "Role")
    permission, _ = Permission.objects.get_or_create(
        code="inventory.approve",
        defaults={"name": "Approve Stock Requests", "module": "inventory",
                  "description": "Approve transfers and adjustments, and settle shortages."},
    )
    for role in Role.objects.filter(slug__in=["superadmin", "admin", "warehouse-manager"]):
        role.permissions.add(permission)


class Migration(migrations.Migration):
    dependencies = [("rbac", "0006_confirm_inward_permission")]
    operations = [migrations.RunPython(add_permission, migrations.RunPython.noop)]