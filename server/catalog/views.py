from __future__ import annotations

from django.db import transaction
from django.db.models import Count, ProtectedError, Q
import requests
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

def _get_frappe_config():
    return None


def _extract_frappe_error(exc):
    return str(exc)
from rbac.audit import log_audit_event
from rbac.models import AuditLog
from rbac.permissions import HasPermission

from .models import Attribute, AttributeValue, Brand, Category, Product, ProductFamily
from .serializers import (
    AttributeSerializer,
    AttributeValueSerializer,
    BrandSerializer,
    CategorySerializer,
    ProductFamilySerializer,
    ProductSerializer,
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
    queryset = Attribute.objects.prefetch_related("values")
    pagination_class = None
    http_method_names = ["get", "post", "head", "options"]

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


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    pagination_class = None

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [HasPermission("sku.view")]
        return [HasPermission("sku.manage")]

    def get_queryset(self):
        qs = (
            Product.objects.select_related("brand", "category", "family")
            .prefetch_related("images", "stock_levels", "attribute_values__attribute")
            .all()
        )
        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(sku__icontains=search)
                | Q(name__icontains=search)
                | Q(brand__name__icontains=search)
                | Q(category__name__icontains=search)
            )
        category_id = self.request.query_params.get("category")
        if category_id:
            qs = qs.filter(category_id=category_id)
        brand_id = self.request.query_params.get("brand")
        if brand_id:
            qs = qs.filter(brand_id=brand_id)
        is_active = self.request.query_params.get("is_active")
        if is_active in {"true", "1"}:
            qs = qs.filter(is_active=True)
        elif is_active in {"false", "0"}:
            qs = qs.filter(is_active=False)
        return qs

    def list(self, request, *args, **kwargs):
        queryset = list(self.get_queryset())
        serializer = self.get_serializer(queryset, many=True)
        rows = serializer.data
        low_stock_only = request.query_params.get("low_stock") in {"true", "1"}
        if low_stock_only:
            rows = [r for r in rows if r["is_low_stock"]]
        return Response(rows, status=status.HTTP_200_OK)

    def perform_create(self, serializer):
        product = serializer.save()
        log_audit_event(
            actor=self.request.user,
            action=AuditLog.ACTION_PRODUCT_CREATED,
            target_type="product",
            target_id=str(product.id),
            target_label=f"{product.sku} - {product.name}",
            details={"sku": product.sku, "price": str(product.price)},
            request=self.request,
        )

    def perform_update(self, serializer):
        product = serializer.save()
        log_audit_event(
            actor=self.request.user,
            action=AuditLog.ACTION_PRODUCT_UPDATED,
            target_type="product",
            target_id=str(product.id),
            target_label=f"{product.sku} - {product.name}",
            details={"sku": product.sku, "price": str(product.price)},
            request=self.request,
        )

    def destroy(self, request, *args, **kwargs):
        from inventory.models import StockMovement
        from orders.models import OrderItem

        product = self.get_object()
        if OrderItem.objects.filter(product=product).exists():
            return Response(
                {
                    "detail": (
                        f"Cannot delete {product.sku} because it is referenced in existing orders. "
                        "Disable the product instead."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )
        try:
            with transaction.atomic():
                # Delete stock movements for non-ordered products so catalog cleanup works cleanly.
                StockMovement.objects.filter(product=product).delete()
                product.delete()
        except ProtectedError:
            return Response(
                {
                    "detail": (
                        f"Cannot delete {product.sku} because it is referenced by other records. "
                        "Disable the product instead."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], url_path="toggle-active")
    def toggle_active(self, request, pk=None):
        product = self.get_object()
        product.is_active = not product.is_active
        product.save(update_fields=["is_active", "updated_at"])
        return Response(self.get_serializer(product).data, status=status.HTTP_200_OK)


class CatalogSummaryView(APIView):
    """High-level Catalog & low-stock KPIs for the dashboard and SKU console."""

    permission_classes = [HasPermission("sku.view")]

    def get(self, request):
        products = list(Product.objects.prefetch_related("stock_levels").all())
        low_stock = 0
        out_of_stock = 0
        active_count = 0
        for p in products:
            if p.is_active:
                active_count += 1
            levels = list(p.stock_levels.all())
            on_hand = sum(sl.quantity for sl in levels)
            reserved = sum(sl.reserved_quantity for sl in levels)
            reorder = max((sl.reorder_level for sl in levels), default=0)
            avail = max(0, on_hand - reserved)
            if p.is_active and avail == 0:
                out_of_stock += 1
            if p.is_active and avail <= reorder:
                low_stock += 1

        return Response(
            {
                "total_products": len(products),
                "active_products": active_count,
                "low_stock_count": low_stock,
                "out_of_stock_count": out_of_stock,
                "total_categories": Category.objects.count(),
                "total_brands": Brand.objects.count(),
            },
            status=status.HTTP_200_OK,
        )


class PublicCatalogProductsView(APIView):
    """Read-only public product catalog for the Vidhyum commercial storefront."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        qs = (
            Product.objects.filter(is_active=True)
            .select_related("brand", "category", "family")
            .prefetch_related("images", "stock_levels", "attribute_values__attribute")
            .order_by("sort_order", "id")
        )
        serializer = ProductSerializer(qs, many=True)
        return Response({"products": serializer.data}, status=status.HTTP_200_OK)


class CatalogSyncFrappeView(APIView):
    """Sync all Django catalog Products into Frappe ERPNext as Item records."""

    permission_classes = [HasPermission("sku.manage")]

    def post(self, request):
        config = _get_frappe_config()
        if not config:
            return Response(
                {"error": "Frappe integration is not configured."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        frappe_url, api_key, api_secret = config
        headers = {
            "Authorization": f"token {api_key}:{api_secret}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

        created, updated, failed = 0, 0, []
        products = Product.objects.select_related("brand", "category").all()

        for p in products:
            payload = {
                "item_code": p.sku,
                "item_name": p.name,
                "item_group": "Products",
                "stock_uom": p.unit or "Nos",
                "is_stock_item": 1,
                "standard_rate": float(p.price),
                "description": f"{p.brand.name} · {p.category.name}" + (f"\n{p.description}" if p.description else ""),
            }
            try:
                chk = requests.get(f"{frappe_url}/api/resource/Item/{p.sku}", headers=headers, timeout=8)
                if chk.status_code == 200:
                    r = requests.put(
                        f"{frappe_url}/api/resource/Item/{p.sku}",
                        json={"item_name": p.name, "standard_rate": float(p.price), "description": payload["description"]},
                        headers=headers,
                        timeout=8,
                    )
                    r.raise_for_status()
                    updated += 1
                else:
                    r = requests.post(
                        f"{frappe_url}/api/resource/Item",
                        json=payload,
                        headers=headers,
                        timeout=8,
                    )
                    r.raise_for_status()
                    created += 1
            except requests.RequestException as exc:
                failed.append({"sku": p.sku, "error": _extract_frappe_error(exc)})

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_PRODUCT_UPDATED,
            target_type="frappe_sync",
            target_id="catalog",
            target_label="Catalog -> Frappe Items Sync",
            details={"created": created, "updated": updated, "failed": len(failed)},
            request=request,
        )
        return Response(
            {"created": created, "updated": updated, "failed": failed},
            status=status.HTTP_200_OK,
        )


class ProductImageUploadView(APIView):
    """Upload a product image to both Buyer Storefront and Admin Console public/products/."""

    permission_classes = [HasPermission("sku.manage")]

    def post(self, request):
        upload = request.FILES.get("file") or request.FILES.get("image")
        if not upload:
            return Response({"detail": "No image file provided."}, status=status.HTTP_400_BAD_REQUEST)

        import re
        import uuid
        from pathlib import Path
        from django.conf import settings

        ext = Path(upload.name).suffix.lower()
        if ext not in {".png", ".jpg", ".jpeg", ".webp", ".svg"}:
            return Response(
                {"detail": "Unsupported file type. Use PNG, JPG, JPEG, WEBP, or SVG."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if upload.size > 5 * 1024 * 1024:
            return Response(
                {"detail": "Image must be 5 MB or smaller."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(upload.name).stem).strip("-")[:40] or "product"
        filename = f"{stem}-{uuid.uuid4().hex[:6]}{ext}"

        repo_root = Path(settings.BASE_DIR).parent
        targets = [
            repo_root / "public" / "products" / filename,
            repo_root / "admin-dashboard" / "public" / "products" / filename,
        ]
        raw_bytes = upload.read()
        for target in targets:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw_bytes)

        return Response({"url": f"/products/{filename}", "filename": filename}, status=status.HTTP_201_CREATED)