"""Add and edit warehouses. They are never deleted, only made inactive."""
from rest_framework import serializers, viewsets

from rbac.permissions import HasPermission

from .models import Warehouse


class WarehouseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Warehouse
        fields = ["id", "name", "code", "warehouse_type", "address", "is_active"]

    def validate_code(self, value):
        code = value.strip().upper()
        if self.instance and code != self.instance.code:
            raise serializers.ValidationError("Warehouse code cannot be changed.")
        if not self.instance and Warehouse.objects.filter(code__iexact=code).exists():
            raise serializers.ValidationError("This code is already in use.")
        return code

    def validate_is_active(self, value):
        if not value and self.instance and self.instance.code == "MAIN":
            raise serializers.ValidationError("The main warehouse takes shop orders and cannot be inactive.")
        return value


class WarehouseViewSet(viewsets.ModelViewSet):
    serializer_class = WarehouseSerializer
    queryset = Warehouse.objects.all()
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_permissions(self):
        code = "inventory.view" if self.action in {"list", "retrieve"} else "inventory.manage"
        return [HasPermission(code)]