from __future__ import annotations

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .business_dashboard import BusinessDashboardView
from .returns_views import CouponAdminViewSet, ReturnRequestAdminViewSet
from .views import (
    FinanceSummaryView,
    LogisticsStatusView,
    LogisticsWebhookView,
    OrderAssignAwbView,
    OrderShipmentView,
    OrderTrackingSyncView,
    OrderViewSet,
    PaymentVerifyView,
    SalesAnalyticsView,
)

router = DefaultRouter()
router.register("coupons", CouponAdminViewSet, basename="coupon")
router.register("returns", ReturnRequestAdminViewSet, basename="return-request")
router.register("", OrderViewSet, basename="order")

urlpatterns = [
    path("finance/summary/", FinanceSummaryView.as_view(), name="finance-summary"),
    path("sales/analytics/", SalesAnalyticsView.as_view(), name="sales-analytics"),
    path("business-dashboard/", BusinessDashboardView.as_view(), name="business-dashboard"),
    path("logistics/status/", LogisticsStatusView.as_view(), name="logistics-status"),
    path("webhooks/logistics/", LogisticsWebhookView.as_view(), name="logistics-webhook"),
    path("<int:pk>/shipment/", OrderShipmentView.as_view(), name="order-shipment"),
    path("<int:pk>/tracking/assign-awb/", OrderAssignAwbView.as_view(), name="order-assign-awb"),
    path("<int:pk>/tracking/sync/", OrderTrackingSyncView.as_view(), name="order-tracking-sync"),
    path("payments/<int:pk>/verify/", PaymentVerifyView.as_view(), name="payment-verify"),
    path("", include(router.urls)),
]
