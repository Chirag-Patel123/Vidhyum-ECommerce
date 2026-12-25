from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("catalog", "0004_fill_product_codes")]
    operations = [
        migrations.AlterField("product", "product_code", models.CharField(blank=True, max_length=40, unique=True)),
    ]
