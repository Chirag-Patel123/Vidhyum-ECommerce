from __future__ import annotations

from rest_framework import serializers

from .logistics import serialize_shipment
from .models import Invoice, Order, OrderItem, OrderStatusHistory, Payment


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = ["id", "product", "sku", "name", "brand_name", "image_url", "unit_price", "quantity", "line_total"]


class OrderStatusHistorySerializer(serializers.ModelSerializer):
    changed_by_email = serializers.SerializerMethodField()

    class Meta:
        model = OrderStatusHistory
        fields = ["id", "from_status", "to_status", "changed_by", "changed_by_email", "note", "created_at"]

    def get_changed_by_email(self, obj: OrderStatusHistory) -> str:
        return obj.changed_by.email if obj.changed_by else "System"


class PaymentSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="order.order_number", read_only=True)
    customer_name = serializers.CharField(source="order.customer_name", read_only=True)
    customer_email = serializers.CharField(source="order.customer_email", read_only=True)
    order_status = serializers.CharField(source="order.status", read_only=True)
    verified_by_email = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "order",
            "order_number",
            "customer_name",
            "customer_email",
            "order_status",
            "method",
            "amount",
            "currency",
            "status",
            "gateway_order_id",
            "gateway_payment_id",
            "utr",
            "meta",
            "verified_at",
            "verified_by",
            "verified_by_email",
            "created_at",
        ]

    def get_verified_by_email(self, obj: Payment) -> str:
        return obj.verified_by.email if obj.verified_by else ""


class InvoiceSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="order.order_number", read_only=True)
    total = serializers.DecimalField(source="order.total", max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = Invoice
        fields = ["id", "order", "order_number", "invoice_number", "issued_at", "seller_snapshot", "total"]


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    status_history = OrderStatusHistorySerializer(many=True, read_only=True)
    payments = PaymentSerializer(many=True, read_only=True)
    invoice = InvoiceSerializer(read_only=True)
    shipment = serializers.SerializerMethodField()
    item_count = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "order_number",
            "user",
            "customer_name",
            "customer_email",
            "customer_phone",
            "shipping_address",
            "billing_address",
            "billing_same_as_shipping",
            "gstin",
            "subtotal",
            "coupon_code",
            "discount_amount",
            "shipping_fee",
            "total",
            "payment_method",
            "payment_status",
            "payment_summary",
            "payment_meta",
            "status",
            "stock_deducted",
            "estimated_delivery",
            "item_count",
            "items",
            "status_history",
            "payments",
            "invoice",
            "shipment",
            "created_at",
            "updated_at",
        ]

    def get_item_count(self, obj: Order) -> int:
        return sum(i.quantity for i in obj.items.all())

    def get_shipment(self, obj: Order):
        shp = getattr(obj, "shipment", None)
        return serialize_shipment(shp) if shp else None


class OrderStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Order.Status.choices)
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class PaymentVerifySerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approve", "reject"])
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
