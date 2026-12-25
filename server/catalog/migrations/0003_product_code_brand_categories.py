from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("catalog", "0002_attribute_productfamily_attributevalue_and_more")]
    operations = [
        migrations.CreateModel(
            name="ProductCodeSequence",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("prefix", models.CharField(max_length=10, unique=True)),
                ("last_number", models.PositiveIntegerField(default=0)),
            ],
        ),
        migrations.AddField("product", "product_code", models.CharField(blank=True, max_length=40, null=True)),
        migrations.AlterField("product", "brand", models.ForeignKey(
            blank=True, null=True, on_delete=django.db.models.deletion.PROTECT,
            related_name="products", to="catalog.brand")),
        migrations.AddField("product", "additional_categories", models.ManyToManyField(
            blank=True, related_name="additional_products", to="catalog.category")),
    ]
