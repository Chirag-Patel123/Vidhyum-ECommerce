import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { IconDownload, IconExternalLink, IconFileInvoice, IconPrinter, IconRefresh, IconSearch, IconTruck } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import { LiveTrackingMap } from "@/shared/components/LiveTrackingMap";
import { exportToCsv } from "@/shared/utils/exportCsv";
import { sortRows } from "@/shared/utils/sortRows";
import { ordersApi } from "../api/orders.api";

const STOREFRONT_URL = (import.meta.env.VITE_BUYER_URL || "http://localhost:5173").replace(/\/$/, "");

const ORDER_STATUSES = [
  "pending_payment",
  "awaiting_verification",
  "pending_po_approval",
  "confirmed",
  "processing",
  "packed",
  "in_transit",
  "delivered",
  "payment_rejected",
  "cancelled",
];

const formatLabel = (val) => String(val || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const printTaxInvoice = (order) => {
  if (!order) return;
  const addr = order.shipping_address || {};
  const invNo = order.invoice?.invoice_number || `INV-${order.order_number.replace("VDH-", "")}`;
  const issuedDate = new Date(order.invoice?.issued_at || order.created_at).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const rowsHtml = (order.items || [])
    .map(
      (it) => `
        <tr>
          <td>${it.sku || ""}</td>
          <td>${it.name || ""}</td>
          <td style="text-align:right">₹${Number(it.unit_price).toLocaleString("en-IN")}</td>
          <td style="text-align:right">${it.quantity}</td>
          <td style="text-align:right"><strong>₹${Number(it.line_total).toLocaleString("en-IN")}</strong></td>
        </tr>`
    )
    .join("");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice ${invNo}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #1f2937; margin: 32px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #5D87FF; padding-bottom: 16px; margin-bottom: 24px; }
    .brand { font-size: 22px; font-weight: 700; color: #2B3A6B; }
    .muted { color: #6b7280; font-size: 13px; }
    .meta { display: flex; justify-content: space-between; margin-bottom: 24px; gap: 24px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th, td { border: 1px solid #e5e7eb; padding: 10px; font-size: 13px; text-align: left; }
    th { background: #f8fafc; font-weight: 700; }
    .totals { text-align: right; font-size: 14px; line-height: 1.8; }
    .grand { font-size: 18px; font-weight: 700; color: #2B3A6B; border-top: 2px solid #e5e7eb; padding-top: 8px; margin-top: 6px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">Vidhyum Electrosystems Pvt. Ltd.</div>
      <div class="muted">Industrial Electricals &amp; Switchgear</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:18px;font-weight:700">TAX INVOICE</div>
      <div class="muted">Invoice #: <strong>${invNo}</strong></div>
      <div class="muted">Order #: <strong>${order.order_number}</strong></div>
      <div class="muted">Date: ${issuedDate}</div>
    </div>
  </div>
  <div class="meta">
    <div>
      <div style="font-weight:700;margin-bottom:4px">Billed / Shipped To</div>
      <div>${order.customer_name || ""}</div>
      <div class="muted">${order.customer_email || ""}</div>
      <div class="muted">${addr.street || ""}, ${addr.city || ""}, ${addr.state || ""} ${addr.pin_code || ""}</div>
      ${order.gstin ? `<div class="muted">GSTIN: ${order.gstin}</div>` : ""}
    </div>
    <div style="text-align:right">
      <div style="font-weight:700;margin-bottom:4px">Payment &amp; Status</div>
      <div class="muted">Method: ${formatLabel(order.payment_method)}</div>
      <div class="muted">Payment: ${formatLabel(order.payment_status)}</div>
      <div class="muted">Order Status: ${formatLabel(order.status)}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>SKU</th>
        <th>Product</th>
        <th style="text-align:right">Unit Price</th>
        <th style="text-align:right">Qty</th>
        <th style="text-align:right">Line Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div>Subtotal: ₹${Number(order.subtotal).toLocaleString("en-IN")}</div>
    <div>Shipping: ₹${Number(order.shipping_fee).toLocaleString("en-IN")}</div>
    <div class="grand">Grand Total: ₹${Number(order.total).toLocaleString("en-IN")}</div>
  </div>
  <p class="muted" style="margin-top:32px;text-align:center">This is a computer-generated invoice from Vidhyum Electrosystems.</p>
  <script>window.onload = function() { window.print(); }</script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=860,height=720");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
};

export default function OrdersFulfillmentPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("orders.manage");

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [orderBy, setOrderBy] = useState("");
  const [order, setOrder] = useState("asc");

  const handleSort = (col) => {
    setOrder((prev) => (orderBy === col && prev === "asc" ? "desc" : "asc"));
    setOrderBy(col);
    setPage(0);
  };

  useEffect(() => {
    setPage(0);
  }, [statusFilter, search]);
  const [updatingId, setUpdatingId] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [trackingOrder, setTrackingOrder] = useState(null);
  const [logisticsCfg, setLogisticsCfg] = useState({ shiprocket_configured: false, ship24_configured: false, shiprocket_test_mode: true });
  const [shipForm, setShipForm] = useState({ provider: "shiprocket", courierName: "Shiprocket Courier", awbNumber: "", currentLocation: "Dispatch Warehouse" });
  const [busyTrack, setBusyTrack] = useState(false);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadOrders = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    if (!silent) setError("");
    try {
      const [data, cfg] = await Promise.all([
        ordersApi.listOrders(),
        ordersApi.getLogisticsStatus().catch(() => ({})),
      ]);
      const list = data || [];
      setOrders(list);
      if (cfg) setLogisticsCfg((prev) => ({ ...prev, ...cfg }));
      setTrackingOrder((prev) => (prev ? list.find((o) => o.id === prev.id) || prev : null));
    } catch (err) {
      if (!silent) setError(getApiErrorMessage(err, "Could not load orders."));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Auto-poll every 3s while tracking modal is open so rider vehicle & COD status stay live
  useEffect(() => {
    if (!trackingOrder) return undefined;
    const id = setInterval(() => loadOrders({ silent: true }), 3000);
    return () => clearInterval(id);
  }, [trackingOrder, loadOrders]);

  const openTrackingModal = (order) => {
    setTrackingOrder(order);
    const shp = order.shipment;
    setShipForm({
      provider: shp?.provider || "shiprocket",
      courierName: shp?.courierName || (shp?.provider === "ship24" ? "Ship24 Tracked Courier" : "Shiprocket Courier"),
      awbNumber: shp?.awbNumber || "",
      currentLocation: shp?.currentLocation || "Dispatch Warehouse",
    });
  };

  const handleSaveShipment = async (e, { createShiprocketOrder = false } = {}) => {
    if (e) e.preventDefault();
    if (!trackingOrder) return;
    setBusyTrack(true);
    try {
      const res = await ordersApi.saveShipment(trackingOrder.id, { ...shipForm, createShiprocketOrder });
      setToast({ open: true, message: res.message || "Shipment saved.", severity: "success" });
      await loadOrders({ silent: true });
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Could not save shipment."), severity: "error" });
    } finally {
      setBusyTrack(false);
    }
  };

  const handleAssignAwb = async () => {
    if (!trackingOrder) return;
    setBusyTrack(true);
    try {
      const res = await ordersApi.assignAwb(trackingOrder.id);
      setToast({ open: true, message: res.message || "AWB assigned.", severity: "success" });
      await loadOrders({ silent: true });
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "AWB assign failed."), severity: "error" });
    } finally {
      setBusyTrack(false);
    }
  };

  const handleSyncTracking = async () => {
    if (!trackingOrder) return;
    setBusyTrack(true);
    try {
      const res = await ordersApi.syncTracking(trackingOrder.id);
      setToast({ open: true, message: res.message || "Tracking synced.", severity: "success" });
      await loadOrders({ silent: true });
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Tracking sync failed."), severity: "error" });
    } finally {
      setBusyTrack(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (o.order_number || "").toLowerCase().includes(q) ||
        (o.customer_name || "").toLowerCase().includes(q) ||
        (o.customer_email || "").toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  const handleStatusChange = async (orderId, newStatus) => {
    setUpdatingId(orderId);
    try {
      const updated = await ordersApi.updateStatus(orderId, newStatus);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      if (selectedOrder?.id === orderId) setSelectedOrder(updated);
      setToast({ open: true, message: `Order ${updated.order_number} moved to ${formatLabel(newStatus)}.`, severity: "success" });
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Failed to update status."), severity: "error" });
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={2} mb={3}>
        <Box>
          <Typography variant="h4" fontWeight={700}>
            Orders &amp; Fulfillment
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Track Vidhyum orders, advance fulfillment statuses, and inspect tax invoices
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconDownload size={16} />}
            disabled={filtered.length === 0}
            onClick={() =>
              exportToCsv("vidhyum_orders.csv", filtered, [
                { label: "Order #", key: "order_number" },
                { label: "Customer", key: "customer_name" },
                { label: "Email", key: "customer_email" },
                { label: "Items", key: "item_count" },
                { label: "Total (INR)", key: "total" },
                { label: "Payment Method", key: "payment_method" },
                { label: "Payment Status", key: "payment_status" },
                { label: "Order Status", key: "status" },
                { label: "Invoice", value: (o) => o.invoice?.invoice_number || "" },
                { label: "Created", key: "created_at" },
              ])
            }
          >
            Export CSV
          </Button>
          <Button variant="outlined" size="small" startIcon={<IconRefresh size={16} />} onClick={loadOrders} disabled={loading}>
            Refresh
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <DashboardCard
        title={`Orders (${filtered.length})`}
        action={
          <TextField
            size="small"
            placeholder="Search order #, name, email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{ startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} /> }}
          />
        }
      >
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={2}>
          <Chip size="small" label={`All (${orders.length})`} color={statusFilter === "all" ? "primary" : "default"} variant={statusFilter === "all" ? "filled" : "outlined"} onClick={() => setStatusFilter("all")} />
          {ORDER_STATUSES.map((st) => {
            const cnt = orders.filter((o) => o.status === st).length;
            if (cnt === 0) return null;
            return (
              <Chip
                key={st}
                size="small"
                label={`${formatLabel(st)} (${cnt})`}
                color={statusFilter === st ? "primary" : "default"}
                variant={statusFilter === st ? "filled" : "outlined"}
                onClick={() => setStatusFilter(st)}
              />
            );
          })}
        </Stack>

        {loading ? (
          <Box display="flex" justifyContent="center" py={5}><CircularProgress /></Box>
        ) : (
          <>
          <TableContainer sx={{ maxHeight: 620 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell><TableSortLabel active={orderBy === "order_number"} direction={orderBy === "order_number" ? order : "asc"} onClick={() => handleSort("order_number")}>Order #</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "customer_name"} direction={orderBy === "customer_name" ? order : "asc"} onClick={() => handleSort("customer_name")}>Customer</TableSortLabel></TableCell>
                  <TableCell align="right"><TableSortLabel active={orderBy === "total"} direction={orderBy === "total" ? order : "asc"} onClick={() => handleSort("total")}>Total (₹)</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "payment_status"} direction={orderBy === "payment_status" ? order : "asc"} onClick={() => handleSort("payment_status")}>Payment</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "status"} direction={orderBy === "status" ? order : "asc"} onClick={() => handleSort("status")}>Fulfillment Status</TableSortLabel></TableCell>
                  <TableCell align="right">Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center">
                      <Typography variant="body2" color="text.secondary" py={3}>No orders match your filters.</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  sortRows(filtered, orderBy, order, { total: (r) => Number(r.total || 0) }).slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((o) => (
                    <TableRow key={o.id} hover>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={700}>{o.order_number}</Typography>
                        <Typography variant="caption" color="text.secondary">{new Date(o.created_at).toLocaleDateString()}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{o.customer_name}</Typography>
                        <Typography variant="caption" color="text.secondary">{o.customer_email}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={700}>₹{Number(o.total).toLocaleString("en-IN")}</Typography>
                        <Typography variant="caption" color="text.secondary">{o.item_count} item(s)</Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={`${formatLabel(o.payment_method)} · ${formatLabel(o.payment_status)}`}
                          color={o.payment_status === "paid" ? "success" : o.payment_status === "rejected" ? "error" : "warning"}
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell>
                        {canManage ? (
                          <Select
                            size="small"
                            value={o.status}
                            disabled={updatingId === o.id}
                            onChange={(e) => handleStatusChange(o.id, e.target.value)}
                            sx={{ minWidth: 165, fontSize: "0.8rem" }}
                          >
                            {ORDER_STATUSES.map((st) => (
                              <MenuItem key={st} value={st}>{formatLabel(st)}</MenuItem>
                            ))}
                          </Select>
                        ) : (
                          <Chip size="small" label={formatLabel(o.status)} color="primary" variant="outlined" />
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <Tooltip title="Shiprocket / Ship24 Tracking & Rider View">
                            <Button
                              size="small"
                              variant={o.shipment ? "contained" : "outlined"}
                              color={o.shipment ? "primary" : "info"}
                              startIcon={<IconTruck size={15} />}
                              onClick={() => openTrackingModal(o)}
                            >
                              {o.shipment ? "Track" : "Ship"}
                            </Button>
                          </Tooltip>
                          <Tooltip title="View order & invoice">
                            <Button size="small" startIcon={<IconFileInvoice size={15} />} onClick={() => setSelectedOrder(o)}>
                              {o.invoice?.invoice_number ? "Invoice" : "View"}
                            </Button>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={filtered.length}
            page={page}
            onPageChange={(_, newPage) => setPage(newPage)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(parseInt(e.target.value, 10));
              setPage(0);
            }}
            rowsPerPageOptions={[10, 25, 50, 100]}
          />
          </>
        )}
      </DashboardCard>

      <Drawer
        anchor="right"
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 680, md: 760 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", flexShrink: 0 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="h6" fontWeight={700}>Order {selectedOrder?.order_number}</Typography>
              <Typography variant="caption" color="text.secondary">{selectedOrder?.customer_name} ({selectedOrder?.customer_email})</Typography>
            </Box>
            {selectedOrder?.invoice && (
              <Chip color="primary" size="small" label={`Invoice: ${selectedOrder.invoice.invoice_number}`} />
            )}
          </Stack>
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
          {selectedOrder && (
            <Stack spacing={2.5}>
              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={0.5}>Shipping Address</Typography>
                <Typography variant="body2" color="text.secondary">
                  {selectedOrder.shipping_address?.first_name} {selectedOrder.shipping_address?.last_name}
                  {selectedOrder.shipping_address?.company ? ` — ${selectedOrder.shipping_address.company}` : ""},{" "}
                  {selectedOrder.shipping_address?.street}, {selectedOrder.shipping_address?.city},{" "}
                  {selectedOrder.shipping_address?.state} {selectedOrder.shipping_address?.pin_code}
                </Typography>
              </Box>
              <Divider />
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>SKU</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Product</TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">Unit (₹)</TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">Qty</TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">Total (₹)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(selectedOrder.items || []).map((it) => (
                      <TableRow key={it.id}>
                        <TableCell>{it.sku}</TableCell>
                        <TableCell>{it.name}</TableCell>
                        <TableCell align="right">₹{Number(it.unit_price).toLocaleString("en-IN")}</TableCell>
                        <TableCell align="right">{it.quantity}</TableCell>
                        <TableCell align="right">₹{Number(it.line_total).toLocaleString("en-IN")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              <Box textAlign="right">
                <Typography variant="body2">Subtotal: ₹{Number(selectedOrder.subtotal).toLocaleString("en-IN")}</Typography>
                <Typography variant="body2">Shipping: ₹{Number(selectedOrder.shipping_fee).toLocaleString("en-IN")}</Typography>
                <Typography variant="subtitle1" fontWeight={700}>Grand Total: ₹{Number(selectedOrder.total).toLocaleString("en-IN")}</Typography>
              </Box>
              {(selectedOrder.status_history || []).length > 0 && (
                <>
                  <Divider />
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700} mb={1.5}>
                      Status Timeline
                    </Typography>
                    <Stack spacing={0}>
                      {selectedOrder.status_history.map((h, idx) => {
                        const isLast = idx === selectedOrder.status_history.length - 1;
                        const dotColors = ["#5D87FF", "#49BEFF", "#13DEB9", "#FFAE1F", "#FA896B"];
                        const dotColor = dotColors[idx % dotColors.length];
                        return (
                          <Stack key={h.id} direction="row" spacing={1.75} alignItems="stretch">
                            <Box sx={{ width: 118, flexShrink: 0, pt: 0.25 }}>
                              <Typography variant="caption" color="text.secondary" fontWeight={500}>
                                {new Date(h.created_at).toLocaleDateString("en-IN", {
                                  day: "2-digit",
                                  month: "short",
                                })}{" "}
                                ·{" "}
                                {new Date(h.created_at).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </Typography>
                            </Box>
                            <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                              <Box
                                sx={{
                                  width: 11,
                                  height: 11,
                                  borderRadius: "50%",
                                  border: `2.5px solid ${dotColor}`,
                                  bgcolor: "#fff",
                                  mt: 0.45,
                                  flexShrink: 0,
                                }}
                              />
                              {!isLast && (
                                <Box
                                  sx={{
                                    width: "2px",
                                    flexGrow: 1,
                                    bgcolor: "#E5EAEF",
                                    minHeight: 20,
                                    my: 0.4,
                                  }}
                                />
                              )}
                            </Box>
                            <Box sx={{ pb: isLast ? 0 : 1.5 }}>
                              <Typography variant="subtitle2" fontWeight={600} lineHeight={1.25}>
                                {formatLabel(h.to_status)}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" display="block">
                                {h.changed_by_email || "System"}
                                {h.note ? ` · ${h.note}` : ""}
                              </Typography>
                            </Box>
                          </Stack>
                        );
                      })}
                    </Stack>
                  </Box>
                </>
              )}
            </Stack>
          )}
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default", flexShrink: 0 }}>
          <Button
            variant="outlined"
            startIcon={<IconPrinter size={16} />}
            onClick={() => printTaxInvoice(selectedOrder)}
            sx={{ textTransform: "none", fontWeight: 600 }}
          >
            Print / Download Invoice
          </Button>
          <Button variant="contained" onClick={() => setSelectedOrder(null)}>
            Close
          </Button>
        </Stack>
      </Drawer>

      <Drawer
        anchor="right"
        open={Boolean(trackingOrder)}
        onClose={() => setTrackingOrder(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 680, md: 760 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", flexShrink: 0 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="h6" fontWeight={700}>
                Shipping &amp; Tracking · {trackingOrder?.order_number}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Shiprocket: {logisticsCfg.shiprocket_configured ? (logisticsCfg.shiprocket_test_mode ? "Configured (Test Mode)" : "Live") : "Not set in server/.env"} · Ship24: {logisticsCfg.ship24_configured ? "Configured" : "Not set in server/.env"}
              </Typography>
            </Box>
            {trackingOrder?.shipment?.riderToken && (
              <Button
                component="a"
                href={`${STOREFRONT_URL}/rider/${trackingOrder.shipment.riderToken}`}
                target="_blank"
                rel="noreferrer"
                size="small"
                variant="contained"
                color="success"
                startIcon={<IconExternalLink size={15} />}
              >
                Open Rider View
              </Button>
            )}
          </Stack>
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
          {trackingOrder && (
            <Stack spacing={2.5}>
              <Box component="form" onSubmit={handleSaveShipment}>
                <Stack spacing={2}>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <Select
                      size="small"
                      value={shipForm.provider}
                      onChange={(e) =>
                        setShipForm((f) => ({
                          ...f,
                          provider: e.target.value,
                          courierName: e.target.value === "ship24" ? "Ship24 Tracked Courier" : "Shiprocket Courier",
                        }))
                      }
                      sx={{ minWidth: 180 }}
                    >
                      <MenuItem value="shiprocket">Shiprocket (Parcel + Track)</MenuItem>
                      <MenuItem value="ship24">Ship24 (Live Tracking)</MenuItem>
                    </Select>
                    <TextField
                      size="small"
                      fullWidth
                      label="Courier Partner"
                      value={shipForm.courierName}
                      onChange={(e) => setShipForm((f) => ({ ...f, courierName: e.target.value }))}
                    />
                    <TextField
                      size="small"
                      fullWidth
                      label="AWB / Tracking Number"
                      value={shipForm.awbNumber}
                      onChange={(e) => setShipForm((f) => ({ ...f, awbNumber: e.target.value }))}
                      placeholder="Enter AWB or auto-create via Shiprocket"
                    />
                  </Stack>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Button type="submit" variant="contained" size="small" disabled={busyTrack || !canManage}>
                      {busyTrack ? "Saving…" : "Save Shipment & AWB"}
                    </Button>
                    {shipForm.provider === "shiprocket" && (
                      <Button
                        type="button"
                        variant="outlined"
                        color="primary"
                        size="small"
                        disabled={busyTrack || !canManage}
                        onClick={() => handleSaveShipment(null, { createShiprocketOrder: true })}
                      >
                        Create Shiprocket Order
                      </Button>
                    )}
                    {trackingOrder.shipment?.shiprocketShipmentId && !trackingOrder.shipment?.awbNumber && (
                      <Button
                        type="button"
                        variant="contained"
                        color="secondary"
                        size="small"
                        disabled={busyTrack || !canManage}
                        onClick={handleAssignAwb}
                      >
                        Assign AWB (Shiprocket)
                      </Button>
                    )}
                    {trackingOrder.shipment && (
                      <Button
                        type="button"
                        variant="outlined"
                        size="small"
                        startIcon={<IconRefresh size={15} />}
                        disabled={busyTrack || !canManage}
                        onClick={handleSyncTracking}
                      >
                        Sync Live Tracking
                      </Button>
                    )}
                  </Stack>
                </Stack>
              </Box>

              {trackingOrder.shipment && (
                <>
                  <LiveTrackingMap
                    lat={trackingOrder.status === "delivered" || trackingOrder.shipment.deliveredAt ? null : trackingOrder.shipment.lastLat}
                    lng={trackingOrder.status === "delivered" || trackingOrder.shipment.deliveredAt ? null : trackingOrder.shipment.lastLng}
                    locationLabel={trackingOrder.shipment.currentLocation}
                    destinationAddress={`${trackingOrder.shipping_address?.street || ""}, ${trackingOrder.shipping_address?.city || ""}, ${trackingOrder.shipping_address?.state || ""} ${trackingOrder.shipping_address?.pin_code || ""}`}
                    height={240}
                    isDelivered={trackingOrder.status === "delivered" || Boolean(trackingOrder.shipment.deliveredAt)}
                  />
                  {trackingOrder.shipment.deliveryRating && (
                    <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: "success.lighter", border: "1px solid", borderColor: "success.light" }}>
                      <Typography variant="subtitle2" fontWeight={700}>
                        Customer Delivery Feedback: {"★".repeat(trackingOrder.shipment.deliveryRating)}{"☆".repeat(5 - trackingOrder.shipment.deliveryRating)} ({trackingOrder.shipment.deliveryRating}/5)
                      </Typography>
                      {trackingOrder.shipment.deliveryFeedback && (
                        <Typography variant="caption" color="text.secondary" display="block">
                          “{trackingOrder.shipment.deliveryFeedback}”
                        </Typography>
                      )}
                    </Box>
                  )}
                  {(trackingOrder.shipment.events || []).length > 0 && (
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700} mb={1}>
                        Tracking Timeline ({trackingOrder.shipment.provider.toUpperCase()})
                      </Typography>
                      <Stack spacing={0.75}>
                        {trackingOrder.shipment.events.map((ev) => (
                          <Box key={ev.id} sx={{ p: 1.25, borderRadius: 1.5, bgcolor: "action.hover" }}>
                            <Typography variant="body2" fontWeight={600}>
                              {ev.status}{ev.location ? ` · ${ev.location}` : ""}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {ev.description}
                            </Typography>
                            <Typography variant="caption" color="text.disabled">
                              {new Date(ev.eventTime).toLocaleString("en-IN")} · via {ev.source}
                            </Typography>
                          </Box>
                        ))}
                      </Stack>
                    </Box>
                  )}
                </>
              )}
            </Stack>
          )}
        </Box>
        <Stack direction="row" justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default", flexShrink: 0 }}>
          <Button variant="outlined" onClick={() => setTrackingOrder(null)}>Close</Button>
        </Stack>
      </Drawer>

      <Snackbar open={toast.open} autoHideDuration={3000} onClose={() => setToast((t) => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}