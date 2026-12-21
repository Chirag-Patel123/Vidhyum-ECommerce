"""Load the old Vidhyum products.json into the database.

    python manage.py import_catalog path/to/products.json

Safe to run many times: products are matched by SKU and updated in place.
"""
from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from catalog.models import Brand, Category, Product, ProductImage
from inventory.models import StockLevel, StockMovement, Warehouse

# Slugs that should be written in capitals, e.g. "mcb" -> "MCB".
ACRONYMS = {"mcb", "mccb", "rccb"}


def category_name(slug: str) -> str:
    return " ".join(w.upper() if w in ACRONYMS else w.capitalize() for w in slug.split("-"))


class Command(BaseCommand):
    help = "Import categories, brands, products, images and opening stock from products.json."

    def add_arguments(self, parser):
        parser.add_argument("file", type=Path, help="Path to products.json")
        parser.add_argument("--warehouse", default="MAIN", help="Warehouse code for opening stock.")

    @transaction.atomic
    def handle(self, *args, file: Path, warehouse: str, **options):
        if not file.exists():
            raise CommandError(f"File not found: {file}")
        rows = json.loads(file.read_text(encoding="utf-8"))

        wh, _ = Warehouse.objects.get_or_create(code=warehouse, defaults={"name": "Main Warehouse"})
        created = updated = 0

        for order, row in enumerate(rows, start=1):
            category, _ = Category.objects.get_or_create(
                slug=row["category"], defaults={"name": category_name(row["category"])}
            )
            brand, _ = Brand.objects.get_or_create(name=row["brand"])

            product, was_created = Product.objects.update_or_create(
                sku=row["sku"].strip().upper(),
                defaults={
                    "name": row["name"],
                    "brand": brand,
                    "category": category,
                    "description": row.get("description", ""),
                    "price": Decimal(str(row["price"])),
                    "original_price": Decimal(str(row["originalPrice"])) if row.get("originalPrice") else None,
                    "specs": row.get("specs", {}),
                    "applications": row.get("applications", []),
                    "datasheet_url": row.get("datasheetUrl") if str(row.get("datasheetUrl", "")).startswith("http") else "",
                    "is_popular": bool(row.get("isPopular")),
                    "sort_order": order,
                },
            )
            created, updated = (created + 1, updated) if was_created else (created, updated + 1)

            # images: rebuild so re-running never duplicates them
            product.images.all().delete()
            for i, url in enumerate(row.get("images") or [row["image"]]):
                ProductImage.objects.create(product=product, url=url, sort_order=i, is_primary=(i == 0))

            # opening stock, only the first time
            level, level_created = StockLevel.objects.get_or_create(product=product, warehouse=wh)
            qty = max(0, int(row.get("stockQuantity", 0)))
            if level_created and qty:
                level.quantity = qty
                level.save(update_fields=["quantity", "updated_at"])
                StockMovement.objects.create(
                    product=product, warehouse=wh, movement_type=StockMovement.Type.RECEIPT,
                    quantity_change=qty, balance_after=qty, note="Opening stock (import)",
                )

        self.stdout.write(self.style.SUCCESS(f"Catalog imported: {created} created, {updated} updated."))
