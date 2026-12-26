from __future__ import annotations

from django.urls import path

from .workflows import AdjustmentAction, AdjustmentList, TransferAction, TransferList
from .warehouses import WarehouseViewSet
from .inward import InwardViewSet
from .outward import OutwardViewSet, StockReservationListView
from .views import StockAdjustView, StockLevelListView, StockMovementListView

urlpatterns = [
    path("transfers/", TransferList.as_view()),
    path("transfers/<int:pk>/<str:action>/", TransferAction.as_view()),
    path("adjustments/", AdjustmentList.as_view()),
    path("adjustments/<int:pk>/<str:action>/", AdjustmentAction.as_view()),
    path("inwards/", InwardViewSet.as_view({"get": "list", "post": "create"}), name="inventory-inwards"),
    path("inwards/<int:pk>/", InwardViewSet.as_view({"patch": "partial_update", "delete": "destroy"}), name="inventory-inward"),
    path("inwards/<int:pk>/confirm/", InwardViewSet.as_view({"post": "confirm"}), name="inventory-inward-confirm"),
    path("outwards/", OutwardViewSet.as_view({"get": "list", "post": "create"}), name="inventory-outwards"),
    path("outwards/<int:pk>/", OutwardViewSet.as_view({"patch": "partial_update", "delete": "destroy"}), name="inventory-outward"),
    path("outwards/<int:pk>/confirm/", OutwardViewSet.as_view({"post": "confirm"}), name="inventory-outward-confirm"),
    path("reservations/", StockReservationListView.as_view(), name="inventory-reservations"),
    path("warehouses/", WarehouseViewSet.as_view({"get": "list", "post": "create"}), name="inventory-warehouses"),
    path("warehouses/<int:pk>/", WarehouseViewSet.as_view({"patch": "partial_update"}), name="inventory-warehouse"),
    path("stock-levels/", StockLevelListView.as_view(), name="inventory-stock-levels"),
    path("stock-levels/<int:pk>/adjust/", StockAdjustView.as_view(), name="inventory-stock-adjust"),
    path("movements/", StockMovementListView.as_view(), name="inventory-movements"),
]