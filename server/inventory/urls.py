from __future__ import annotations

from django.urls import path

from .warehouses import WarehouseViewSet
from .inward import InwardViewSet
from .outward import OutwardViewSet, StockReservationListView
from .adjustments import AdjustmentViewSet
from .transfers import TransferViewSet
from .views import StockAdjustView, StockLevelListView, StockMovementListView

urlpatterns = [
    path("inwards/", InwardViewSet.as_view({"get": "list", "post": "create"}), name="inventory-inwards"),
    path("inwards/<int:pk>/", InwardViewSet.as_view({"patch": "partial_update", "delete": "destroy"}), name="inventory-inward"),
    path("inwards/<int:pk>/confirm/", InwardViewSet.as_view({"post": "confirm"}), name="inventory-inward-confirm"),
    path("outwards/", OutwardViewSet.as_view({"get": "list", "post": "create"}), name="inventory-outwards"),
    path("outwards/<int:pk>/", OutwardViewSet.as_view({"patch": "partial_update", "delete": "destroy"}), name="inventory-outward"),
    path("outwards/<int:pk>/confirm/", OutwardViewSet.as_view({"post": "confirm"}), name="inventory-outward-confirm"),
    path("transfers/", TransferViewSet.as_view({"get": "list", "post": "create"}), name="inventory-transfers"),
    path("transfers/<int:pk>/", TransferViewSet.as_view({"patch": "partial_update", "delete": "destroy"}), name="inventory-transfer"),
    path("transfers/<int:pk>/approve/", TransferViewSet.as_view({"post": "approve"}), name="inventory-transfer-approve"),
    path("transfers/<int:pk>/dispatch/", TransferViewSet.as_view({"post": "dispatch_transfer"}), name="inventory-transfer-dispatch"),
    path("transfers/<int:pk>/receive/", TransferViewSet.as_view({"post": "receive"}), name="inventory-transfer-receive"),
    path("transfers/<int:pk>/resolve/", TransferViewSet.as_view({"post": "resolve"}), name="inventory-transfer-resolve"),
    path("transfers/<int:pk>/cancel/", TransferViewSet.as_view({"post": "cancel"}), name="inventory-transfer-cancel"),
    path("adjustments/", AdjustmentViewSet.as_view({"get": "list", "post": "create"}), name="inventory-adjustments"),
    path("adjustments/<int:pk>/", AdjustmentViewSet.as_view({"patch": "partial_update", "delete": "destroy"}), name="inventory-adjustment"),
    path("adjustments/<int:pk>/submit/", AdjustmentViewSet.as_view({"post": "submit"}), name="inventory-adjustment-submit"),
    path("adjustments/<int:pk>/approve/", AdjustmentViewSet.as_view({"post": "approve"}), name="inventory-adjustment-approve"),
    path("adjustments/<int:pk>/reject/", AdjustmentViewSet.as_view({"post": "reject"}), name="inventory-adjustment-reject"),
    path("reservations/", StockReservationListView.as_view(), name="inventory-reservations"),
    path("warehouses/", WarehouseViewSet.as_view({"get": "list", "post": "create"}), name="inventory-warehouses"),
    path("warehouses/<int:pk>/", WarehouseViewSet.as_view({"patch": "partial_update"}), name="inventory-warehouse"),
    path("stock-levels/", StockLevelListView.as_view(), name="inventory-stock-levels"),
    path("stock-levels/<int:pk>/adjust/", StockAdjustView.as_view(), name="inventory-stock-adjust"),
    path("movements/", StockMovementListView.as_view(), name="inventory-movements"),
]