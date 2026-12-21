from __future__ import annotations

import json
import logging

import requests
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from rbac.audit import log_audit_event
from rbac.models import AuditLog
from rbac.permissions import HasPermission

from .frappe_client import _extract_frappe_error, _get_frappe_config, create_frappe_issue
from .models import InAppNotification
from .notifications import create_notification_for_roles

logger = logging.getLogger(__name__)


def _frappe_get_list(
    doctype: str,
    fields: list[str],
    *,
    filters: list | None = None,
    limit: int = 50,
    order_by: str | None = None,
) -> tuple[list[dict], str | None]:
    """Fetch a Frappe DocType list safely, returning (rows, error_message)."""
    config = _get_frappe_config()
    if not config:
        return [], "Frappe integration is not configured."

    frappe_url, api_key, api_secret = config
    params: dict[str, str | int] = {
        "fields": json.dumps(fields),
        "limit_page_length": limit,
    }
    if filters:
        params["filters"] = json.dumps(filters)
    if order_by:
        params["order_by"] = order_by

    try:
        resp = requests.get(
            f"{frappe_url}/api/resource/{doctype}",
            params=params,
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Accept": "application/json",
            },
            timeout=10,
        )
        if resp.status_code == 403:
            return [], f"Frappe API user does not have read permission for '{doctype}'."
        if resp.status_code == 404:
            return [], f"Frappe DocType '{doctype}' is not installed."
        resp.raise_for_status()
        return resp.json().get("data", []), None
    except requests.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe GET %s failed: %s", doctype, detail)
        return [], detail


def _frappe_create_doc(doctype: str, payload: dict) -> tuple[dict | None, str | None]:
    """Create a Frappe document via REST API, returning (doc, error_message)."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."

    frappe_url, api_key, api_secret = config
    try:
        resp = requests.post(
            f"{frappe_url}/api/resource/{doctype}",
            json=payload,
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            timeout=10,
        )
        resp.raise_for_status()
        return resp.json().get("data"), None
    except requests.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe POST %s failed: %s", doctype, detail)
        return None, detail


def _frappe_update_doc(doctype: str, name: str, payload: dict) -> tuple[dict | None, str | None]:
    """Update a Frappe document via REST API, returning (doc, error_message)."""
    config = _get_frappe_config()
    if not config:
        return None, "Frappe integration is not configured."

    frappe_url, api_key, api_secret = config
    try:
        resp = requests.put(
            f"{frappe_url}/api/resource/{doctype}/{name}",
            json=payload,
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            timeout=10,
        )
        resp.raise_for_status()
        return resp.json().get("data"), None
    except requests.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe PUT %s/%s failed: %s", doctype, name, detail)
        return None, detail


def _frappe_delete_doc(doctype: str, name: str) -> tuple[bool, str | None]:
    """Delete a Frappe document via REST API, returning (ok, error_message)."""
    config = _get_frappe_config()
    if not config:
        return False, "Frappe integration is not configured."

    frappe_url, api_key, api_secret = config
    try:
        resp = requests.delete(
            f"{frappe_url}/api/resource/{doctype}/{name}",
            headers={
                "Authorization": f"token {api_key}:{api_secret}",
                "Accept": "application/json",
            },
            timeout=10,
        )
        resp.raise_for_status()
        return True, None
    except requests.RequestException as exc:
        detail = _extract_frappe_error(exc)
        logger.warning("Frappe DELETE %s/%s failed: %s", doctype, name, detail)
        return False, detail


class UpdateSkuSerializer(serializers.Serializer):
    item_name = serializers.CharField(max_length=140, required=False)
    item_group = serializers.CharField(max_length=140, required=False)


class OrderRequestStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=["Open", "Replied", "On Hold", "Resolved", "Closed"])


class CreateSkuSerializer(serializers.Serializer):
    item_code = serializers.CharField(max_length=140)
    item_name = serializers.CharField(max_length=140)
    item_group = serializers.CharField(max_length=140, default="Products")
    stock_uom = serializers.CharField(max_length=64, default="Nos")
    standard_rate = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, default=0)


class CreateSupplierSerializer(serializers.Serializer):
    supplier_name = serializers.CharField(max_length=140)
    supplier_group = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    supplier_type = serializers.ChoiceField(choices=["Company", "Individual"], default="Company")


class OrderRequestSerializer(serializers.Serializer):
    item_summary = serializers.CharField(max_length=180)
    quantity = serializers.IntegerField(min_value=1, max_value=100000, default=1)
    priority = serializers.ChoiceField(choices=["Low", "Medium", "High"], default="Medium")
    notes = serializers.CharField(max_length=1500, required=False, allow_blank=True, default="")


class InventoryWorkspaceView(APIView):
    """Warehouse & inventory snapshot from Frappe/ERPNext."""

    permission_classes = [HasPermission("inventory.view")]

    def get(self, request):
        notices: list[str] = []
        warehouses, wh_err = _frappe_get_list(
            "Warehouse",
            ["name"],
            limit=100,
        )
        if wh_err:
            notices.append(wh_err)

        stock_bins, bin_err = _frappe_get_list(
            "Bin",
            ["item_code", "warehouse", "actual_qty", "reserved_qty", "projected_qty"],
            limit=50,
        )
        if bin_err:
            notices.append(bin_err)

        stock_entries, se_err = _frappe_get_list(
            "Stock Entry",
            ["name", "stock_entry_type", "posting_date", "docstatus"],
            limit=25,
            order_by="creation desc",
        )
        if se_err:
            notices.append(se_err)

        items, _ = _frappe_get_list("Item", ["name", "item_name", "item_group"], limit=50)

        return Response(
            {
                "warehouses": warehouses,
                "stock_bins": stock_bins,
                "stock_entries": stock_entries,
                "items_count": len(items),
                "notices": notices,
            },
            status=status.HTTP_200_OK,
        )


class SkuWorkspaceView(APIView):
    """SKU catalog & item groups from Frappe/ERPNext."""

    permission_classes = [HasPermission("sku.view")]

    def get(self, request):
        notices: list[str] = []
        items, item_err = _frappe_get_list(
            "Item",
            ["name", "item_name", "item_group"],
            limit=100,
        )
        if item_err:
            notices.append(item_err)

        item_groups, grp_err = _frappe_get_list(
            "Item Group",
            ["name", "parent_item_group"],
            limit=100,
        )
        if grp_err:
            notices.append(grp_err)

        return Response(
            {
                "items": items,
                "item_groups": item_groups,
                "notices": notices,
            },
            status=status.HTTP_200_OK,
        )


class SkuCreateView(APIView):
    """Create a new SKU (Item) in Frappe/ERPNext."""

    permission_classes = [HasPermission("sku.manage")]

    def post(self, request):
        serializer = CreateSkuSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        payload = {
            "item_code": data["item_code"].strip(),
            "item_name": data["item_name"].strip(),
            "item_group": data["item_group"].strip() or "Products",
            "stock_uom": data["stock_uom"].strip() or "Nos",
            "is_stock_item": 1,
            "standard_rate": float(data.get("standard_rate") or 0),
        }
        doc, err = _frappe_create_doc("Item", payload)
        if not doc:
            return Response(
                {"error": err or "Could not create SKU in Frappe."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="sku",
            target_id=str(doc.get("name") or payload["item_code"]),
            target_label=payload["item_name"],
            details={"source": "sku_workspace", "item_code": payload["item_code"], "item_group": payload["item_group"]},
            request=request,
        )
        return Response({"item": doc}, status=status.HTTP_201_CREATED)


class MaterialsWorkspaceView(APIView):
    """Suppliers, raw material items, and procurement requests from Frappe."""

    permission_classes = [HasPermission("materials.view")]

    def get(self, request):
        notices: list[str] = []
        suppliers, sup_err = _frappe_get_list(
            "Supplier",
            ["name", "supplier_group"],
            limit=100,
        )
        if sup_err:
            notices.append(sup_err)

        items, item_err = _frappe_get_list(
            "Item",
            ["name", "item_name", "item_group"],
            limit=100,
        )
        if item_err:
            notices.append(item_err)

        material_items = [
            it
            for it in items
            if (it.get("item_group") or "").lower() in {"raw material", "consumable", "materials"}
        ]

        material_requests, mr_err = _frappe_get_list(
            "Material Request",
            ["name", "material_request_type", "status", "transaction_date"],
            limit=30,
            order_by="creation desc",
        )
        if mr_err:
            notices.append(mr_err)

        boms, bom_err = _frappe_get_list(
            "BOM",
            ["name", "item", "is_active", "total_cost"],
            limit=30,
        )
        if bom_err:
            notices.append(bom_err)

        return Response(
            {
                "suppliers": suppliers,
                "material_items": material_items,
                "all_items_count": len(items),
                "material_requests": material_requests,
                "boms": boms,
                "notices": notices,
            },
            status=status.HTTP_200_OK,
        )


class SupplierCreateView(APIView):
    """Create a new Supplier in Frappe/ERPNext."""

    permission_classes = [HasPermission("materials.manage")]

    def post(self, request):
        serializer = CreateSupplierSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        payload = {
            "supplier_name": data["supplier_name"].strip(),
            "supplier_type": data["supplier_type"],
        }
        if data.get("supplier_group"):
            payload["supplier_group"] = data["supplier_group"].strip()

        doc, err = _frappe_create_doc("Supplier", payload)
        if not doc:
            return Response(
                {"error": err or "Could not create Supplier in Frappe."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="supplier",
            target_id=str(doc.get("name") or payload["supplier_name"]),
            target_label=payload["supplier_name"],
            details={"source": "materials_workspace"},
            request=request,
        )
        return Response({"supplier": doc}, status=status.HTTP_201_CREATED)


class OrdersWorkspaceView(APIView):
    """Sales Orders, Purchase Orders, and Buyer Order Requests from Frappe."""

    permission_classes = [HasPermission("orders.view")]

    def get(self, request):
        notices: list[str] = []
        sales_orders, so_err = _frappe_get_list(
            "Sales Order",
            ["name", "status", "transaction_date", "grand_total"],
            limit=30,
            order_by="creation desc",
        )
        if so_err:
            notices.append(so_err)

        purchase_orders, po_err = _frappe_get_list(
            "Purchase Order",
            ["name", "supplier", "status", "transaction_date", "grand_total"],
            limit=30,
            order_by="creation desc",
        )
        if po_err:
            notices.append(po_err)

        issues, _ = _frappe_get_list(
            "Issue",
            ["name", "subject", "status", "priority", "creation", "raised_by"],
            limit=50,
            order_by="creation desc",
        )
        order_requests = [
            iss for iss in issues if (iss.get("subject") or "").startswith("[Order Request]")
        ]

        return Response(
            {
                "sales_orders": sales_orders,
                "purchase_orders": purchase_orders,
                "order_requests": order_requests,
                "notices": notices,
            },
            status=status.HTTP_200_OK,
        )


class OrderRequestCreateView(APIView):
    """Submit a Buyer/Staff order request logged to Frappe Issue + notifications."""

    permission_classes = [HasPermission("orders.create")]

    def post(self, request):
        serializer = OrderRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        subject = f"[Order Request] {data['item_summary'].strip()} (Qty: {data['quantity']})"
        description = (
            f"Requested By: {request.user.full_name or request.user.email} ({request.user.email})\n"
            f"Item / SKU: {data['item_summary'].strip()}\n"
            f"Quantity: {data['quantity']}\n"
            f"Notes: {data.get('notes') or 'None'}"
        )
        doc, err = create_frappe_issue(
            subject=subject,
            description=description,
            priority=data["priority"],
            raised_by=request.user.email,
        )
        if not doc:
            return Response(
                {"error": err or "Could not submit order request to Frappe."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        create_notification_for_roles(
            ["superadmin", "admin", "warehouse-manager"],
            category=InAppNotification.CATEGORY_ISSUE_SYNC,
            title="New Order Request",
            message=f"{request.user.full_name or request.user.email} requested {data['quantity']}x {data['item_summary']}.",
            link="/orders",
            exclude_user_id=request.user.id,
        )
        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="order_request",
            target_id=str(doc.get("name") or ""),
            target_label=subject,
            details={"quantity": data["quantity"], "priority": data["priority"]},
            request=request,
        )
        return Response({"order_request": doc}, status=status.HTTP_201_CREATED)


class SkuDetailView(APIView):
    """Update or delete a SKU (Item) in Frappe/ERPNext."""

    permission_classes = [HasPermission("sku.manage")]

    def patch(self, request, item_code: str):
        serializer = UpdateSkuSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = {k: v.strip() for k, v in serializer.validated_data.items() if v is not None}
        if not payload:
            return Response({"error": "No fields provided to update."}, status=status.HTTP_400_BAD_REQUEST)

        doc, err = _frappe_update_doc("Item", item_code, payload)
        if not doc:
            return Response(
                {"error": err or "Could not update SKU in Frappe."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="sku",
            target_id=item_code,
            target_label=payload.get("item_name") or item_code,
            details={"source": "sku_workspace", "updated_fields": list(payload.keys())},
            request=request,
        )
        return Response({"item": doc}, status=status.HTTP_200_OK)

    def delete(self, request, item_code: str):
        ok, err = _frappe_delete_doc("Item", item_code)
        if not ok:
            return Response(
                {"error": err or "Could not delete SKU in Frappe."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_DELETED,
            target_type="sku",
            target_id=item_code,
            target_label=item_code,
            details={"source": "sku_workspace"},
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class OrderRequestStatusView(APIView):
    """Update status of a Frappe Order Request (Issue)."""

    permission_classes = [HasPermission("orders.view")]

    def patch(self, request, issue_name: str):
        serializer = OrderRequestStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data["status"]

        doc, err = _frappe_update_doc("Issue", issue_name, {"status": new_status})
        if not doc:
            return Response(
                {"error": err or "Could not update order request status in Frappe."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        log_audit_event(
            actor=request.user,
            action=AuditLog.ACTION_USER_UPDATED,
            target_type="order_request",
            target_id=issue_name,
            target_label=f"{issue_name} -> {new_status}",
            details={"source": "orders_workspace", "status": new_status},
            request=request,
        )
        create_notification_for_roles(
            ["superadmin", "admin", "warehouse-manager"],
            category=InAppNotification.CATEGORY_ISSUE_SYNC,
            title=f"Order Request {new_status}",
            message=f"{request.user.full_name or request.user.email} marked {issue_name} as {new_status}.",
            link="/orders",
            exclude_user_id=request.user.id,
        )
        return Response({"order_request": doc}, status=status.HTTP_200_OK)
