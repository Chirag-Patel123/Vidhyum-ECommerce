"""CMS Banner endpoints: Admin CRUD (/api/v1/cms/banners/) & Public (/api/cms/banners)."""
from __future__ import annotations

from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import CmsBanner, CmsSiteSettings


class CmsBannerSerializer(serializers.ModelSerializer):
    effective_status = serializers.SerializerMethodField()

    class Meta:
        model = CmsBanner
        fields = [
            "id",
            "title",
            "subtitle",
            "badge_text",
            "coupon_code",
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
            "effective_status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "effective_status", "created_at", "updated_at"]

    def get_effective_status(self, obj: CmsBanner) -> str:
        if not obj.is_active:
            return "inactive"
        now = timezone.now()
        if obj.start_date and obj.start_date > now:
            return "scheduled"
        if obj.end_date and obj.end_date < now:
            return "expired"
        return "live"

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if start and end and end < start:
            raise serializers.ValidationError({"end_date": "End date cannot be before start date."})
        return attrs


class CmsBannerAdminViewSet(viewsets.ModelViewSet):
    """Admin CRUD for storefront hoardings, hero slides, sub-banners, strips, and popups."""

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

    @action(detail=True, methods=["post"])
    def duplicate(self, request, pk=None):
        src = self.get_object()
        clone = CmsBanner.objects.create(
            title=f"{src.title} (Copy)"[:160],
            subtitle=src.subtitle,
            badge_text=src.badge_text,
            coupon_code=src.coupon_code,
            placement=src.placement,
            image_url=src.image_url,
            mobile_image_url=src.mobile_image_url,
            cta_text=src.cta_text,
            cta_link=src.cta_link,
            bg_color=src.bg_color,
            text_color=src.text_color,
            start_date=src.start_date,
            end_date=src.end_date,
            sort_order=src.sort_order + 1,
            is_active=False,
        )
        return Response(self.get_serializer(clone).data, status=status.HTTP_201_CREATED)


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
