from django.db import migrations


def add_permission(apps, schema_editor):
    Permission = apps.get_model("rbac", "Permission")
    Role = apps.get_model("rbac", "Role")
    permission, _ = Permission.objects.get_or_create(
        code="inventory.confirm_inward",
        defaults={"name": "Confirm Stock Inward", "module": "inventory",
                  "description": "Confirm a stock inward entry so that stock is added."},
    )
    for role in Role.objects.filter(slug__in=["superadmin", "admin", "warehouse-manager"]):
        role.permissions.add(permission)


class Migration(migrations.Migration):
    dependencies = [("rbac", "0005_sku_edit_code_permission")]
    operations = [migrations.RunPython(add_permission, migrations.RunPython.noop)]