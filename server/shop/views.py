"""Unified Vidhyum Storefront API backed by Django & the single shared database.

Mounted at `/api/` so the Vidhyum buyer site (`vidhyum-ecommerce`) and the
Vidhyum admin console (`user-management/client`) share ONE backend (Django)
and ONE database (`db.sqlite3`).
"""
from __future__ import annotations

from decimal import Decimal
import threading
import uuid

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

from catalog.models import Product
from core.models import CompanyProfile
from inventory.models import StockLevel, StockMovement, Warehouse
from orders.models import Address, Invoice, Order, OrderItem, OrderStatusHistory, Payment
from rbac.models import Role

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
    stock_qty = sum(sl.quantity - sl.reserved_quantity for sl in p.stock_levels.all())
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
        return Response({"ok": True, "backend": "django", "smtpConfigured": False})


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
        name = (request.data.get("name") or request.data.get("fullName") or "").strip()
        phone = (request.data.get("phone") or "").strip()
        if not email or not password:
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
            .prefetch_related("images", "stock_levels")
            .order_by("sort_order", "name")
        )
        cat = (request.query_params.get("category") or "").strip()
        if cat and cat != "all":
            qs = qs.filter(Q(category__slug=cat) | Q(category__name__iexact=cat))
        brand = (request.query_params.get("brand") or "").strip()
        if brand:
            qs = qs.filter(Q(brand__slug=slugify(brand)) | Q(brand__name__iexact=brand))
        q = (request.query_params.get("q") or request.query_params.get("search") or "").strip()
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(sku__icontains=q) | Q(brand__name__icontains=q))
        return Response({"products": [_serialize_product(p) for p in qs]})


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
        return Response(
            {
                "razorpayConfigured": False,
                "razorpayKeyId": "",
                "merchantName": profile.name or "Vidhyum Electrosystems",
                "merchantUpiId": "vidhyum@upi",
                "codMaxAmount": 50000,
                "bankDetails": {
                    "accountName": profile.name or "Vidhyum Electrosystems Pvt Ltd",
                    "bankName": "HDFC Bank",
                    "accountNumber": "50200012345678",
                    "ifsc": "HDFC0001234",
                    "branch": "Mumbai Industrial Branch",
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
            total = subtotal + shipping_fee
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
                shipping_fee=shipping_fee,
                total=total,
                payment_method=payment_method,
                payment_status=payment_status,
                status=order_status,
            )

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
                    sl, _ = StockLevel.objects.select_for_update().get_or_create(
                        product=prod, warehouse=warehouse, defaults={"quantity": 0, "reorder_level": 10}
                    )
                    deduct = min(sl.quantity, qty)
                    if deduct > 0:
                        sl.quantity -= deduct
                        sl.save(update_fields=["quantity", "updated_at"])
                        StockMovement.objects.create(
                            product=prod,
                            warehouse=warehouse,
                            movement_type=StockMovement.Type.ORDER_DEDUCTION,
                            quantity_change=-deduct,
                            balance_after=sl.quantity,
                            reference=order.order_number,
                            note="Storefront order",
                            created_by=request.user,
                        )

            Payment.objects.create(
                order=order,
                method=payment_method,
                amount=total,
                utr=str(payment_details.get("utr") or payment_details.get("poNumber") or "")[:32],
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
                Address.objects.create(
                    user=request.user,
                    label="Saved Checkout",
                    first_name=ship_snap["first_name"],
                    last_name=ship_snap["last_name"],
                    company=ship_snap["company"],
                    street=ship_snap["street"],
                    city=ship_snap["city"],
                    state=ship_snap["state"],
                    pin_code=ship_snap["pin_code"],
                    phone=ship_snap["phone"],
                )

        # Best-effort background sync to Frappe Sales Order (never blocks checkout)
        def _sync_to_frappe(order_id: int) -> None:
            try:
                from accounts.frappe_client import create_frappe_sales_order

                saved_order = Order.objects.prefetch_related("items").filter(pk=order_id).first()
                if saved_order:
                    create_frappe_sales_order(saved_order)
            except Exception:
                pass

        threading.Thread(target=_sync_to_frappe, args=(order.id,), daemon=True).start()

        return Response({"order": _serialize_order(order)}, status=status.HTTP_201_CREATED)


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
