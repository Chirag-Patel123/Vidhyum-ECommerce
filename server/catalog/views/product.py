from __future__ import annotations

from django.db.models import Q
from rest_framework.decorators import action
from rest_framework import status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from rbac.permissions import HasPermission
from rbac.audit import log_audit_event
from rbac.models import AuditLog

from ..models import Brand, Category, Product
from ..serializers import ProductSerializer
from ..services.variants import create_variants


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
            .prefetch_related("images", "stock_levels", "additional_categories", "attribute_values__attribute")
            .all()
        )
        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(sku__icontains=search)
                | Q(product_code__icontains=search)
                | Q(name__icontains=search)
                | Q(brand__name__icontains=search)
                | Q(category__name__icontains=search)
            )
        category_id = self.request.query_params.get("category")
        if category_id:
            qs = qs.filter(
                Q(category_id=category_id) | Q(additional_categories__id=category_id)
            ).distinct()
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

    @action(detail=True, methods=["post"])
    def variants(self, request, pk=None):
        created = create_variants(self.get_object(), request.data.get("rows"), request)
        return Response({"created": len(created)}, status=status.HTTP_201_CREATED)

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
        old_code = serializer.instance.product_code
        tracked = ("selling_method", "supply_method", "is_active")
        before = {f: getattr(serializer.instance, f) for f in tracked}
        product = serializer.save()
        changes = {f: [before[f], getattr(product, f)] for f in tracked if before[f] != getattr(product, f)}
        log_audit_event(
            actor=self.request.user,
            action=AuditLog.ACTION_PRODUCT_UPDATED,
            target_type="product",
            target_id=str(product.id),
            target_label=f"{product.sku} - {product.name}",
            details={"sku": product.sku, "old_product_code": old_code, "product_code": product.product_code, "price": str(product.price), "changes": changes},
            request=self.request,
        )

    def destroy(self, request, *args, **kwargs):
        from django.db.models import ProtectedError

        instance = self.get_object()
        try:
            self.perform_destroy(instance)
        except ProtectedError:
            return Response(
                {
                    "detail": (
                        f"Cannot permanently delete {instance.sku} because it is linked to "
                        "stock movements, orders, or other business records. "
                        "Unpublish it instead to stop future sales and preserve history."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], url_path="toggle-active")
    def toggle_active(self, request, pk=None):
        product = self.get_object()
        if not product.is_active and not product.images.exists():
            return Response(
                {"detail": "Add a product image before publishing."}, status=status.HTTP_400_BAD_REQUEST
            )
        product.is_active = not product.is_active
        product.save(update_fields=["is_active", "updated_at"])
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_PRODUCT_UPDATED,
            target_type="product",
            target_id=str(product.id),
            target_label=f"{product.sku} - {product.name}",
            details={"changes": {"is_active": [not product.is_active, product.is_active]}},
            request=request,
        )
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
            stocked = p.supply_method == "stocked"
            if stocked and avail == 0:
                out_of_stock += 1
            elif stocked and avail <= reorder:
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