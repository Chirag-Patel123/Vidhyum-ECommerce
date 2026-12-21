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
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { IconDownload, IconFileInvoice, IconRefresh, IconSearch } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import { exportToCsv } from "@/shared/utils/exportCsv";
import { ordersApi } from "../api/orders.api";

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

export default function OrdersFulfillmentPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("orders.manage");

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [updatingId, setUpdatingId] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await ordersApi.listOrders();
      setOrders(data || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load orders."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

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
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>Order #</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Customer</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Total (₹)</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Payment</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Fulfillment Status</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Details</TableCell>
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
                  filtered.map((o) => (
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
                        <Tooltip title="View order & invoice">
                          <Button size="small" startIcon={<IconFileInvoice size={15} />} onClick={() => setSelectedOrder(o)}>
                            {o.invoice?.invoice_number ? "Invoice" : "View"}
                          </Button>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DashboardCard>

      <Dialog open={Boolean(selectedOrder)} onClose={() => setSelectedOrder(null)} fullWidth maxWidth="md">
        <DialogTitle>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="h6" fontWeight={700}>Order {selectedOrder?.order_number}</Typography>
              <Typography variant="caption" color="text.secondary">{selectedOrder?.customer_name} ({selectedOrder?.customer_email})</Typography>
            </Box>
            {selectedOrder?.invoice && (
              <Chip color="primary" size="small" label={`Invoice: ${selectedOrder.invoice.invoice_number}`} />
            )}
          </Stack>
        </DialogTitle>
        <DialogContent dividers>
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
                    <Typography variant="subtitle2" fontWeight={700} mb={1}>Status Timeline</Typography>
                    <Stack spacing={0.5}>
                      {selectedOrder.status_history.map((h) => (
                        <Typography key={h.id} variant="caption" color="text.secondary">
                          {new Date(h.created_at).toLocaleString()} — <strong>{formatLabel(h.to_status)}</strong> ({h.changed_by_email}) {h.note ? `· ${h.note}` : ""}
                        </Typography>
                      ))}
                    </Stack>
                  </Box>
                </>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedOrder(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={toast.open} autoHideDuration={3000} onClose={() => setToast((t) => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}
