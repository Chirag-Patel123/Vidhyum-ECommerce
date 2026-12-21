"""Management command to seed all Vidhyum SKUs from src/data/products.json."""
from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils.text import slugify

from catalog.models import Brand, Category, Product, ProductImage
from inventory.models import StockLevel, Warehouse

CATEGORY_LABELS = {
    "contactors": "Contactors",
    "mcb": "MCB",
    "mccb": "MCCB",
    "rccb": "RCCB",
    "circuit-breakers": "Circuit Breakers",
    "overload-relays": "Overload Relays",
    "push-buttons": "Push Buttons",
    "toggle-switches": "Toggle Switches",
    "rotary-switches": "Rotary Switches",
    "foot-pedal-switches": "Foot Pedal Switches",
    "limit-switches": "Limit Switches",
    "relay-modules": "Relay Modules",
}


class Command(BaseCommand):
    help = "Idempotently import all Vidhyum storefront SKUs from src/data/products.json."

    def add_arguments(self, parser):
        parser.add_argument(
            "--file",
            type=str,
            default="",
            help="Optional path to products.json (defaults to <repo>/src/data/products.json).",
        )

    def handle(self, *args, **options):
        custom_path = options.get("file") or ""
        if custom_path:
            json_path = Path(custom_path)
        else:
            json_path = Path(settings.BASE_DIR).parent / "src" / "data" / "products.json"

        if not json_path.exists():
            raise CommandError(f"Could not find products file at: {json_path}")

        with json_path.open(encoding="utf-8") as fh:
            data = json.load(fh)

        warehouse = Warehouse.objects.filter(code="MAIN").first() or Warehouse.objects.first()
        if not warehouse:
            warehouse = Warehouse.objects.create(
                name="Mumbai Central Warehouse",
                code="MAIN",
                address="Mumbai, Maharashtra",
                is_active=True,
            )

        created_count = 0
        updated_count = 0
        img_count = 0

        for idx, item in enumerate(data, start=1):
            cat_slug = slugify(item.get("category") or "general")
            cat_name = CATEGORY_LABELS.get(cat_slug, cat_slug.replace("-", " ").title())
            category, _ = Category.objects.get_or_create(
                slug=cat_slug, defaults={"name": cat_name, "is_active": True}
            )

            brand_name = (item.get("brand") or "Vidhyum").strip()
            brand_slug = slugify(brand_name)
            brand, _ = Brand.objects.get_or_create(
                slug=brand_slug, defaults={"name": brand_name, "is_active": True}
            )

            sku = item["sku"].strip().upper()
            price = Decimal(str(item["price"]))
            orig = item.get("originalPrice")
            original_price = (
                Decimal(str(orig)) if orig is not None and Decimal(str(orig)) >= price else None
            )
            datasheet = item.get("datasheetUrl") or ""
            if datasheet == "#":
                datasheet = ""

            slug = slugify(f"{item['name']}-{sku}")[:300]

            product, created = Product.objects.update_or_create(
                sku=sku,
                defaults={
                    "name": item["name"],
                    "slug": slug,
                    "brand": brand,
                    "category": category,
                    "description": item.get("description") or "",
                    "price": price,
                    "original_price": original_price,
                    "unit": "Nos",
                    "specs": item.get("specs") or {},
                    "applications": item.get("applications") or [],
                    "datasheet_url": datasheet,
                    "rating": Decimal(str(item.get("rating") or 0)),
                    "review_count": int(item.get("reviewCount") or 0),
                    "is_popular": bool(item.get("isPopular")),
                    "is_active": True,
                    "sort_order": idx,
                },
            )
            if created:
                created_count += 1
            else:
                updated_count += 1

            urls = []
            if item.get("image"):
                urls.append(item["image"])
            for url in item.get("images") or []:
                if url and url not in urls:
                    urls.append(url)
            if urls:
                ProductImage.objects.filter(product=product).delete()
                for img_idx, url in enumerate(urls):
                    ProductImage.objects.create(
                        product=product,
                        url=url,
                        alt_text=item["name"],
                        is_primary=(img_idx == 0),
                        sort_order=img_idx,
                    )
                    img_count += 1

            qty = max(0, int(item.get("stockQuantity") or 0))
            StockLevel.objects.update_or_create(
                product=product,
                warehouse=warehouse,
                defaults={"quantity": qty, "reorder_level": 10},
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded Vidhyum SKUs: {created_count} created, {updated_count} updated, "
                f"{img_count} images linked (total products: {Product.objects.count()})."
            )
        )
