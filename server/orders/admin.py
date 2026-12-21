from django.contrib import admin

from .models import Address, Invoice, Order, OrderItem, OrderStatusHistory, Payment


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0


class StatusHistoryInline(admin.TabularInline):
    model = OrderStatusHistory
    extra = 0
    readonly_fields = ("created_at",)


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("order_number", "customer_name", "total", "payment_method", "payment_status", "status", "created_at")
    list_filter = ("status", "payment_status", "payment_method")
    search_fields = ("order_number", "customer_email", "customer_name")
    readonly_fields = ("order_number",)
    inlines = [OrderItemInline, StatusHistoryInline]


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("order", "method", "amount", "status", "gateway_payment_id", "utr", "verified_at")
    list_filter = ("method", "status")
    search_fields = ("order__order_number", "gateway_payment_id", "utr")


@admin.register(Address)
class AddressAdmin(admin.ModelAdmin):
    list_display = ("user", "label", "city", "pin_code", "is_default")
    search_fields = ("user__email", "city", "pin_code")


admin.site.register(Invoice)
