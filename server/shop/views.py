"""Unified Vidhyum Storefront API backed by Django & the single shared database.

Mounted at `/api/` so the Vidhyum buyer site (`vidhyum-ecommerce`) and the
Vidhyum admin console (`user-management/client`) share ONE backend (Django)
and ONE database (`db.sqlite3`).
"""
from __future__ import annotations

import hashlib
import hmac
import os
import uuid
from decimal import Decimal

import requests

from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from catalog.models import Brand, Category, Product
from core.models import CompanyProfile
from inventory.models import StockLevel, StockMovement, Warehouse
from orders.logistics import add_shipment_event, get_logistics_config, serialize_shipment
from orders.models import Address, Invoice, Order, OrderItem, OrderStatusHistory, Payment, Shipment
from orders.views import _ensure_invoice
from rbac.models import Role
from rbac.permissions import HasPermission

from .models import QuoteRequest

User = get_user_model()

ROLE_TO_VIDHYUM = {
    "superadmin": "super_admin",
    "admin": "admin",
    "sku-manager": "sku_manager",
    "warehouse-manager": "staff",
    "materials": "staff",
    "accountant": "accountant",
    "staff": "staff",
    "buyer": "buyer",
}

PAYMENT_METHOD_MAP = {
    "cod": Order.PaymentMethod.COD,
    "upi": Order.PaymentMethod.UPI,
    "bank-transfer": Order.PaymentMethod.BANK_TRANSFER,
    "bank_transfer": Order.PaymentMethod.BANK_TRANSFER,
    "purchase-order": Order.PaymentMethod.PURCHASE_ORDER,
    "purchase_order": Order.PaymentMethod.PURCHASE_ORDER,
    "razorpay": Order.PaymentMethod.RAZORPAY,
}


_LEGACY_SKU_MAP: dict[str, str] | None = None


def _resolve_legacy_sku(legacy_id: str) -> str | None:
    """Map legacy storefront IDs (e.g. 'prod-11') to Django Product SKUs."""
    global _LEGACY_SKU_MAP
    if _LEGACY_SKU_MAP is None:
        _LEGACY_SKU_MAP = {}
        try:
            import json
            from pathlib import Path
            from django.conf import settings

            p = Path(settings.BASE_DIR).parent / "src" / "data" / "products.json"
            if p.exists():
                for row in json.loads(p.read_text(encoding="utf-8")):
                    rid = str(row.get("id") or "").strip()
                    sku = str(row.get("sku") or "").strip().upper()
                    if rid and sku:
                        _LEGACY_SKU_MAP[rid] = sku
        except Exception:
            pass
    return _LEGACY_SKU_MAP.get(legacy_id)


def _public_user(user) -> dict:
    role_obj = getattr(user, "role", None)
    role_slug = role_obj.slug if role_obj else "buyer"
    role_name = role_obj.name if role_obj else "Buyer"
    return {
        "id": user.id,
        "name": user.full_name or user.email.split("@")[0],
        "fullName": user.full_name or user.email.split("@")[0],
        "email": user.email,
        "phone": getattr(user, "phone", "") or "",
        "company": getattr(user, "department", "") or "",
        "role": ROLE_TO_VIDHYUM.get(role_slug, role_slug),
        "roleLabel": role_name,
        "permissions": list(user.get_permission_codes()) if hasattr(user, "get_permission_codes") else [],
        "createdAt": user.created_at.isoformat() if getattr(user, "created_at", None) else None,
    }


def _serialize_product(p: Product) -> dict:
    images_qs = list(p.images.all().order_by("-is_primary", "sort_order", "id"))
    image_urls = [img.url for img in images_qs]
    primary_url = image_urls[0] if image_urls else "/products/prod-11.jpg"
    stock_qty = sum(
        sl.quantity - sl.reserved_quantity
        for sl in p.stock_levels.all()
        if sl.warehouse and sl.warehouse.is_active
    )
    stock_qty = max(0, stock_qty)
    return {
        "id": str(p.id),
        "sku": p.sku,
        "name": p.name,
        "brand": p.brand.name if p.brand else "",
        "category": p.category.slug if p.category else "general",
        "categoryName": p.category.name if p.category else "General",
        "price": float(p.price),
        "originalPrice": float(p.original_price) if p.original_price is not None else None,
        "image": primary_url,
        "images": image_urls or [primary_url],
        "specs": p.specs or {},
        "description": p.description or p.name,
        "applications": p.applications or [],
        "inStock": bool(p.is_active and stock_qty > 0),
        "stockQuantity": stock_qty,
        "rating": float(p.rating or 0),
        "reviewCount": int(p.review_count or 0),
        "datasheetUrl": p.datasheet_url or "#",
        "isPopular": bool(p.is_popular),
        "familyId": p.family_id,
        "attributes": {v.attribute.name: v.value for v in p.attribute_values.all()},
    }
    


def _serialize_address(a: Address) -> dict:
    return {
        "id": str(a.id),
        "label": a.label,
        "firstName": a.first_name,
        "lastName": a.last_name,
        "company": a.company,
        "address": a.street,
        "city": a.city,
        "state": a.state,
        "pinCode": a.pin_code,
        "phone": a.phone,
        "isDefault": a.is_default,
    }


def _serialize_order(o: Order) -> dict:
    ship = o.shipping_address or {}
    bill = o.billing_address or {}
    return {
        "id": o.order_number,
        "orderNumber": o.order_number,
        "dbId": o.id,
        "status": o.status,
        "paymentMethod": o.payment_method,
        "paymentStatus": o.payment_status,
        "subtotal": float(o.subtotal),
        "couponCode": o.coupon_code or "",
        "discountAmount": float(o.discount_amount or 0),
        "shippingFee": float(o.shipping_fee),
        "total": float(o.total),
        "gstin": o.gstin,
        "createdAt": o.created_at.isoformat(),
        "customer": {
            "name": o.customer_name,
            "email": o.customer_email,
            "phone": o.customer_phone,
        },
        "shipping": {
            "firstName": ship.get("first_name", ""),
            "lastName": ship.get("last_name", ""),
            "company": ship.get("company", ""),
            "address": ship.get("street", ""),
            "city": ship.get("city", ""),
            "state": ship.get("state", ""),
            "pinCode": ship.get("pin_code", ""),
            "phone": ship.get("phone", ""),
        },
        "billing": {
            "firstName": bill.get("first_name", ""),
            "lastName": bill.get("last_name", ""),
            "company": bill.get("company", ""),
            "address": bill.get("street", ""),
            "city": bill.get("city", ""),
            "state": bill.get("state", ""),
            "pinCode": bill.get("pin_code", ""),
            "phone": bill.get("phone", ""),
            "sameAsShipping": o.billing_same_as_shipping,
            "gstin": o.gstin,
        },
        "items": [
            {
                "id": str(it.id),
                "productId": str(it.product_id) if it.product_id else "",
                "sku": it.sku,
                "name": it.name,
                "price": float(it.unit_price),
                "unitPrice": float(it.unit_price),
                "quantity": it.quantity,
                "lineTotal": float(it.line_total),
                "image": it.image_url or "",
            }
            for it in o.items.all()
        ],
    }


def _find_order_for_user(user, order_id: str) -> Order | None:
    qs = Order.objects.select_related("invoice").prefetch_related("items", "payments")
    if getattr(user, "role", None) and user.role.slug == "buyer":
        qs = qs.filter(user=user)
    order = qs.filter(order_number=order_id).first()
    if not order and str(order_id).isdigit():
        order = qs.filter(pk=int(order_id)).first()
    return order


def _make_token(user) -> str:
    return str(RefreshToken.for_user(user).access_token)


# --------------------------------------------------------------------------
# Health & Auth
# --------------------------------------------------------------------------
class ShopHealthView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        from django.conf import settings

        smtp_configured = bool(
            (getattr(settings, "EMAIL_HOST", "") or "").strip()
            and (getattr(settings, "EMAIL_BACKEND", "") or "").endswith("smtp.EmailBackend")
        )
        return Response({"ok": True, "backend": "django", "smtpConfigured": smtp_configured})


class ShopLoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        email = (request.data.get("email") or "").strip().lower()
        password = request.data.get("password") or ""
        if not email or not password:
            return Response({"message": "Email and password are required."}, status=status.HTTP_400_BAD_REQUEST)
        user = authenticate(request, email=email, password=password)
        if not user:
            user_obj = User.objects.filter(email__iexact=email).first()
            if user_obj and user_obj.check_password(password):
                user = user_obj
        if not user:
            return Response({"message": "Invalid email or password."}, status=status.HTTP_401_UNAUTHORIZED)
        if not user.is_active:
            return Response({"message": "Your account is inactive."}, status=status.HTTP_403_FORBIDDEN)
        return Response({"token": _make_token(user), "user": _public_user(user)})


class ShopRegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        email = (request.data.get("email") or "").strip().lower()
        password = request.data.get("password") or ""
        email = (request.data.get("email") or "").strip().lower()
        password = request.data.get("password") or ""
        name = (request.data.get("name") or request.data.get("fullName") or "").strip()
        phone = (request.data.get("phone") or "").strip()
        verification_token = str(request.data.get("verificationToken") or "").strip()

        if verification_token and not email:
            from django.core import signing

            try:
                payload = signing.loads(verification_token, salt="vidhyum-shop-otp", max_age=600)
                email = str(payload.get("email") or "").strip().lower()
            except Exception:
                return Response({"message": "Invalid or expired verification token."}, status=status.HTTP_400_BAD_REQUEST)

        if not email or (not password and not verification_token):
            return Response({"message": "Email and password are required."}, status=status.HTTP_400_BAD_REQUEST)
        if User.objects.filter(email__iexact=email).exists():
            return Response({"message": "An account with this email already exists."}, status=status.HTTP_409_CONFLICT)
        buyer_role = Role.objects.filter(slug="buyer").first()
        user = User.objects.create_user(
            email=email,
            password=password,
            full_name=name or email.split("@")[0],
            phone=phone,
            role=buyer_role,
            is_active=True,
        )
        return Response({"token": _make_token(user), "user": _public_user(user)}, status=status.HTTP_201_CREATED)


class ShopMeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"user": _public_user(request.user)})


class ShopProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        user = request.user
        name = request.data.get("name") or request.data.get("fullName")
        if name is not None:
            user.full_name = str(name).strip()
        if "phone" in request.data:
            user.phone = str(request.data.get("phone") or "").strip()
        if "company" in request.data:
            user.department = str(request.data.get("company") or "").strip()
        user.save()
        return Response({"user": _public_user(user)})


# --------------------------------------------------------------------------
# Products & Tiers
# --------------------------------------------------------------------------
class ShopProductsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        qs = (
            Product.objects.filter(is_active=True)
            .select_related("brand", "category")
            .prefetch_related("images", "stock_levels", "attribute_values__attribute")
            .order_by("sort_order", "name")
        )
        cat = (request.query_params.get("category") or "").strip()
        if cat and cat != "all":
            qs = qs.filter(
                Q(category__slug=cat) | Q(category__name__iexact=cat)
                | Q(additional_categories__slug=cat)
            ).distinct()
        brand = (request.query_params.get("brand") or "").strip()
        if brand:
            qs = qs.filter(Q(brand__slug=slugify(brand)) | Q(brand__name__iexact=brand))
        q = (request.query_params.get("q") or request.query_params.get("search") or "").strip()
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(sku__icontains=q) | Q(brand__name__icontains=q))
        live_categories = [
            {
                "id": c.slug,
                "db_id": c.id,
                "name": c.name,
                "slug": c.slug,
                "description": c.description,
                "image_url": c.image_url,
                "icon": "Zap",
            }
            for c in Category.objects.filter(is_active=True).order_by("sort_order", "name")
        ]
        live_brands = list(
            Brand.objects.filter(is_active=True).order_by("name").values_list("name", flat=True)
        )
        return Response(
            {
                "products": [_serialize_product(p) for p in qs],
                "categories": live_categories,
                "brands": live_brands,
            }
        )


class ShopCategoriesView(APIView):
    """Public master list of active categories and sub-categories."""

    permission_classes = [AllowAny]

    def get(self, request):
        from django.db.models import Count

        qs = (
            Category.objects.filter(is_active=True)
            .select_related("parent")
            .annotate(product_count=Count("products", filter=Q(products__is_active=True)))
            .order_by("sort_order", "name")
        )
        items = [
            {
                "id": c.id,
                "name": c.name,
                "slug": c.slug,
                "parent": c.parent_id,
                "parent_name": c.parent.name if c.parent_id else "",
                "description": c.description,
                "image_url": c.image_url,
                "sort_order": c.sort_order,
                "count": c.product_count,
            }
            for c in qs
        ]
        return Response({"categories": items})


class ShopBrandsView(APIView):
    """Public master list of active brands."""

    permission_classes = [AllowAny]

    def get(self, request):
        from django.db.models import Count

        qs = (
            Brand.objects.filter(is_active=True)
            .annotate(product_count=Count("products", filter=Q(products__is_active=True)))
            .order_by("name")
        )
        items = [
            {
                "id": b.id,
                "name": b.name,
                "slug": b.slug,
                "count": b.product_count,
            }
            for b in qs
        ]
        return Response({"brands": items})


class ShopProductTiersView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, prod_id: str):
        prod = None
        if str(prod_id).isdigit():
            prod = Product.objects.filter(pk=int(prod_id)).first()
        if not prod:
            prod = Product.objects.filter(Q(sku__iexact=prod_id) | Q(slug=prod_id)).first()
        if not prod:
            return Response({"tiers": []})
        base = float(prod.price)
        tiers = [
            {"id": f"{prod.id}-t1", "currency": "INR", "priceList": "retail", "minQty": 1, "maxQty": 1, "unitPrice": round(base, 2)},
            {"id": f"{prod.id}-t2", "currency": "INR", "priceList": "retail", "minQty": 2, "maxQty": 10, "unitPrice": round(base * 0.97, 2)},
            {"id": f"{prod.id}-t3", "currency": "INR", "priceList": "retail", "minQty": 11, "maxQty": 50, "unitPrice": round(base * 0.94, 2)},
            {"id": f"{prod.id}-t4", "currency": "INR", "priceList": "retail", "minQty": 51, "maxQty": None, "unitPrice": round(base * 0.90, 2)},
        ]
        return Response({"tiers": tiers})


# --------------------------------------------------------------------------
# Payments Config
# --------------------------------------------------------------------------
class ShopPaymentsConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        profile = CompanyProfile.load()
        key_id = (os.getenv("RAZORPAY_KEY_ID") or "").strip()
        key_secret = (os.getenv("RAZORPAY_KEY_SECRET") or "").strip()
        configured = bool(key_id and key_secret)
        mode = ("live" if key_id.startswith("rzp_live_") else "test") if configured else "unconfigured"
        upi_id = (os.getenv("MERCHANT_UPI_ID") or "").strip()
        merchant_name = (os.getenv("MERCHANT_NAME") or profile.name or "Vidhyum Industrial Electricals").strip()
        return Response(
            {
                "razorpayConfigured": configured,
                "razorpayMode": mode,
                "razorpayKeyId": key_id if configured else "",
                "merchantName": merchant_name,
                "merchantUpiId": upi_id,
                "codMaxAmount": 50000,
                "bankDetails": {
                    "accountName": profile.name or "Vidhyum Electrosystems Pvt Ltd",
                    "beneficiary": profile.name or "Vidhyum Electrosystems Pvt Ltd",
                    "bankName": os.getenv("BANK_NAME") or "HDFC Bank",
                    "accountNumber": os.getenv("BANK_ACCOUNT_NUMBER") or "50200012345678",
                    "ifsc": os.getenv("BANK_IFSC") or "HDFC0001234",
                    "branch": os.getenv("BANK_BRANCH") or "Mumbai Industrial Branch",
                },
            }
        )


# --------------------------------------------------------------------------
# Addresses
# --------------------------------------------------------------------------
class ShopAddressesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        rows = Address.objects.filter(user=request.user).order_by("-is_default", "-created_at")
        return Response({"addresses": [_serialize_address(a) for a in rows]})

    def post(self, request):
        d = request.data
        is_def = bool(d.get("isDefault"))
        with transaction.atomic():
            if is_def:
                Address.objects.filter(user=request.user, is_default=True).update(is_default=False)
            addr = Address.objects.create(
                user=request.user,
                label=d.get("label") or "Shipping",
                first_name=(d.get("firstName") or "").strip(),
                last_name=(d.get("lastName") or "").strip(),
                company=(d.get("company") or "").strip(),
                street=(d.get("address") or d.get("street") or "").strip(),
                city=(d.get("city") or "").strip(),
                state=(d.get("state") or "").strip(),
                pin_code=str(d.get("pinCode") or "").strip()[:6],
                phone=(d.get("phone") or "").strip(),
                is_default=is_def,
            )
        return Response({"address": _serialize_address(addr)}, status=status.HTTP_201_CREATED)


class ShopAddressDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, pk: int):
        addr = Address.objects.filter(user=request.user, pk=pk).first()
        if not addr:
            return Response({"message": "Address not found."}, status=status.HTTP_404_NOT_FOUND)
        d = request.data
        with transaction.atomic():
            if d.get("isDefault"):
                Address.objects.filter(user=request.user, is_default=True).exclude(pk=pk).update(is_default=False)
                addr.is_default = True
            for src, dst in [
                ("label", "label"),
                ("firstName", "first_name"),
                ("lastName", "last_name"),
                ("company", "company"),
                ("address", "street"),
                ("city", "city"),
                ("state", "state"),
                ("pinCode", "pin_code"),
                ("phone", "phone"),
            ]:
                if src in d:
                    setattr(addr, dst, str(d[src] or "").strip())
            addr.save()
        return Response({"address": _serialize_address(addr)})

    def delete(self, request, pk: int):
        addr = Address.objects.filter(user=request.user, pk=pk).first()
        if not addr:
            return Response({"message": "Address not found."}, status=status.HTTP_404_NOT_FOUND)
        addr.delete()
        return Response({"ok": True})


# --------------------------------------------------------------------------
# Orders & Invoices
# --------------------------------------------------------------------------
class ShopOrdersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = (
            Order.objects.filter(user=request.user)
            .prefetch_related("items", "payments")
            .order_by("-created_at")
        )
        return Response({"orders": [_serialize_order(o) for o in qs]})

    def post(self, request):
        raw_items = request.data.get("items") or []
        if not raw_items:
            return Response({"message": "Order must contain at least one item."}, status=status.HTTP_400_BAD_REQUEST)

        ship = request.data.get("shipping") or {}
        bill = request.data.get("billing") or {}
        same_as_shipping = bool(bill.get("sameAsShipping", True))
        gstin = (bill.get("gstin") or "").strip()[:15]

        method_raw = (request.data.get("paymentMethod") or "cod").strip().lower()
        payment_method = PAYMENT_METHOD_MAP.get(method_raw, Order.PaymentMethod.COD)
        payment_details = request.data.get("paymentDetails") or {}

        if payment_method == Order.PaymentMethod.COD:
            order_status = Order.Status.CONFIRMED
            payment_status = Order.PaymentStatus.COD_PENDING
        elif payment_method == Order.PaymentMethod.PURCHASE_ORDER:
            order_status = Order.Status.PENDING_PO_APPROVAL
            payment_status = Order.PaymentStatus.PO_PENDING
        elif payment_method == Order.PaymentMethod.RAZORPAY:
            order_status = Order.Status.PENDING_PAYMENT
            payment_status = Order.PaymentStatus.PENDING_VERIFICATION
        else:
            order_status = Order.Status.AWAITING_VERIFICATION
            payment_status = Order.PaymentStatus.PENDING_VERIFICATION

        ship_snap = {
            "first_name": (ship.get("firstName") or "").strip(),
            "last_name": (ship.get("lastName") or "").strip(),
            "company": (ship.get("company") or "").strip(),
            "street": (ship.get("address") or "").strip(),
            "city": (ship.get("city") or "").strip(),
            "state": (ship.get("state") or "").strip(),
            "pin_code": str(ship.get("pinCode") or "").strip()[:6],
            "phone": (ship.get("phone") or "").strip(),
        }
        bill_snap = (
            ship_snap
            if same_as_shipping
            else {
                "first_name": (bill.get("firstName") or "").strip(),
                "last_name": (bill.get("lastName") or "").strip(),
                "company": (bill.get("company") or "").strip(),
                "street": (bill.get("address") or "").strip(),
                "city": (bill.get("city") or "").strip(),
                "state": (bill.get("state") or "").strip(),
                "pin_code": str(bill.get("pinCode") or "").strip()[:6],
                "phone": (bill.get("phone") or "").strip(),
            }
        )

        warehouse = Warehouse.objects.filter(code="MAIN").first() or Warehouse.objects.first()

        with transaction.atomic():
            subtotal = Decimal("0.00")
            resolved_items = []
            for item in raw_items:
                pid = str(item.get("productId") or "").strip()
                item_sku = str(item.get("sku") or "").strip().upper()
                qty = max(1, int(item.get("quantity") or 1))
                prod = None
                if pid.isdigit():
                    prod = Product.objects.filter(pk=int(pid)).prefetch_related("images").first()
                if not prod and item_sku:
                    prod = Product.objects.filter(sku__iexact=item_sku).prefetch_related("images").first()
                if not prod:
                    prod = Product.objects.filter(Q(sku__iexact=pid) | Q(slug=pid)).prefetch_related("images").first()
                if not prod:
                    mapped_sku = _resolve_legacy_sku(pid)
                    if mapped_sku:
                        prod = Product.objects.filter(sku__iexact=mapped_sku).prefetch_related("images").first()
                if not prod:
                    return Response({"message": f"Product not found: {pid}"}, status=status.HTTP_400_BAD_REQUEST)

                unit_price = prod.price
                line_total = unit_price * qty
                subtotal += line_total
                first_img = prod.images.order_by("-is_primary", "sort_order", "id").first()
                resolved_items.append((prod, qty, unit_price, line_total, first_img.url if first_img else ""))

            shipping_fee = Decimal("0.00") if subtotal > Decimal("5000.00") else Decimal("250.00")

            coupon_code_raw = str(request.data.get("couponCode") or "").strip().upper()
            applied_coupon = None
            discount_amount = Decimal("0.00")
            if coupon_code_raw:
                from orders.returns_views import evaluate_coupon

                applied_coupon, discount_amount, coupon_msg = evaluate_coupon(coupon_code_raw, subtotal)
                if not applied_coupon:
                    transaction.set_rollback(True)
                    return Response({"message": coupon_msg}, status=status.HTTP_400_BAD_REQUEST)

            total = subtotal - discount_amount + shipping_fee
            order_number = f"VDH-{timezone.now().strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}"

            customer_name = f"{ship_snap['first_name']} {ship_snap['last_name']}".strip() or request.user.full_name or request.user.email
            order = Order.objects.create(
                order_number=order_number,
                user=request.user,
                customer_name=customer_name,
                customer_email=request.user.email,
                customer_phone=ship_snap["phone"] or getattr(request.user, "phone", ""),
                shipping_address=ship_snap,
                billing_address=bill_snap,
                billing_same_as_shipping=same_as_shipping,
                gstin=gstin,
                subtotal=subtotal,
                coupon_code=applied_coupon.code if applied_coupon else "",
                discount_amount=discount_amount,
                shipping_fee=shipping_fee,
                total=total,
                payment_method=payment_method,
                payment_status=payment_status,
                status=order_status,
            )

            if applied_coupon:
                from django.db.models import F

                applied_coupon.__class__.objects.filter(pk=applied_coupon.pk).update(used_count=F("used_count") + 1)

            for prod, qty, unit_price, line_total, img_url in resolved_items:
                OrderItem.objects.create(
                    order=order,
                    product=prod,
                    sku=prod.sku,
                    name=prod.name,
                    unit_price=unit_price,
                    quantity=qty,
                    line_total=line_total,
                    image_url=img_url,
                )

            if warehouse:
                from inventory.outward import reserve_order_stock

                reserve_error = reserve_order_stock(order, resolved_items, warehouse, user=request.user)
                if reserve_error:
                    transaction.set_rollback(True)
                    return Response({"message": reserve_error}, status=status.HTTP_400_BAD_REQUEST)

            payment_session = None
            rzp_order_id = ""
            if payment_method == Order.PaymentMethod.RAZORPAY:
                key_id = (os.getenv("RAZORPAY_KEY_ID") or "").strip()
                key_secret = (os.getenv("RAZORPAY_KEY_SECRET") or "").strip()
                if not key_id or not key_secret:
                    return Response(
                        {"message": "Razorpay API keys are not configured in server/.env."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                amount_paise = int(total * 100)
                rzp_resp = requests.post(
                    "https://api.razorpay.com/v1/orders",
                    auth=(key_id, key_secret),
                    json={
                        "amount": amount_paise,
                        "currency": "INR",
                        "receipt": order.order_number,
                    },
                    timeout=15,
                )
                rzp_data = rzp_resp.json() if rzp_resp.content else {}
                if not rzp_resp.ok or not rzp_data.get("id"):
                    err_desc = (rzp_data.get("error") or {}).get("description") or "Could not create Razorpay order."
                    return Response({"message": err_desc}, status=status.HTTP_400_BAD_REQUEST)
                rzp_order_id = rzp_data["id"]
                order.payment_meta = {**(order.payment_meta or {}), "razorpayOrderId": rzp_order_id}
                order.save(update_fields=["payment_meta", "updated_at"])
                payment_session = {
                    "keyId": key_id,
                    "amount": amount_paise,
                    "currency": "INR",
                    "razorpayOrderId": rzp_order_id,
                }

            Payment.objects.create(
                order=order,
                method=payment_method,
                amount=total,
                utr=str(payment_details.get("utr") or payment_details.get("poNumber") or "")[:32],
                gateway_order_id=rzp_order_id,
                status=Payment.Status.PENDING,
            )

            OrderStatusHistory.objects.create(
                order=order,
                from_status="",
                to_status=order_status,
                changed_by=request.user,
                note="Placed from Vidhyum storefront",
            )

            if request.data.get("saveAddress") and ship_snap["street"]:
                # Deduplicate: only save if this user doesn't already have the same address
                dup_exists = Address.objects.filter(
                    user=request.user,
                    street__iexact=ship_snap["street"].strip(),
                    city__iexact=ship_snap["city"].strip(),
                    state__iexact=ship_snap["state"].strip(),
                    pin_code=ship_snap["pin_code"].strip(),
                ).exists()
                if not dup_exists:
                    Address.objects.create(
                        user=request.user,
                        label="Saved Checkout",
                        first_name=ship_snap["first_name"],
                        last_name=ship_snap["last_name"],
                        company=ship_snap["company"],
                        street=ship_snap["street"].strip(),
                        city=ship_snap["city"].strip(),
                        state=ship_snap["state"].strip(),
                        pin_code=ship_snap["pin_code"].strip(),
                        phone=ship_snap["phone"].strip(),
                    )

        body = {"order": _serialize_order(order)}
        if payment_session:
            body["paymentSession"] = payment_session
        return Response(body, status=status.HTTP_201_CREATED)


class ShopOrderPayView(APIView):
    """Verify Razorpay Checkout HMAC-SHA256 signature and confirm the order."""

    permission_classes = [IsAuthenticated]

    def post(self, request, order_id: str):
        order = _find_order_for_user(request.user, order_id)
        if not order:
            return Response({"message": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        key_secret = (os.getenv("RAZORPAY_KEY_SECRET") or "").strip()
        if not key_secret:
            return Response({"message": "RAZORPAY_KEY_SECRET is not configured in server/.env."}, status=status.HTTP_400_BAD_REQUEST)

        rzp_order_id = str(request.data.get("razorpay_order_id") or "").strip()
        rzp_payment_id = str(request.data.get("razorpay_payment_id") or "").strip()
        rzp_signature = str(request.data.get("razorpay_signature") or "").strip()
        if not (rzp_order_id and rzp_payment_id and rzp_signature):
            return Response({"message": "Missing Razorpay payment verification fields."}, status=status.HTTP_400_BAD_REQUEST)

        expected = hmac.new(
            key_secret.encode("utf-8"),
            f"{rzp_order_id}|{rzp_payment_id}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, rzp_signature):
            return Response({"message": "Invalid Razorpay payment signature."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            # Lock the order so two requests cannot confirm it at the same time.
            order = Order.objects.select_for_update().get(pk=order.pk)
            pay = Payment.objects.select_for_update().filter(order=order).first()

            # The signature only proves that Razorpay issued it. It must also be
            # for the Razorpay order that this server created for this order.
            if (
                order.payment_method != Order.PaymentMethod.RAZORPAY
                or not pay
                or pay.gateway_order_id != rzp_order_id
            ):
                return Response({"message": "This payment does not belong to this order."}, status=status.HTTP_400_BAD_REQUEST)

            if order.payment_status == Order.PaymentStatus.PAID:
                # Repeat of the same request: change nothing.
                if pay.gateway_payment_id == rzp_payment_id:
                    return Response({"order": _serialize_order(order)}, status=status.HTTP_200_OK)
                return Response({"message": "This order is already paid."}, status=status.HTTP_400_BAD_REQUEST)

            if order.status == Order.Status.CANCELLED:
                return Response({"message": "This order is cancelled. Please contact support."}, status=status.HTTP_400_BAD_REQUEST)

            old_status = order.status
            order.payment_status = Order.PaymentStatus.PAID
            order.status = Order.Status.CONFIRMED
            order.payment_meta = {
                **(order.payment_meta or {}),
                "razorpayOrderId": rzp_order_id,
                "razorpayPaymentId": rzp_payment_id,
            }
            order.save(update_fields=["payment_status", "status", "payment_meta", "updated_at"])

            if pay:
                pay.status = Payment.Status.CAPTURED
                pay.gateway_order_id = rzp_order_id
                pay.gateway_payment_id = rzp_payment_id
                pay.verified_at = timezone.now()
                pay.save(update_fields=["status", "gateway_order_id", "gateway_payment_id", "verified_at", "updated_at"])

            OrderStatusHistory.objects.create(
                order=order,
                from_status=old_status,
                to_status=Order.Status.CONFIRMED,
                changed_by=request.user,
                note=f"Razorpay payment verified ({rzp_payment_id})",
            )
            _ensure_invoice(order)

        return Response({"order": _serialize_order(order)}, status=status.HTTP_200_OK)


class ShopOrderDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, order_id: str):
        order = _find_order_for_user(request.user, order_id)
        if not order:
            return Response({"message": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"order": _serialize_order(order)})


class ShopOrderInvoiceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, order_id: str):
        order = _find_order_for_user(request.user, order_id)
        if not order:
            return Response({"message": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        inv = Invoice.objects.filter(order=order).first()
        profile = CompanyProfile.load()
        return Response(
            {
                "invoice": {
                    "invoiceNumber": inv.invoice_number if inv else f"INV-{order.order_number.replace('VDH-', '')}",
                    "issuedAt": (inv.issued_at if inv else order.created_at).isoformat(),
                    "seller": (
                        inv.seller_snapshot
                        if inv and inv.seller_snapshot
                        else {
                            "name": profile.name or "Vidhyum Electrosystems Pvt Ltd",
                            "gstin": profile.gstin,
                            "email": profile.email,
                            "phone": profile.phone,
                            "address": profile.address,
                        }
                    ),
                    "order": _serialize_order(order),
                }
            }
        )


class ShopOrderFeedbackView(APIView):
    """Save customer star rating & feedback after an order is delivered."""

    permission_classes = [IsAuthenticated]

    def post(self, request, order_id: str):
        order = _find_order_for_user(request.user, order_id)
        if not order:
            return Response({"message": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        shipment = Shipment.objects.filter(order=order).first()
        if not shipment:
            return Response({"message": "No shipment found for this order."}, status=status.HTTP_404_NOT_FOUND)
        if order.status != Order.Status.DELIVERED and not shipment.delivered_at:
            return Response({"message": "Feedback can be submitted once the order is delivered."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            rating = int(request.data.get("rating") or 0)
        except (TypeError, ValueError):
            rating = 0
        if rating < 1 or rating > 5:
            return Response({"message": "Please select a rating between 1 and 5 stars."}, status=status.HTTP_400_BAD_REQUEST)
        comment = str(request.data.get("comment") or "").strip()[:1000]
        shipment.delivery_rating = rating
        shipment.delivery_feedback = comment
        shipment.feedback_submitted_at = timezone.now()
        shipment.save(update_fields=["delivery_rating", "delivery_feedback", "feedback_submitted_at", "updated_at"])
        return Response(
            {
                "message": "Thank you for your delivery feedback!",
                "shipment": serialize_shipment(shipment),
            },
            status=status.HTTP_200_OK,
        )


class ShopOrderTrackingView(APIView):
    """Buyer-safe live shipment & rider GPS tracking endpoint."""

    permission_classes = [IsAuthenticated]

    def get(self, request, order_id: str):
        order = _find_order_for_user(request.user, order_id)
        if not order:
            return Response({"message": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        shipment = Shipment.objects.prefetch_related("events").filter(order=order).first()
        return Response(
            {
                "orderId": order.order_number,
                "orderStatus": order.status,
                "delivered": order.status == Order.Status.DELIVERED or Boolean(shipment and shipment.delivered_at),
                "shipment": serialize_shipment(shipment),
                "config": get_logistics_config(),
            }
        )


def Boolean(v) -> bool:
    return bool(v)


class RiderDetailView(APIView):
    """Token-authenticated Delivery Partner Portal data."""

    authentication_classes = []
    permission_classes = []

    def get(self, request, token: str):
        shipment = Shipment.objects.select_related("order").prefetch_related("events", "order__items").filter(rider_token=token).first()
        if not shipment:
            return Response({"message": "Invalid or expired rider delivery link."}, status=status.HTTP_404_NOT_FOUND)
        order = shipment.order
        ship = order.shipping_address or {}
        return Response(
            {
                "shipment": serialize_shipment(shipment),
                "order": {
                    "id": order.order_number,
                    "status": order.status.replace("_", " ").title(),
                    "statusCode": order.status,
                    "paymentMethod": order.payment_method.upper(),
                    "paymentStatus": order.payment_status,
                    "paymentSummary": order.payment_summary,
                    "total": float(order.total),
                    "isCod": order.payment_method == Order.PaymentMethod.COD or order.payment_status == Order.PaymentStatus.COD_PENDING,
                    "customerName": f"{ship.get('first_name') or order.customer_name} {ship.get('last_name') or ''}".strip(),
                    "phone": ship.get("phone") or order.customer_phone or "",
                    "shipping": {
                        "address": ship.get("street") or "",
                        "city": ship.get("city") or "",
                        "state": ship.get("state") or "",
                        "pinCode": ship.get("pin_code") or "",
                    },
                    "items": [
                        {"name": it.name, "quantity": it.quantity, "lineTotal": float(it.line_total)}
                        for it in order.items.all()
                    ],
                },
            }
        )


class RiderLocationView(APIView):
    """Lightweight live GPS ping endpoint (auto GPS or demo drag/click/search)."""

    authentication_classes = []
    permission_classes = []

    def post(self, request, token: str):
        shipment = Shipment.objects.select_related("order").filter(rider_token=token).first()
        if not shipment:
            return Response({"message": "Invalid or expired rider delivery link."}, status=status.HTTP_404_NOT_FOUND)
        if shipment.order.status == Order.Status.DELIVERED or shipment.delivered_at:
            # Stop live GPS pings immediately after delivery is complete
            return Response({"ok": False, "stopped": True, "message": "Delivery completed — live GPS stopped."})
        try:
            lat = float(request.data.get("lat"))
            lng = float(request.data.get("lng"))
        except (TypeError, ValueError):
            return Response({"message": "Valid GPS lat and lng coordinates are required."}, status=status.HTTP_400_BAD_REQUEST)
        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            return Response({"message": "GPS coordinates out of range."}, status=status.HTTP_400_BAD_REQUEST)

        loc = str(request.data.get("location") or "").strip()
        shipment.last_lat = lat
        shipment.last_lng = lng
        if loc:
            shipment.current_location = loc
        shipment.save(update_fields=["last_lat", "last_lng", "current_location", "updated_at"])
        return Response({"ok": True, "lat": lat, "lng": lng, "currentLocation": shipment.current_location})


class RiderUpdateView(APIView):
    """Instant one-tap delivery status update + always-visible COD Paid / Not Paid toggle."""

    authentication_classes = []
    permission_classes = []

    def post(self, request, token: str):
        shipment = Shipment.objects.select_related("order").filter(rider_token=token).first()
        if not shipment:
            return Response({"message": "Invalid or expired rider delivery link."}, status=status.HTTP_404_NOT_FOUND)
        order = shipment.order

        raw_status = str(request.data.get("status") or shipment.current_status or "In Transit").strip()
        location = str(request.data.get("location") or shipment.current_location or "").strip()
        note = str(request.data.get("note") or "").strip()
        cod_decision = request.data.get("codDecision")  # "paid" | "not_paid" | None
        lat = request.data.get("lat")
        lng = request.data.get("lng")

        event_desc = note or f"Updated by rider ({shipment.courier_name}): {raw_status}"
        is_cod = order.payment_method == Order.PaymentMethod.COD or order.payment_status == Order.PaymentStatus.COD_PENDING

        if is_cod and cod_decision == "paid":
            order.payment_status = Order.PaymentStatus.PAID
            order.save(update_fields=["payment_status", "updated_at"])
            pay = Payment.objects.filter(order=order).first()
            if pay:
                pay.status = Payment.Status.CAPTURED
                pay.verified_at = timezone.now()
                pay.save(update_fields=["status", "verified_at", "updated_at"])
            event_desc = f"COD Paid · {note}" if note else f"COD payment of ₹{float(order.total):,.0f} collected by rider ({shipment.courier_name})"
        elif is_cod and cod_decision == "not_paid":
            order.payment_status = Order.PaymentStatus.REJECTED
            order.save(update_fields=["payment_status", "updated_at"])
            pay = Payment.objects.filter(order=order).first()
            if pay:
                pay.status = Payment.Status.REJECTED
                pay.save(update_fields=["status", "updated_at"])
            event_desc = f"COD Not Paid / Refused · {note}" if note else "Customer did not pay / refused COD delivery"

        add_shipment_event(
            shipment,
            status="Exception" if cod_decision == "not_paid" else raw_status,
            location=location,
            description=event_desc,
            lat=float(lat) if lat is not None else None,
            lng=float(lng) if lng is not None else None,
            source="rider",
        )
        order.refresh_from_db()
        shipment.refresh_from_db()
        return Response(
            {
                "message": (
                    "COD marked as Paid and delivery updated."
                    if cod_decision == "paid"
                    else "Order marked as Not Paid / Refused."
                    if cod_decision == "not_paid"
                    else f"Delivery status updated to {raw_status}."
                ),
                "shipment": serialize_shipment(shipment),
                "order": {
                    "id": order.order_number,
                    "status": order.status.replace("_", " ").title(),
                    "statusCode": order.status,
                    "paymentStatus": order.payment_status,
                    "total": float(order.total),
                    "isCod": is_cod,
                },
            }
        )


def _serialize_quote(q: QuoteRequest) -> dict:
    return {
        "id": q.id,
        "name": q.name,
        "company": q.company,
        "email": q.email,
        "phone": q.phone,
        "part_number": q.part_number,
        "product_sku": q.product.sku if q.product_id else "",
        "product_name": q.product.name if q.product_id else "",
        "quantity": q.quantity,
        "required_by": (
            q.required_by.isoformat()
            if hasattr(q.required_by, "isoformat")
            else str(q.required_by)
        ) if q.required_by else None,
        "specifications": q.specifications,
        "attachment_url": q.attachment_url,
        "status": q.status,
        "internal_notes": q.internal_notes,
        "created_at": q.created_at.isoformat() if q.created_at else None,
        "updated_at": q.updated_at.isoformat() if q.updated_at else None,
    }


class ShopQuotesView(APIView):
    """Public endpoint for buyers/guests to submit a Request for Quotation (RFQ),
    and for logged-in buyers to view their past quote requests."""

    permission_classes = [AllowAny]

    def get(self, request):
        if not request.user or not request.user.is_authenticated:
            return Response({"quotes": []})
        qs = QuoteRequest.objects.select_related("product").filter(
            Q(user=request.user) | Q(email__iexact=request.user.email)
        )
        return Response({"quotes": [_serialize_quote(q) for q in qs[:50]]})

    def post(self, request):
        data = request.data or {}
        name = str(data.get("name") or "").strip()
        company = str(data.get("company") or "").strip()
        email = str(data.get("email") or "").strip()
        phone = str(data.get("phone") or "").strip()
        part_number = str(data.get("partNumber") or data.get("part_number") or "").strip()
        try:
            quantity = int(data.get("quantity") or 0)
        except (TypeError, ValueError):
            quantity = 0

        if not (name and company and email and phone and part_number and quantity >= 1):
            return Response(
                {"message": "Please fill in all required fields with a valid quantity."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        required_by = str(data.get("requiredBy") or data.get("required_by") or "").strip() or None
        specifications = str(data.get("specifications") or "").strip()
        attachment_url = str(data.get("attachmentUrl") or data.get("attachment_url") or "").strip()[:500]
        product = Product.objects.filter(sku__iexact=part_number).first()

        quote = QuoteRequest.objects.create(
            user=request.user if request.user and request.user.is_authenticated else None,
            name=name,
            company=company,
            email=email,
            phone=phone,
            product=product,
            part_number=part_number,
            quantity=quantity,
            required_by=required_by,
            specifications=specifications,
            attachment_url=attachment_url,
        )

        return Response(
            {"quote": _serialize_quote(quote), "message": "Quote request submitted."},
            status=status.HTTP_201_CREATED,
        )


class ShopQuoteUploadView(APIView):
    """Upload datasheet/spec file (PDF, DOC, XLS, CSV, image) for an RFQ submission."""

    permission_classes = [AllowAny]

    def post(self, request):
        from pathlib import Path
        from django.conf import settings

        upload = request.FILES.get("file")
        if not upload:
            return Response({"message": "No file provided."}, status=status.HTTP_400_BAD_REQUEST)

        allowed_ext = {".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".png", ".jpg", ".jpeg", ".webp"}
        ext = Path(upload.name).suffix.lower()
        if ext not in allowed_ext:
            return Response(
                {"message": "Unsupported file type. Allowed: PDF, DOC, DOCX, XLS, XLSX, CSV, PNG, JPG, WEBP."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if upload.size > 10 * 1024 * 1024:
            return Response(
                {"message": "File too large. Maximum allowed size is 10 MB."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        safe_name = f"rfq-{uuid.uuid4().hex[:10]}{ext}"
        data = upload.read()
        repo_root = Path(settings.BASE_DIR).parent
        for rel in ("public/uploads/quotes", "admin-dashboard/public/uploads/quotes"):
            dest_dir = repo_root / rel
            dest_dir.mkdir(parents=True, exist_ok=True)
            (dest_dir / safe_name).write_bytes(data)

        return Response(
            {
                "url": f"/uploads/quotes/{safe_name}",
                "fileName": upload.name,
                "size": upload.size,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminQuotesView(APIView):
    """Staff/Admin list of buyer Quote Requests (RFQs)."""

    permission_classes = [HasPermission("orders.manage")]

    def get(self, request):
        qs = QuoteRequest.objects.select_related("product", "user", "assigned_to").all()
        st = (request.query_params.get("status") or "").strip()
        if st:
            qs = qs.filter(status=st)
        return Response({"quotes": [_serialize_quote(q) for q in qs[:200]]})


class AdminQuoteDetailView(APIView):
    """Staff/Admin update status/notes."""

    permission_classes = [HasPermission("orders.manage")]

    def patch(self, request, pk: int):
        quote = QuoteRequest.objects.select_related("product").filter(pk=pk).first()
        if not quote:
            return Response({"message": "Quote request not found."}, status=status.HTTP_404_NOT_FOUND)
        fields = ["updated_at"]
        decision = str(request.data.get("decision") or "").strip().lower()
        reason = str(request.data.get("reason") or "").strip()

        if decision == "approve":
            quote.status = QuoteRequest.Status.QUOTED
            fields.append("status")
            note = f"Approved: {reason}" if reason else "Approved"
            quote.internal_notes = f"{quote.internal_notes}\n{note}".strip() if quote.internal_notes else note
            fields.append("internal_notes")
            quote.save(update_fields=fields)

            return Response({"quote": _serialize_quote(quote), "message": "Quote approved."})

        if decision == "reject":
            quote.status = QuoteRequest.Status.CLOSED
            fields.append("status")
            note = f"Rejected: {reason}" if reason else "Rejected"
            quote.internal_notes = f"{quote.internal_notes}\n{note}".strip() if quote.internal_notes else note
            fields.append("internal_notes")
            quote.save(update_fields=fields)
            return Response({"quote": _serialize_quote(quote), "message": "Quote rejected."})

        if "status" in request.data:
            new_st = str(request.data.get("status") or "").strip()
            if new_st in {c[0] for c in QuoteRequest.Status.choices}:
                quote.status = new_st
                fields.append("status")
        if "internal_notes" in request.data:
            quote.internal_notes = str(request.data.get("internal_notes") or "")
            fields.append("internal_notes")
        quote.save(update_fields=fields)
        return Response({"quote": _serialize_quote(quote)})

class ShopSendOtpView(APIView):
    """Send a 6-digit email OTP for buyer login/signup via email."""

    permission_classes = [AllowAny]

    def post(self, request):
        from accounts.models import EmailOTP
        from accounts.otp_service import generate_and_send_otp

        email = str(request.data.get("email") or "").strip().lower()
        purpose_raw = str(request.data.get("purpose") or "login").strip().lower()
        if not email:
            return Response({"message": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)

        purpose = (
            EmailOTP.PURPOSE_REGISTER
            if purpose_raw in {"register", "signup"}
            else EmailOTP.PURPOSE_FORGOT_PASSWORD
            if purpose_raw in {"reset", "forgot_password", "forgot-password"}
            else EmailOTP.PURPOSE_LOGIN
        )
        otp, sent, err = generate_and_send_otp(email=email, purpose=purpose)
        if not sent:
            return Response(
                {"message": err or "Could not send OTP email. Check email configuration."},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response({"message": f"OTP sent to {email}.", "expiresInSeconds": 600})


class ShopVerifyOtpView(APIView):
    """Verify a 6-digit email OTP and return a signed verificationToken."""

    permission_classes = [AllowAny]

    def post(self, request):
        from django.core import signing
        from accounts.models import EmailOTP
        from accounts.otp_service import get_valid_otp

        email = str(request.data.get("email") or "").strip().lower()
        code = str(request.data.get("code") or request.data.get("otp") or "").strip()
        purpose_raw = str(request.data.get("purpose") or "login").strip().lower()
        if not (email and code):
            return Response({"message": "Email and OTP code are required."}, status=status.HTTP_400_BAD_REQUEST)

        purpose = (
            EmailOTP.PURPOSE_REGISTER
            if purpose_raw in {"register", "signup"}
            else EmailOTP.PURPOSE_FORGOT_PASSWORD
            if purpose_raw in {"reset", "forgot_password", "forgot-password"}
            else EmailOTP.PURPOSE_LOGIN
        )
        otp = get_valid_otp(email=email, purpose=purpose, code=code)
        if not otp:
            return Response({"message": "Invalid or expired OTP code."}, status=status.HTTP_400_BAD_REQUEST)

        otp.is_used = True
        otp.save(update_fields=["is_used"])
        token = signing.dumps({"email": email, "purpose": purpose}, salt="vidhyum-shop-otp")
        return Response({"verificationToken": token, "email": email})


class ShopLoginOtpView(APIView):
    """Sign in a buyer using a verified OTP verificationToken."""

    permission_classes = [AllowAny]

    def post(self, request):
        from django.core import signing

        token = str(request.data.get("verificationToken") or "").strip()
        if not token:
            return Response({"message": "verificationToken is required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            payload = signing.loads(token, salt="vidhyum-shop-otp", max_age=600)
        except Exception:
            return Response({"message": "Invalid or expired verification token."}, status=status.HTTP_400_BAD_REQUEST)

        email = str(payload.get("email") or "").strip().lower()
        user = User.objects.filter(email__iexact=email).first()
        if not user:
            return Response({"message": "No account found for this email. Please sign up first."}, status=status.HTTP_404_NOT_FOUND)
        if not user.is_active:
            return Response({"message": "This account is disabled."}, status=status.HTTP_403_FORBIDDEN)

        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        refresh = RefreshToken.for_user(user)
        return Response({"token": str(refresh.access_token), "user": _public_user(user)})