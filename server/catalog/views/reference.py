from __future__ import annotations

from django.db.models import Count
from rest_framework import viewsets

from rbac.permissions import HasPermission

from ..models import Attribute, AttributeValue, Brand, Category, ProductFamily
from ..serializers import (
    AttributeSerializer,
    AttributeValueSerializer,
    BrandSerializer,
    CategorySerializer,
    ProductFamilySerializer,
)

class CategoryViewSet(viewsets.ModelViewSet):
    serializer_class = CategorySerializer
    pagination_class = None

    def get_queryset(self):
        return Category.objects.annotate(product_count=Count("products")).order_by("sort_order", "name")

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [HasPermission("sku.view")]
        return [HasPermission("sku.manage")]


class BrandViewSet(viewsets.ModelViewSet):
    serializer_class = BrandSerializer
    pagination_class = None

    def get_queryset(self):
        return Brand.objects.annotate(product_count=Count("products")).order_by("name")

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [HasPermission("sku.view")]
        return [HasPermission("sku.manage")]


class AttributeViewSet(viewsets.ModelViewSet):
    serializer_class = AttributeSerializer
    queryset = Attribute.objects.prefetch_related("values", "categories")
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [HasPermission("sku.view")]
        return [HasPermission("sku.manage")]


class AttributeValueViewSet(viewsets.ModelViewSet):
    serializer_class = AttributeValueSerializer
    queryset = AttributeValue.objects.all()
    pagination_class = None
    http_method_names = ["get", "post", "head", "options"]

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [HasPermission("sku.view")]
        return [HasPermission("sku.manage")]


class ProductFamilyViewSet(viewsets.ModelViewSet):
    serializer_class = ProductFamilySerializer
    queryset = ProductFamily.objects.all()
    pagination_class = None
    http_method_names = ["get", "post", "head", "options"]

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [HasPermission("sku.view")]
        return [HasPermission("sku.manage")]