from __future__ import annotations

from django.urls import path

from .views import StockAdjustView, StockLevelListView, StockMovementListView

urlpatterns = [
    path("stock-levels/", StockLevelListView.as_view(), name="inventory-stock-levels"),
    path("stock-levels/<int:pk>/adjust/", StockAdjustView.as_view(), name="inventory-stock-adjust"),
    path("movements/", StockMovementListView.as_view(), name="inventory-movements"),
]
