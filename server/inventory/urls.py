from __future__ import annotations

from django.urls import path

from .warehouses import WarehouseViewSet
from .views import StockAdjustView, StockLevelListView, StockMovementListView

urlpatterns = [
    path("warehouses/", WarehouseViewSet.as_view({"get": "list", "post": "create"}), name="inventory-warehouses"),
    path("warehouses/<int:pk>/", WarehouseViewSet.as_view({"patch": "partial_update"}), name="inventory-warehouse"),
    path("stock-levels/", StockLevelListView.as_view(), name="inventory-stock-levels"),
    path("stock-levels/<int:pk>/adjust/", StockAdjustView.as_view(), name="inventory-stock-adjust"),
    path("movements/", StockMovementListView.as_view(), name="inventory-movements"),
]