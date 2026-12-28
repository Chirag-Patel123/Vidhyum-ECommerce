"""Live Business Dashboard analytics endpoint backed by the shared Django DB."""
from __future__ import annotations

from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from shop.models import QuoteRequest

from .models import Order, OrderItem

User = get_user_model()

VALID_RANGES = {
    "30": 30,
    "90": 90,
    "180": 180,
    "365": 365,
    "all": 3650,
}


def _pct_change(current: float, previous: float) -> float:
    if previous <= 0:
        return 100.0 if current > 0 else 0.0
    return round(((current - previous) / previous) * 100, 1)


def _group_top_with_other(counter: dict[str, Decimal], top_n: int = 3, other_label: str = "Other") -> list[dict]:
    items = sorted(counter.items(), key=lambda x: x[1], reverse=True)
    total = sum((v for _, v in items), Decimal("0"))
    if total <= 0:
        return []
    head = items[:top_n]
    tail = items[top_n:]
    out = [
        {
            "name": name,
            "revenue": float(round(val, 2)),
            "percent": round(float((val / total) * 100)),
        }
        for name, val in head
    ]
    tail_sum = sum((v for _, v in tail), Decimal("0"))
    if tail_sum > 0:
        out.append(
            {
                "name": other_label,
                "revenue": float(round(tail_sum, 2)),
                "percent": max(0, 100 - sum(x["percent"] for x in out)),
            }
        )
    return out


class BusinessDashboardView(APIView):
    """Single aggregated payload for the Business Dashboard UI."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        range_key = str(request.query_params.get("days") or "90").lower()
        days = VALID_RANGES.get(range_key, 90)
        granularity = str(request.query_params.get("granularity") or "month").lower()
        if granularity not in {"month", "quarter", "year"}:
            granularity = "month"

        now = timezone.now()
        start = now - timedelta(days=days)
        prev_start = start - timedelta(days=days)

        non_cancelled = Order.objects.exclude(
            status__in=[Order.Status.CANCELLED, Order.Status.PAYMENT_REJECTED]
        )

        # Current period & previous period orders
        cur_orders_qs = Order.objects.filter(created_at__gte=start)
        cur_valid_qs = non_cancelled.filter(created_at__gte=start)
        prev_valid_qs = non_cancelled.filter(created_at__gte=prev_start, created_at__lt=start)

        cur_revenue = sum((o.total for o in cur_valid_qs), Decimal("0"))
        prev_revenue = sum((o.total for o in prev_valid_qs), Decimal("0"))
        cur_order_count = cur_orders_qs.count()
        prev_order_count = Order.objects.filter(created_at__gte=prev_start, created_at__lt=start).count()

        # Total customers (buyers)
        total_customers = User.objects.filter(role__slug="buyer").count()
        cur_customers = User.objects.filter(role__slug="buyer", created_at__gte=start).count()
        prev_customers = User.objects.filter(role__slug="buyer", created_at__gte=prev_start, created_at__lt=start).count()

        # Order items in period
        cur_items = list(
            OrderItem.objects.filter(order__in=cur_valid_qs)
            .select_related("product", "product__brand", "product__category")
        )
        prev_items = OrderItem.objects.filter(order__in=prev_valid_qs)

        units_sold = sum(i.quantity for i in cur_items)
        prev_units_sold = sum(prev_items.values_list("quantity", flat=True))
        valid_count = cur_valid_qs.count()
        aov = float(round(cur_revenue / valid_count, 2)) if valid_count > 0 else 0.0

        # Quotations
        cur_quotes = QuoteRequest.objects.filter(created_at__gte=start)
        prev_quotes = QuoteRequest.objects.filter(created_at__gte=prev_start, created_at__lt=start)
        total_quotes = cur_quotes.count()
        prev_quote_count = prev_quotes.count()

        # Revenue Trend (grouped by month / quarter / year)
        trend_buckets: dict[tuple, dict] = {}
        for o in cur_valid_qs.order_by("created_at"):
            dt = timezone.localtime(o.created_at)
            if granularity == "month":
                key = (dt.year, dt.month)
                label = dt.strftime("%b") if days <= 365 else dt.strftime("%b %y")
            elif granularity == "quarter":
                q = (dt.month - 1) // 3 + 1
                key = (dt.year, q)
                label = f"Q{q} {str(dt.year)[-2:]}"
            else:
                key = (dt.year,)
                label = str(dt.year)
            bucket = trend_buckets.setdefault(key, {"label": label, "revenue": Decimal("0"), "orders": 0})
            bucket["revenue"] += o.total
            bucket["orders"] += 1

        revenue_trend = [
            {
                "label": v["label"],
                "revenue": float(round(v["revenue"], 2)),
                "orders": v["orders"],
            }
            for _, v in sorted(trend_buckets.items())
        ]

        # Brand-wise & Category-wise Sales + Top Selling Products
        brand_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
        category_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
        product_agg: dict[str, dict] = {}

        for item in cur_items:
            line_total = item.line_total or (item.unit_price * item.quantity)
            brand_name = (
                item.brand_name
                or (item.product.brand.name if item.product_id and item.product.brand_id else "")
                or "Other"
            )
            cat_name = (
                item.product.category.name
                if item.product_id and item.product.category_id
                else "Others"
            )
            brand_totals[brand_name] += line_total
            category_totals[cat_name] += line_total

            sku = item.sku or (item.product.sku if item.product_id else "—")
            entry = product_agg.setdefault(
                sku,
                {
                    "name": item.name or (item.product.name if item.product_id else sku),
                    "sku": sku,
                    "units_sold": 0,
                    "revenue": Decimal("0"),
                },
            )
            entry["units_sold"] += item.quantity
            entry["revenue"] += line_total

        top_products = [
            {
                "name": v["name"],
                "sku": v["sku"],
                "units_sold": v["units_sold"],
                "revenue": float(round(v["revenue"], 2)),
            }
            for v in sorted(product_agg.values(), key=lambda x: x["revenue"], reverse=True)[:5]
        ]

        # Order Status Breakdown
        status_buckets = {
            "Delivered": 0,
            "Shipped": 0,
            "Processing": 0,
            "Pending": 0,
            "Cancelled": 0,
        }
        for s in cur_orders_qs.values_list("status", flat=True):
            if s == Order.Status.DELIVERED:
                status_buckets["Delivered"] += 1
            elif s == Order.Status.IN_TRANSIT:
                status_buckets["Shipped"] += 1
            elif s in {Order.Status.CONFIRMED, Order.Status.PROCESSING, Order.Status.PACKED}:
                status_buckets["Processing"] += 1
            elif s in {Order.Status.CANCELLED, Order.Status.PAYMENT_REJECTED}:
                status_buckets["Cancelled"] += 1
            else:
                status_buckets["Pending"] += 1

        order_status_total = sum(status_buckets.values())
        order_status = [
            {
                "name": k,
                "count": v,
                "percent": round((v / order_status_total) * 100) if order_status_total else 0,
            }
            for k, v in status_buckets.items()
        ]

        # Payment Analytics
        pay_buckets: dict[str, Decimal] = {
            "Paid": Decimal("0"),
            "Pending": Decimal("0"),
            "PO / COD": Decimal("0"),
            "Failed": Decimal("0"),
        }
        for ps, total in cur_orders_qs.values_list("payment_status", "total"):
            if ps == Order.PaymentStatus.PAID:
                pay_buckets["Paid"] += total
            elif ps in {Order.PaymentStatus.PO_PENDING, Order.PaymentStatus.COD_PENDING}:
                pay_buckets["PO / COD"] += total
            elif ps in {Order.PaymentStatus.REJECTED, Order.PaymentStatus.REFUNDED}:
                pay_buckets["Failed"] += total
            else:
                pay_buckets["Pending"] += total

        pay_total = sum(pay_buckets.values(), Decimal("0"))
        payment_analytics = [
            {
                "name": k,
                "amount": float(round(v, 2)),
                "percent": round(float((v / pay_total) * 100)) if pay_total > 0 else 0,
            }
            for k, v in pay_buckets.items()
        ]

        # Quotation Performance
        quoted_qs = cur_quotes.select_related("product")
        quoted_value = Decimal("0")
        approved_quotes = 0
        for q in quoted_qs:
            if q.status in {QuoteRequest.Status.QUOTED, QuoteRequest.Status.CLOSED}:
                approved_quotes += 1
            if q.product_id and q.product.price:
                quoted_value += q.product.price * q.quantity

        conversion_rate = round((approved_quotes / total_quotes) * 100) if total_quotes > 0 else 0

        return Response(
            {
                "days": days,
                "granularity": granularity,
                "kpis": {
                    "total_revenue": float(round(cur_revenue, 2)),
                    "revenue_change": _pct_change(float(cur_revenue), float(prev_revenue)),
                    "total_orders": cur_order_count,
                    "orders_change": _pct_change(cur_order_count, prev_order_count),
                    "total_customers": total_customers,
                    "customers_change": _pct_change(cur_customers, prev_customers),
                    "units_sold": units_sold,
                    "units_change": _pct_change(units_sold, prev_units_sold),
                    "average_order_value": aov,
                    "total_quotations": total_quotes,
                    "quotations_change": _pct_change(total_quotes, prev_quote_count),
                },
                "revenue_trend": revenue_trend,
                "brand_sales": _group_top_with_other(brand_totals, top_n=3, other_label="Other"),
                "category_sales": _group_top_with_other(category_totals, top_n=4, other_label="Others"),
                "top_products": top_products,
                "order_status": order_status,
                "order_status_total": order_status_total,
                "payment_analytics": payment_analytics,
                "payment_total": float(round(pay_total, 2)),
                "quotation_performance": {
                    "total": total_quotes,
                    "quoted_value": float(round(quoted_value, 2)),
                    "approved": approved_quotes,
                    "conversion_rate": conversion_rate,
                },
            }
        )
