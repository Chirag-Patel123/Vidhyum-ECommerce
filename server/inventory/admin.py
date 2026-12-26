from django.contrib import admin

from .models import (
    BillOfMaterialItem,
    Material,
    MaterialRequest,
    MaterialRequestItem,
    MaterialStock,
    StockLevel,
    StockMovement,
    Supplier,
    Warehouse,
)


@admin.register(Warehouse)
class WarehouseAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "is_active")


@admin.register(StockLevel)
class StockLevelAdmin(admin.ModelAdmin):
    list_display = ("product", "warehouse", "quantity", "reserved_quantity", "reorder_level")
    list_filter = ("warehouse",)
    search_fields = ("product__sku", "product__name")


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ("created_at", "product", "warehouse", "movement_type", "quantity_change", "balance_after")
    list_filter = ("movement_type", "warehouse")
    search_fields = ("product__sku", "reference")

    # append-only ledger: view it, never edit it
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ("name", "supplier_type", "group", "email", "is_active")
    search_fields = ("name", "email")


@admin.register(Material)
class MaterialAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "kind", "unit", "unit_cost", "preferred_supplier")
    list_filter = ("kind",)
    search_fields = ("code", "name")


admin.site.register(MaterialStock)
admin.site.register(BillOfMaterialItem)


class MaterialRequestItemInline(admin.TabularInline):
    model = MaterialRequestItem
    extra = 0


@admin.register(MaterialRequest)
class MaterialRequestAdmin(admin.ModelAdmin):
    list_display = ("request_number", "status", "requested_by", "required_by")
    list_filter = ("status",)
    inlines = [MaterialRequestItemInline]


from .models import WarehouseStaff

admin.site.register(WarehouseStaff)