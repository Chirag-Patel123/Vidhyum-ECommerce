from django.db import migrations


def add_permission(apps, schema_editor):
    Permission = apps.get_model("rbac", "Permission")
    Role = apps.get_model("rbac", "Role")
    permission, _ = Permission.objects.get_or_create(
        code="sku.edit_code",
        defaults={"name": "Edit Product Code", "module": "sku",
                  "description": "Change the Product Code of an existing product."},
    )
    # Roles that could edit the code before keep that ability.
    for role in Role.objects.filter(permissions__code="sku.manage"):
        role.permissions.add(permission)


class Migration(migrations.Migration):
    dependencies = [("rbac", "0004_alter_auditlog_action")]
    operations = [migrations.RunPython(add_permission, migrations.RunPython.noop)]