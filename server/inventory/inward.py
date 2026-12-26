"""Stock Inward: draft, then confirm (which changes stock)."""
from django.db import transaction
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from rbac.permissions import HasPermission

from .models import StockInward, StockInwardLine, StockLevel, StockMovement


class LineSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = StockInwardLine
        fields = ["product", "sku", "received", "accepted", "rejected"]

    def validate(self, row):
        if row["received"] < 1 or row["received"] != row["accepted"] + row.get("rejected", 0):
            raise serializers.ValidationError("Received must be above 0 and equal Accepted + Rejected.")
        if row["product"].supply_method == "made_to_order":
            raise serializers.ValidationError(f"{row['product'].sku} is Made-to-Order and keeps no stock.")
        return row


class InwardSerializer(serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    lines = LineSerializer(many=True, allow_empty=False)
    warehouse_name = serializers.CharField(source="warehouse.name", read_only=True)

    class Meta:
        model = StockInward
        fields = ["id", "number", "inward_date", "inward_type", "warehouse", "warehouse_name",
                  "source_warehouse", "reference", "remarks", "status", "lines"]
        read_only_fields = ["status"]

    def validate(self, attrs):
        def current(name):
            return attrs.get(name, getattr(self.instance, name, None))

        warehouse, source = current("warehouse"), current("source_warehouse")
        if not warehouse.is_active:
            raise serializers.ValidationError({"warehouse": "This warehouse is inactive."})
        if current("inward_type") != "transfer":
            attrs["source_warehouse"] = None
        elif not source or source == warehouse:
            raise serializers.ValidationError({"source_warehouse": "Choose a different source warehouse."})
        products = [row["product"].pk for row in attrs.get("lines", [])]
        if len(set(products)) != len(products):
            raise serializers.ValidationError({"lines": "The same product is entered twice."})
        return attrs

    @transaction.atomic
    def create(self, data):
        lines = data.pop("lines")
        inward = StockInward.objects.create(**data)
        StockInwardLine.objects.bulk_create([StockInwardLine(inward=inward, **row) for row in lines])
        return inward

    @transaction.atomic
    def update(self, inward, data):
        lines = data.pop("lines", None)
        inward = super().update(inward, data)
        if lines is not None:
            inward.lines.all().delete()
            StockInwardLine.objects.bulk_create([StockInwardLine(inward=inward, **row) for row in lines])
        return inward


def _level(product, warehouse):
    StockLevel.objects.get_or_create(product=product, warehouse=warehouse)
    return StockLevel.objects.select_for_update().get(product=product, warehouse=warehouse)


def _move(inward, level, change, kind, user):
    if not change:
        return
    StockMovement.objects.create(
        product=level.product, warehouse=level.warehouse, movement_type=kind, quantity_change=change,
        balance_after=level.quantity, reference=inward.number, created_by=user,
    )


@transaction.atomic
def confirm_inward(pk, user):
    inward = StockInward.objects.select_for_update().get(pk=pk)
    if inward.status != StockInward.Status.DRAFT:
        raise serializers.ValidationError({"detail": "Already confirmed."})
    for line in inward.lines.select_related("product"):
        if line.product.supply_method == "made_to_order":
            raise serializers.ValidationError({"detail": f"{line.product.sku} is Made-to-Order."})
        if inward.source_warehouse:
            source = _level(line.product, inward.source_warehouse)
            free = source.quantity - source.reserved_quantity
            if free < line.received:
                raise serializers.ValidationError(
                    {"detail": f"{line.product.sku}: only {max(free, 0)} available in the source warehouse."}
                )
            source.quantity -= line.received
            source.save(update_fields=["quantity", "updated_at"])
            _move(inward, source, -line.received, StockMovement.Type.TRANSFER_OUT, user)
        level = _level(line.product, inward.warehouse)
        level.quantity += line.accepted
        level.damaged_quantity += line.rejected
        level.save(update_fields=["quantity", "damaged_quantity", "updated_at"])
        _move(inward, level, line.accepted, StockMovement.Type.RECEIPT, user)
    inward.status, inward.confirmed_by = StockInward.Status.CONFIRMED, user
    inward.save(update_fields=["status", "confirmed_by", "updated_at"])
    return inward


class InwardViewSet(viewsets.ModelViewSet):
    serializer_class = InwardSerializer
    queryset = StockInward.objects.select_related("warehouse").prefetch_related("lines__product")
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        codes = {"list": "inventory.view", "retrieve": "inventory.view", "confirm": "inventory.confirm_inward"}
        return [HasPermission(codes.get(self.action, "inventory.manage"))]

    def perform_create(self, serializer):
        serializer.save(received_by=self.request.user)

    def _draft_only(self, inward):
        if inward.status != StockInward.Status.DRAFT:
            raise serializers.ValidationError({"detail": "A confirmed entry cannot be changed."})

    def perform_update(self, serializer):
        self._draft_only(serializer.instance)
        serializer.save()

    def perform_destroy(self, inward):
        self._draft_only(inward)
        inward.delete()

    @action(detail=True, methods=["post"])
    def confirm(self, request, pk=None):
        inward = confirm_inward(self.get_object().pk, request.user)
        return Response({"number": inward.number}, status=status.HTTP_200_OK)