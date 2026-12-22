from __future__ import annotations

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    AttributeValueViewSet,
    AttributeViewSet,
    ProductFamilyViewSet,
    BrandViewSet,
    CatalogSummaryView,
    CatalogSyncFrappeView,
    CategoryViewSet,
    ProductImageUploadView,
    ProductViewSet,
    PublicCatalogProductsView,
)

router = DefaultRouter()
router.register("categories", CategoryViewSet, basename="catalog-category")
router.register("brands", BrandViewSet, basename="catalog-brand")
router.register("attributes", AttributeViewSet, basename="catalog-attribute")
router.register("attribute-values", AttributeValueViewSet, basename="catalog-attribute-value")
router.register("families", ProductFamilyViewSet, basename="catalog-family")
router.register("products", ProductViewSet, basename="catalog-product")

urlpatterns = [
    path("summary/", CatalogSummaryView.as_view(), name="catalog-summary"),
    path("public/products/", PublicCatalogProductsView.as_view(), name="catalog-public-products"),
    path("products/sync-frappe/", CatalogSyncFrappeView.as_view(), name="catalog-sync-frappe"),
    path("upload-image/", ProductImageUploadView.as_view(), name="catalog-upload-image"),
    path("", include(router.urls)),
]