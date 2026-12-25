from django.db import migrations


def fill(apps, schema_editor):
    Product = apps.get_model("catalog", "Product")
    Sequence = apps.get_model("catalog", "ProductCodeSequence")
    number = 0
    for product in Product.objects.order_by("id"):
        number += 1
        product.product_code = f"PCB-{number:04d}"
        product.save(update_fields=["product_code"])
    Sequence.objects.update_or_create(prefix="PCB", defaults={"last_number": number})


class Migration(migrations.Migration):
    dependencies = [("catalog", "0003_product_code_brand_categories")]
    operations = [migrations.RunPython(fill, migrations.RunPython.noop)]
