from __future__ import annotations

from django.db import transaction
from rest_framework import serializers

from ..models import Attribute, AttributeValue, Brand, Category, ProductFamily, ProductImage

class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)
    parent_name = serializers.CharField(source="parent.name", read_only=True, default="")

    class Meta:
        model = Category
        fields = [
            "id",
            "name",
            "slug",
            "parent",
            "parent_name",
            "description",
            "image_url",
            "sort_order",
            "is_active",
            "product_count",
        ]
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
        fields = ["id", "attribute", "value", "is_active"]


class _ValueRowSerializer(serializers.Serializer):
    id = serializers.IntegerField(required=False)
    value = serializers.CharField(max_length=80)
    is_active = serializers.BooleanField(default=True)


class AttributeSerializer(serializers.ModelSerializer):
    """An attribute saved together with its values and categories."""

    values = _ValueRowSerializer(many=True, required=False)

    class Meta:
        model = Attribute
        fields = ["id", "name", "is_active", "sort_order", "categories", "values"]

    def validate_name(self, name):
        others = Attribute.objects.filter(name__iexact=name)
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("This attribute already exists.")
        return name

    def validate_values(self, rows):
        names = [row["value"].lower() for row in rows]
        if len(set(names)) != len(names):
            raise serializers.ValidationError("The same value is entered twice.")
        return rows

    def _save_values(self, attribute, rows):
        existing = {v.id: v for v in attribute.values.all()}
        kept = {row["id"] for row in rows if row.get("id") in existing}
        for pk, value in existing.items():
            if pk in kept:
                continue
            if value.products.exists():
                # Used by a product: hide it, never delete it.
                value.is_active = False
                value.save(update_fields=["is_active", "updated_at"])
            else:
                value.delete()
        for order, row in enumerate(rows):
            value = existing.get(row.get("id")) or AttributeValue(attribute=attribute)
            value.value, value.is_active, value.sort_order = row["value"], row["is_active"], order
            value.save()

    @transaction.atomic
    def create(self, validated_data):
        rows = validated_data.pop("values", [])
        attribute = super().create(validated_data)
        self._save_values(attribute, rows)
        return attribute

    @transaction.atomic
    def update(self, instance, validated_data):
        rows = validated_data.pop("values", None)
        attribute = super().update(instance, validated_data)
        if rows is not None:
            self._save_values(attribute, rows)
        return Attribute.objects.get(pk=attribute.pk)


class ProductFamilySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductFamily
        fields = ["id", "name"]


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ["id", "url", "alt_text", "is_primary", "sort_order"]