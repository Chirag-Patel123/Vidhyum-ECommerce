from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from rbac.permissions import HasPermission
from rest_framework.permissions import AllowAny

from ..models import Product
from ..serializers import PublicProductSerializer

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
        serializer = PublicProductSerializer(qs, many=True)
        return Response({"products": serializer.data}, status=status.HTTP_200_OK)