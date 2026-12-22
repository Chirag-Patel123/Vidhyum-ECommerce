from __future__ import annotations

from decimal import Decimal

from django.db import transaction
from rest_framework import serializers

from inventory.models import StockLevel, StockMovement, Warehouse

from .models import Attribute, AttributeValue, Brand, Category, Product, ProductFamily, ProductImage


def _get_default_warehouse() -> Warehouse:
    wh = Warehouse.objects.filter(is_active=True).order_by("id").first()
    if wh:
        return wh
    wh, _ = Warehouse.objects.get_or_create(
        code="MAIN",
        defaults={"name": "Main Warehouse", "address": "Mumbai HQ", "is_active": True},
    )
    return wh


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "parent", "description", "image_url", "sort_order", "is_active", "product_count"]
        read_only_fields = ["id", "slug"]


class BrandSerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Brand
        fields = ["id", "name", "slug", "is_active", "product_count"]
        read_only_fields = ["id", "slug"]


class AttributeValueSerializer(serializers.ModelSerializer):
    class Meta:
        model = AttributeValue
        fields = ["id", "attribute", "value"]


class AttributeSerializer(serializers.ModelSerializer):
    values = AttributeValueSerializer(many=True, read_only=True)

    class Meta:
        model = Attribute
        fields = ["id", "name", "values"]


class ProductFamilySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductFamily
        fields = ["id", "name"]


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ["id", "url", "alt_text", "is_primary", "sort_order"]


class ProductSerializer(serializers.ModelSerializer):
    brand_name = serializers.CharField(source="brand.name", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    family_name = serializers.CharField(source="family.name", read_only=True, default="")
    variant_label = serializers.SerializerMethodField()
    primary_image_url = serializers.SerializerMethodField()
    stock_quantity = serializers.SerializerMethodField()
    available_quantity = serializers.SerializerMethodField()
    reorder_level = serializers.SerializerMethodField()
    is_low_stock = serializers.SerializerMethodField()
    in_stock = serializers.SerializerMethodField()

    # Optional write-only stock adjustment & image fields on create/update
    initial_stock = serializers.IntegerField(write_only=True, required=False, min_value=0)
    set_stock = serializers.IntegerField(write_only=True, required=False, min_value=0)
    set_reorder_level = serializers.IntegerField(write_only=True, required=False, min_value=0)
    image_url = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = Product
        fields = [
            "id",
            "sku",
            "name",
            "slug",
            "brand",
            "brand_name",
            "category",
            "category_name",
            "family",
            "family_name",
            "attribute_values",
            "variant_label",
            "description",
            "price",
            "original_price",
            "unit",
            "specs",
            "applications",
            "datasheet_url",
            "rating",
            "review_count",
            "is_popular",
            "is_active",
            "sort_order",
            "primary_image_url",
            "stock_quantity",
            "available_quantity",
            "reorder_level",
            "is_low_stock",
            "in_stock",
            "initial_stock",
            "set_stock",
            "set_reorder_level",
            "image_url",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "slug", "rating", "review_count", "created_at", "updated_at"]

    def get_variant_label(self, obj: Product) -> str:
        values = sorted(obj.attribute_values.all(), key=lambda v: v.attribute.name)
        return ", ".join(f"{v.attribute.name}: {v.value}" for v in values)

    def _validate_variant(self, attrs):
        if "family" not in attrs and "attribute_values" not in attrs:
            return
        family = attrs.get("family", getattr(self.instance, "family", None))
        values = attrs.get("attribute_values")
        if values is None:
            values = list(self.instance.attribute_values.all()) if self.instance else []

        if len({v.attribute_id for v in values}) != len(values):
            raise serializers.ValidationError({"attribute_values": "Choose only one value for each attribute."})
        if not family:
            return
        if not values:
            raise serializers.ValidationError({"attribute_values": "A variant needs at least one attribute value."})
        chosen = {v.id for v in values}
        others = family.variants.prefetch_related("attribute_values")
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        for other in others:
            if {v.id for v in other.attribute_values.all()} == chosen:
                raise serializers.ValidationError(
                    {"attribute_values": f"Variant {other.sku} already has these values."}
                )

    def _agg_stock(self, obj: Product) -> tuple[int, int, int]:
        levels = list(obj.stock_levels.all())
        on_hand = sum(sl.quantity for sl in levels)
        reserved = sum(sl.reserved_quantity for sl in levels)
        reorder = max((sl.reorder_level for sl in levels), default=0)
        return on_hand, reserved, reorder

    def get_primary_image_url(self, obj: Product) -> str:
        imgs = list(obj.images.all())
        for im in imgs:
            if im.is_primary:
                return im.url
        return imgs[0].url if imgs else ""

    def get_stock_quantity(self, obj: Product) -> int:
        return self._agg_stock(obj)[0]

    def get_available_quantity(self, obj: Product) -> int:
        on_hand, reserved, _ = self._agg_stock(obj)
        return max(0, on_hand - reserved)

    def get_reorder_level(self, obj: Product) -> int:
        return self._agg_stock(obj)[2]

    def get_is_low_stock(self, obj: Product) -> bool:
        on_hand, reserved, reorder = self._agg_stock(obj)
        avail = max(0, on_hand - reserved)
        return obj.is_active and avail <= reorder

    def get_in_stock(self, obj: Product) -> bool:
        return obj.is_active and self.get_available_quantity(obj) > 0

    def validate(self, attrs):
        self._validate_variant(attrs)
        price = attrs.get("price", getattr(self.instance, "price", None))
        original_price = attrs.get("original_price", getattr(self.instance, "original_price", None))
        if price is not None and Decimal(str(price)) <= 0:
            raise serializers.ValidationError({"price": "Price must be greater than 0."})
        if original_price is not None and price is not None and Decimal(str(original_price)) < Decimal(str(price)):
            raise serializers.ValidationError({"original_price": "MRP must be greater than or equal to price."})
        return attrs

    def create(self, validated_data):
        initial_stock = validated_data.pop("initial_stock", 0)
        validated_data.pop("set_stock", None)
        reorder_level = validated_data.pop("set_reorder_level", 10)
        image_url = (validated_data.pop("image_url", "") or "").strip()
        request = self.context.get("request")
        actor = request.user if request and request.user.is_authenticated else None

        with transaction.atomic():
            product = super().create(validated_data)
            if image_url:
                ProductImage.objects.create(
                    product=product,
                    url=image_url,
                    alt_text=product.name,
                    is_primary=True,
                    sort_order=0,
                )
            wh = _get_default_warehouse()
            sl = StockLevel.objects.create(
                product=product,
                warehouse=wh,
                quantity=initial_stock,
                reserved_quantity=0,
                reorder_level=reorder_level,
            )
            if initial_stock > 0:
                StockMovement.objects.create(
                    product=product,
                    warehouse=wh,
                    movement_type=StockMovement.Type.RECEIPT,
                    quantity_change=initial_stock,
                    balance_after=sl.quantity,
                    reference="INITIAL",
                    note="Initial stock on product creation",
                    created_by=actor,
                )
        return product

    def update(self, instance, validated_data):
        validated_data.pop("initial_stock", None)
        set_stock = validated_data.pop("set_stock", None)
        set_reorder_level = validated_data.pop("set_reorder_level", None)
        image_url = validated_data.pop("image_url", None)
        request = self.context.get("request")
        actor = request.user if request and request.user.is_authenticated else None

        with transaction.atomic():
            product = super().update(instance, validated_data)
            if image_url is not None:
                cleaned = image_url.strip()
                if cleaned:
                    ProductImage.objects.filter(product=product).delete()
                    ProductImage.objects.create(
                        product=product,
                        url=cleaned,
                        alt_text=product.name,
                        is_primary=True,
                        sort_order=0,
                    )
            if set_stock is not None or set_reorder_level is not None:
                wh = _get_default_warehouse()
                sl, _ = StockLevel.objects.select_for_update().get_or_create(
                    product=product,
                    warehouse=wh,
                    defaults={"quantity": 0, "reserved_quantity": 0, "reorder_level": 10},
                )
                if set_reorder_level is not None:
                    sl.reorder_level = set_reorder_level
                if set_stock is not None:
                    if set_stock < sl.reserved_quantity:
                        raise serializers.ValidationError(
                            {"set_stock": f"Stock cannot be less than reserved quantity ({sl.reserved_quantity})."}
                        )
                    diff = set_stock - sl.quantity
                    sl.quantity = set_stock
                    if diff != 0:
                        StockMovement.objects.create(
                            product=product,
                            warehouse=wh,
                            movement_type=StockMovement.Type.ADJUSTMENT,
                            quantity_change=diff,
                            balance_after=sl.quantity,
                            reference="MANUAL",
                            note="Updated from Catalog & SKUs console",
                            created_by=actor,
                        )
                sl.save()
        return product