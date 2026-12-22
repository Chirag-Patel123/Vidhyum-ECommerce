from __future__ import annotations

from django.urls import path

from .views import (
    RiderDetailView,
    RiderLocationView,
    RiderUpdateView,
    ShopAddressDetailView,
    ShopAddressesView,
    ShopHealthView,
    ShopLoginView,
    ShopMeView,
    ShopOrderDetailView,
    ShopOrderFeedbackView,
    ShopOrderInvoiceView,
    ShopOrderPayView,
    ShopOrderTrackingView,
    ShopOrdersView,
    ShopPaymentsConfigView,
    ShopProductTiersView,
    ShopProductsView,
    ShopProfileView,
    ShopRegisterView,
)

urlpatterns = [
    path("health", ShopHealthView.as_view(), name="shop-health"),
    path("auth/login", ShopLoginView.as_view(), name="shop-login"),
    path("auth/register", ShopRegisterView.as_view(), name="shop-register"),
    path("auth/me", ShopMeView.as_view(), name="shop-me"),
    path("account/profile", ShopProfileView.as_view(), name="shop-profile"),
    path("account/addresses", ShopAddressesView.as_view(), name="shop-addresses"),
    path("account/addresses/<int:pk>", ShopAddressDetailView.as_view(), name="shop-address-detail"),
    path("products", ShopProductsView.as_view(), name="shop-products"),
    path("products/<str:prod_id>/tiers", ShopProductTiersView.as_view(), name="shop-product-tiers"),
    path("payments/config", ShopPaymentsConfigView.as_view(), name="shop-payments-config"),
    path("orders", ShopOrdersView.as_view(), name="shop-orders"),
    path("orders/<str:order_id>", ShopOrderDetailView.as_view(), name="shop-order-detail"),
    path("orders/<str:order_id>/pay", ShopOrderPayView.as_view(), name="shop-order-pay"),
    path("orders/<str:order_id>/invoice", ShopOrderInvoiceView.as_view(), name="shop-order-invoice"),
    path("orders/<str:order_id>/tracking", ShopOrderTrackingView.as_view(), name="shop-order-tracking"),
    path("orders/<str:order_id>/feedback", ShopOrderFeedbackView.as_view(), name="shop-order-feedback"),
    path("rider/<str:token>", RiderDetailView.as_view(), name="rider-detail"),
    path("rider/<str:token>/location", RiderLocationView.as_view(), name="rider-location"),
    path("rider/<str:token>/update", RiderUpdateView.as_view(), name="rider-update"),
]
