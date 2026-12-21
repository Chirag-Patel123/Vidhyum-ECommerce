from __future__ import annotations

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import FinanceSummaryView, OrderViewSet, PaymentVerifyView, SalesAnalyticsView

router = DefaultRouter()
router.register("", OrderViewSet, basename="order")

urlpatterns = [
    path("finance/summary/", FinanceSummaryView.as_view(), name="finance-summary"),
    path("sales/analytics/", SalesAnalyticsView.as_view(), name="sales-analytics"),
    path("payments/<int:pk>/verify/", PaymentVerifyView.as_view(), name="payment-verify"),
    path("", include(router.urls)),
]
