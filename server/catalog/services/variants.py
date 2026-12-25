from django.db import transaction
from rest_framework import serializers

from rbac.audit import log_audit_event
from rbac.models import AuditLog

from ..models import ProductFamily
from ..serializers import ProductSerializer

# Never copied from the base product to a new variant.
OWN_FIELDS = ("id", "sku", "product_code", "slug", "attribute_values")


@transaction.atomic
def create_variants(base, rows, request):
    """Create sibling SKUs of `base`. All rows are saved, or none."""
    if not base.attribute_values.exists():
        raise serializers.ValidationError("First select attribute values on this product (Edit Product).")
    if not rows:
        raise serializers.ValidationError("Add at least one variant.")

    if not base.family:
        base.family, _ = ProductFamily.objects.get_or_create(name=base.name)
        base.save(update_fields=["family", "updated_at"])

    shared = {k: v for k, v in ProductSerializer(base).data.items() if k not in OWN_FIELDS}
    shared.update(
        family=base.family_id, is_active=False, original_price=None,
        image_url=shared.get("primary_image_url") or "",
    )

    created = []
    for row in rows:
        serializer = ProductSerializer(
            data={**shared, "sku": row.get("sku"), "price": row.get("price"),
                  "attribute_values": row.get("attribute_values") or []},
            context={"request": request},
        )
        if not serializer.is_valid():
            message = "; ".join(f"{field}: {errors[0]}" for field, errors in serializer.errors.items())
            raise serializers.ValidationError(f"{row.get('sku') or 'Row without SKU'} - {message}")
        product = serializer.save()
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_PRODUCT_CREATED,
            target_type="product",
            target_id=str(product.id),
            target_label=f"{product.sku} - {product.name}",
            details={"sku": product.sku, "variant_of": base.sku},
            request=request,
        )
        created.append(product)
    return created