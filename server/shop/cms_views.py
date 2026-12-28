"""CMS Banner endpoints: Admin CRUD (/api/v1/cms/banners/) & Public (/api/cms/banners)."""
from __future__ import annotations

from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import CmsBanner, CmsSiteSettings


class CmsBannerSerializer(serializers.ModelSerializer):
    class Meta:
        model = CmsBanner
        fields = [
            "id",
            "title",
            "subtitle",
            "placement",
            "image_url",
            "mobile_image_url",
            "cta_text",
            "cta_link",
            "bg_color",
            "text_color",
            "start_date",
            "end_date",
            "sort_order",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]


class CmsBannerAdminViewSet(viewsets.ModelViewSet):
    """Admin CRUD for storefront hoardings, hero slides, strips, and popups."""

    serializer_class = CmsBannerSerializer
    queryset = CmsBanner.objects.all()
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        qs = CmsBanner.objects.all()
        placement = (self.request.query_params.get("placement") or "").strip()
        if placement:
            qs = qs.filter(placement=placement)
        return qs.order_by("placement", "sort_order", "-created_at")


class PublicCmsBannersView(APIView):
    """Public storefront endpoint returning only active & currently scheduled banners."""

    permission_classes = [AllowAny]

    def get(self, request):
        now = timezone.now()
        qs = (
            CmsBanner.objects.filter(is_active=True)
            .filter(Q(start_date__isnull=True) | Q(start_date__lte=now))
            .filter(Q(end_date__isnull=True) | Q(end_date__gte=now))
            .order_by("placement", "sort_order", "-created_at")
        )
        placement = (request.query_params.get("placement") or "").strip()
        if placement:
            qs = qs.filter(placement=placement)
        data = CmsBannerSerializer(qs, many=True).data
        return Response({"banners": data})


class CmsSiteSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = CmsSiteSettings
        fields = [
            "id",
            "header_logo_url",
            "footer_logo_url",
            "footer_description",
            "footer_categories_limit",
            "quick_links",
            "contact_email",
            "contact_phone",
            "contact_hours",
            "copyright_text",
            "updated_at",
        ]
        read_only_fields = ["id", "updated_at"]


class CmsSiteSettingsAdminView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(CmsSiteSettingsSerializer(CmsSiteSettings.get_solo()).data)

    def patch(self, request):
        obj = CmsSiteSettings.get_solo()
        serializer = CmsSiteSettingsSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class PublicCmsSiteSettingsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(CmsSiteSettingsSerializer(CmsSiteSettings.get_solo()).data)
