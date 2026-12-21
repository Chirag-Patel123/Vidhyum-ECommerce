from django.contrib import admin

from .models import CartItem, QuoteRequest, WishlistItem


@admin.register(QuoteRequest)
class QuoteRequestAdmin(admin.ModelAdmin):
    list_display = ("id", "company", "part_number", "quantity", "status", "assigned_to", "created_at")
    list_filter = ("status",)
    search_fields = ("company", "email", "part_number")


admin.site.register(CartItem)
admin.site.register(WishlistItem)
