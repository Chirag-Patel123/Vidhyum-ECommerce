"""Automatic Product Code generation (PCB-0001, PCB-0002, ...)."""
from django.apps import apps
from django.db import transaction

PREFIX = "PCB"


def next_product_code() -> str:
    Sequence = apps.get_model("catalog", "ProductCodeSequence")
    Product = apps.get_model("catalog", "Product")
    with transaction.atomic():
        Sequence.objects.get_or_create(prefix=PREFIX)
        row = Sequence.objects.select_for_update().get(prefix=PREFIX)
        while True:
            row.last_number += 1
            code = f"{PREFIX}-{row.last_number:04d}"
            if not Product.objects.filter(product_code=code).exists():
                break
        row.save(update_fields=["last_number"])
        return code
