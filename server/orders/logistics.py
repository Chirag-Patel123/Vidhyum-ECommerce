"""Shiprocket & Ship24 logistics adapter + Rider GPS helpers.

NO EasyPost and NO manual-only mode:
  * Shiprocket creates real/test parcels, assigns AWBs, and returns courier scans.
  * Ship24 fetches live multi-courier tracking details directly on our website.
"""
from __future__ import annotations

import os
import time
from datetime import datetime
from typing import Any

import requests
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .models import Order, OrderStatusHistory, Shipment, ShipmentEvent

_shiprocket_token_cache: dict[str, Any] = {"token": None, "expires_at": 0.0}


def get_logistics_config() -> dict[str, Any]:
    sr_email = (os.getenv("SHIPROCKET_EMAIL") or "").strip()
    sr_pass = (os.getenv("SHIPROCKET_PASSWORD") or "").strip()
    sr_configured = bool(sr_email and sr_pass)
    sr_test_mode = (os.getenv("SHIPROCKET_TEST_MODE") or "true").strip().lower() in {"1", "true", "yes", "on"}
    s24_configured = bool((os.getenv("SHIP24_API_KEY") or "").strip())
    webhook_configured = bool((os.getenv("LOGISTICS_WEBHOOK_SECRET") or "").strip())
    return {
        "shiprocket_configured": sr_configured,
        "shiprocket_test_mode": sr_test_mode,
        "shiprocket_pickup_location": (os.getenv("SHIPROCKET_PICKUP_LOCATION") or "Primary").strip(),
        "ship24_configured": s24_configured,
        "webhook_secret_configured": webhook_configured,
        "default_provider": "shiprocket" if (sr_configured or not s24_configured) else "ship24",
    }


def serialize_shipment(shipment: Shipment | None) -> dict[str, Any] | None:
    if not shipment:
        return None
    events = [
        {
            "id": ev.id,
            "status": ev.status,
            "location": ev.location,
            "description": ev.description,
            "eventTime": ev.event_time.isoformat(),
            "source": ev.source,
        }
        for ev in shipment.events.all()
    ]
    return {
        "id": shipment.id,
        "orderId": shipment.order.order_number,
        "provider": shipment.provider,
        "courierName": shipment.courier_name,
        "awbNumber": shipment.awb_number,
        "shiprocketOrderId": shipment.shiprocket_order_id,
        "shiprocketShipmentId": shipment.shiprocket_shipment_id,
        "trackingUrl": shipment.tracking_url,
        "currentStatus": shipment.current_status,
        "currentLocation": shipment.current_location,
        "lastLat": shipment.last_lat,
        "lastLng": shipment.last_lng,
        "estimatedDelivery": shipment.estimated_delivery,
        "deliveredAt": shipment.delivered_at.isoformat() if shipment.delivered_at else None,
        "riderToken": shipment.rider_token,
        "deliveryRating": shipment.delivery_rating,
        "deliveryFeedback": shipment.delivery_feedback,
        "feedbackSubmittedAt": shipment.feedback_submitted_at.isoformat() if shipment.feedback_submitted_at else None,
        "updatedAt": shipment.updated_at.isoformat(),
        "events": events,
    }


def _parse_event_time(raw: Any) -> datetime:
    if isinstance(raw, datetime):
        return raw if timezone.is_aware(raw) else timezone.make_aware(raw)
    if raw:
        parsed = parse_datetime(str(raw).replace("Z", "+00:00"))
        if parsed:
            return parsed if timezone.is_aware(parsed) else timezone.make_aware(parsed)
    return timezone.now()


def map_order_status_from_shipment(raw_status: str) -> str | None:
    s = str(raw_status or "").lower().replace("_", " ")
    if "delivered" in s:
        return Order.Status.DELIVERED
    if any(k in s for k in ("out for delivery", "in transit", "picked", "dispatched", "shipped")):
        return Order.Status.IN_TRANSIT
    if any(k in s for k in ("packed", "label", "manifest", "pickup scheduled")):
        return Order.Status.PACKED
    return None


def add_shipment_event(
    shipment: Shipment,
    *,
    status: str,
    location: str = "",
    description: str = "",
    event_time: Any = None,
    lat: float | None = None,
    lng: float | None = None,
    source: str = "shiprocket",
    tracking_url: str = "",
    actor=None,
) -> Shipment:
    clean_status = str(status or "In Transit").strip()
    clean_loc = str(location or "").strip()
    clean_desc = str(description or clean_status).strip()
    evt_dt = _parse_event_time(event_time)

    exists = ShipmentEvent.objects.filter(
        shipment=shipment, status=clean_status, location=clean_loc, event_time=evt_dt
    ).exists()
    if not exists:
        ShipmentEvent.objects.create(
            shipment=shipment,
            status=clean_status,
            location=clean_loc,
            description=clean_desc,
            event_time=evt_dt,
            source=source,
        )

    is_delivered = "delivered" in clean_status.lower()
    already_delivered = bool(shipment.delivered_at) or "delivered" in (shipment.current_status or "").lower()
    next_status = "Delivered" if (already_delivered and not is_delivered) else clean_status

    shipment.current_status = next_status
    if clean_loc:
        shipment.current_location = clean_loc
    if tracking_url:
        shipment.tracking_url = tracking_url
    if is_delivered or already_delivered:
        # Stop live GPS coordinates immediately once the parcel is delivered
        shipment.last_lat = None
        shipment.last_lng = None
    else:
        if lat is not None:
            shipment.last_lat = float(lat)
        if lng is not None:
            shipment.last_lng = float(lng)
    if is_delivered and not shipment.delivered_at:
        shipment.delivered_at = evt_dt
    shipment.save()

    order = shipment.order
    mapped = map_order_status_from_shipment(next_status)
    if mapped:
        protected = {Order.Status.CANCELLED, Order.Status.PAYMENT_REJECTED}
        if mapped != Order.Status.DELIVERED:
            protected.add(Order.Status.DELIVERED)
        if order.status not in protected and order.status != mapped:
            old = order.status
            order.status = mapped
            order.save(update_fields=["status", "updated_at"])
            OrderStatusHistory.objects.create(
                order=order,
                from_status=old,
                to_status=mapped,
                changed_by=actor,
                note=f"{source}: {clean_status}" + (f" ({clean_loc})" if clean_loc else ""),
            )
            if mapped == Order.Status.DELIVERED:
                import threading

                def _close_in_frappe(order_num: str) -> None:
                    try:
                        from accounts.frappe_client import update_frappe_sales_order_status

                        update_frappe_sales_order_status(order_num, "Closed")
                    except Exception:
                        pass

                threading.Thread(
                    target=_close_in_frappe,
                    args=(order.order_number,),
                    daemon=True,
                ).start()
    return shipment


def mark_shipment_delivered_from_order(order: Order) -> Shipment | None:
    shipment = Shipment.objects.filter(order=order).first()
    if not shipment:
        return None
    if order.status == Order.Status.DELIVERED:
        shipment.current_status = "Delivered"
        shipment.delivered_at = shipment.delivered_at or timezone.now()
        # Clear live GPS pin once delivered
        shipment.last_lat = None
        shipment.last_lng = None
        shipment.save(update_fields=["current_status", "delivered_at", "last_lat", "last_lng", "updated_at"])
    return shipment


# --------------------------------------------------------------------------
# Shiprocket API Adapter
# --------------------------------------------------------------------------
def get_shiprocket_token() -> str:
    now = time.time()
    if _shiprocket_token_cache["token"] and _shiprocket_token_cache["expires_at"] > now:
        return _shiprocket_token_cache["token"]
    email = (os.getenv("SHIPROCKET_EMAIL") or "").strip()
    password = (os.getenv("SHIPROCKET_PASSWORD") or "").strip()
    if not email or not password:
        raise RuntimeError(
            "Shiprocket credentials missing. Set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in server/.env."
        )
    resp = requests.post(
        "https://apiv2.shiprocket.in/v1/external/auth/login",
        json={"email": email, "password": password},
        timeout=15,
    )
    data = resp.json() if resp.content else {}
    if not resp.ok or not data.get("token"):
        raise RuntimeError(data.get("message") or f"Shiprocket login failed (HTTP {resp.status_code}).")
    _shiprocket_token_cache["token"] = data["token"]
    _shiprocket_token_cache["expires_at"] = now + 9 * 24 * 60 * 60  # tokens valid ~10 days
    return data["token"]


def create_shiprocket_order(order: Order, pickup_location: str | None = None) -> dict[str, Any]:
    """Create a Shiprocket adhoc shipment order from a Vidhyum Order snapshot."""
    token = get_shiprocket_token()
    ship = order.shipping_address or {}
    pickup = pickup_location or (os.getenv("SHIPROCKET_PICKUP_LOCATION") or "Primary").strip()

    order_items = [
        {
            "name": item.name,
            "sku": item.sku,
            "units": int(item.quantity),
            "selling_price": float(item.unit_price),
        }
        for item in order.items.all()
    ]
    payload = {
        "order_id": order.order_number,
        "order_date": order.created_at.strftime("%Y-%m-%d %H:%M"),
        "pickup_location": pickup,
        "billing_customer_name": ship.get("first_name") or order.customer_name.split(" ")[0],
        "billing_last_name": ship.get("last_name") or "",
        "billing_address": ship.get("street") or "NA",
        "billing_city": ship.get("city") or "Mumbai",
        "billing_pincode": str(ship.get("pin_code") or "400001"),
        "billing_state": ship.get("state") or "Maharashtra",
        "billing_country": "India",
        "billing_email": order.customer_email,
        "billing_phone": str(ship.get("phone") or order.customer_phone or "9999999999").replace("+", "")[-10:],
        "shipping_is_billing": True,
        "order_items": order_items,
        "payment_method": "COD" if order.payment_method == Order.PaymentMethod.COD else "Prepaid",
        "sub_total": float(order.subtotal),
        "length": 15,
        "breadth": 15,
        "height": 10,
        "weight": 0.5,
    }
    resp = requests.post(
        "https://apiv2.shiprocket.in/v1/external/orders/create/adhoc",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        json=payload,
        timeout=20,
    )
    data = resp.json() if resp.content else {}
    if not resp.ok:
        raise RuntimeError(data.get("message") or f"Shiprocket order create failed (HTTP {resp.status_code}).")
    return {
        "shiprocket_order_id": str(data.get("order_id") or ""),
        "shiprocket_shipment_id": str(data.get("shipment_id") or ""),
        "awb_number": str(data.get("awb_code") or ""),
        "courier_name": str(data.get("courier_name") or "Shiprocket Courier"),
    }


def assign_shiprocket_awb(shipment: Shipment, courier_id: int | None = None) -> dict[str, Any]:
    """Step 2 in Shiprocket: assign a courier & auto-generate a real AWB/tracking number.
    Requires Domestic KYC + wallet balance in Shiprocket.
    """
    if not shipment.shiprocket_shipment_id:
        raise RuntimeError("Create the Shiprocket order first so a shipment_id exists.")
    token = get_shiprocket_token()
    payload: dict[str, Any] = {"shipment_id": int(shipment.shiprocket_shipment_id)}
    if courier_id:
        payload["courier_id"] = int(courier_id)
    resp = requests.post(
        "https://apiv2.shiprocket.in/v1/external/courier/assign/awb",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        json=payload,
        timeout=20,
    )
    data = resp.json() if resp.content else {}
    awb_data = ((data.get("response") or {}).get("data") or {})
    if not resp.ok or data.get("awb_assign_status") == 0 or not awb_data.get("awb_code"):
        err_msg = (
            (data.get("response") or {}).get("data", {}).get("awb_assign_error")
            if isinstance((data.get("response") or {}).get("data"), dict)
            else None
        ) or data.get("message") or f"Shiprocket AWB assign failed (HTTP {resp.status_code}). Complete KYC & wallet balance if required."
        raise RuntimeError(err_msg)
    return {
        "awb_number": str(awb_data.get("awb_code") or "").strip().upper(),
        "courier_name": str(awb_data.get("courier_name") or shipment.courier_name).strip(),
    }


def fetch_shiprocket_tracking(awb_number: str) -> dict[str, Any]:
    if not awb_number:
        raise RuntimeError("AWB number is required to sync Shiprocket tracking.")
    token = get_shiprocket_token()
    resp = requests.get(
        f"https://apiv2.shiprocket.in/v1/external/courier/track/awb/{requests.utils.quote(awb_number)}",
        headers={"Authorization": f"Bearer {token}"},
        timeout=15,
    )
    data = resp.json() if resp.content else {}
    if not resp.ok:
        raise RuntimeError(data.get("message") or f"Shiprocket tracking error (HTTP {resp.status_code}).")
    td = data.get("tracking_data") or {}
    activities = td.get("shipment_track_activities") or []
    events = [
        {
            "status": a.get("sr-status-label") or a.get("status") or "In Transit",
            "location": a.get("location") or "",
            "description": a.get("activity") or a.get("status") or "Courier scan",
            "event_time": a.get("date"),
            "source": "shiprocket",
        }
        for a in activities
    ]
    return {
        "provider": "shiprocket",
        "tracking_url": td.get("track_url") or "",
        "estimated_delivery": td.get("etd") or "",
        "events": events,
    }


# --------------------------------------------------------------------------
# Ship24 API Adapter (direct on-site multi-courier tracking details)
# --------------------------------------------------------------------------
def fetch_ship24_tracking(awb_number: str) -> dict[str, Any]:
    api_key = (os.getenv("SHIP24_API_KEY") or "").strip()
    if not api_key:
        raise RuntimeError("SHIP24_API_KEY is not configured in server/.env.")
    if not awb_number:
        raise RuntimeError("AWB / tracking number is required for Ship24 tracking.")
    resp = requests.post(
        "https://api.ship24.com/public/v1/trackers/track",
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json={"trackingNumber": awb_number},
        timeout=15,
    )
    data = resp.json() if resp.content else {}
    if not resp.ok:
        errs = data.get("errors") or [{}]
        raise RuntimeError(errs[0].get("message") or f"Ship24 API error (HTTP {resp.status_code}).")

    trackings = (data.get("data") or {}).get("trackings") or []
    tracking = trackings[0] if trackings else {}
    raw_events = tracking.get("events") or []
    events = [
        {
            "status": e.get("statusMilestone") or e.get("status") or "In Transit",
            "location": e.get("location") or "",
            "description": e.get("status") or e.get("statusMilestone") or "Tracking update",
            "event_time": e.get("occurrenceDatetime"),
            "source": "ship24",
        }
        for e in raw_events
    ]
    return {
        "provider": "ship24",
        "tracking_url": "",
        "estimated_delivery": (((tracking.get("shipment") or {}).get("delivery") or {}).get("estimatedDeliveryDate") or ""),
        "events": events,
    }


def sync_shipment_tracking(shipment: Shipment) -> dict[str, Any]:
    if shipment.provider == Shipment.Provider.SHIP24:
        return fetch_ship24_tracking(shipment.awb_number)
    return fetch_shiprocket_tracking(shipment.awb_number)
