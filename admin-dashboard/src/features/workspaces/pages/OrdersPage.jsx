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
  Grid2 as Grid,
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
  Typography,
} from "@mui/material";
import { IconDownload, IconPlus, IconReceipt, IconRefresh, IconSearch, IconShoppingCart } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { workspacesApi } from "@/features/workspaces/api/workspaces.api";
import DashboardCard from "@/shared/components/DashboardCard";
import { useAuth } from "@/features/auth/context/AuthContext";
import { exportToCsv } from "@/shared/utils/exportCsv";

const EMPTY_REQUEST = { item_summary: "", quantity: 1, priority: "Medium", notes: "" };
const STATUS_OPTIONS = ["Open", "Replied", "On Hold", "Resolved", "Closed"];

export default function OrdersPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission("orders.create");

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [updatingId, setUpdatingId] = useState(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_REQUEST);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadData = useCallback(async (showToast = false) => {
    setLoading(true);
    setError("");
    try {
      const res = await workspacesApi.getOrders();
      setData(res);
      if (showToast) {
        setToast({ open: true, message: "Synced orders from Frappe.", severity: "success" });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load orders workspace."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const salesOrders = data?.sales_orders || [];
  const purchaseOrders = data?.purchase_orders || [];
  const orderRequests = data?.order_requests || [];
  const notices = data?.notices || [];

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderRequests.filter((req) => {
      const matchesStatus = statusFilter === "all" || (req.status || "Open") === statusFilter;
      const matchesSearch =
        !q ||
        (req.name || "").toLowerCase().includes(q) ||
        (req.subject || "").toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [orderRequests, statusFilter, search]);

  const handleStatusChange = async (issueName, newStatus) => {
    setUpdatingId(issueName);
    try {
      await workspacesApi.updateOrderRequestStatus(issueName, newStatus);
      setData((prev) =>
        prev
          ? {
              ...prev,
              order_requests: prev.order_requests.map((r) =>
                r.name === issueName ? { ...r, status: newStatus } : r
              ),
            }
          : prev
      );
      setToast({ open: true, message: `${issueName} marked as ${newStatus} in Frappe.`, severity: "success" });
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Could not update status."), severity: "error" });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCreateRequest = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      await workspacesApi.createOrderRequest({
        ...form,
        quantity: Number(form.quantity || 1),
      });
      setDialogOpen(false);
      setForm(EMPTY_REQUEST);
      setToast({ open: true, message: "Order request submitted to Frappe.", severity: "success" });
      await loadData(false);
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Failed to submit order request."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ sm: "center" }}
        spacing={2}
        mb={3}
      >
        <Box>
          <Typography variant="h4" fontWeight={700}>
            Orders &amp; Requests
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Track sales orders, purchase orders, and live buyer order requests in Frappe
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconDownload size={16} />}
            disabled={filteredRequests.length === 0}
            onClick={() => {
              exportToCsv("order_requests.csv", filteredRequests, [
                { label: "ID", key: "name" },
                { label: "Request", value: (r) => (r.subject || "").replace("[Order Request] ", "") },
                { label: "Priority", key: "priority" },
                { label: "Status", key: "status" },
                { label: "Raised By", key: "raised_by" },
                { label: "Created", key: "creation" },
              ]);
              setToast({ open: true, message: "Order Requests CSV downloaded.", severity: "success" });
            }}
          >
            Export CSV
          </Button>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconRefresh size={16} />}
            onClick={() => loadData(true)}
            disabled={loading}
          >
            Sync Frappe
          </Button>
          {canCreate && (
            <Button
              variant="contained"
              size="small"
              startIcon={<IconPlus size={16} />}
              onClick={() => {
                setSaveError("");
                setForm(EMPTY_REQUEST);
                setDialogOpen(true);
              }}
            >
              Place Order Request
            </Button>
          )}
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {notices.length > 0 && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {notices[0]}
        </Alert>
      )}

      <Grid container spacing={3} mb={3}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Order Requests">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {orderRequests.length}
              </Typography>
              <IconShoppingCart size={32} color="#5D87FF" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Sales Orders">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {salesOrders.length}
              </Typography>
              <IconReceipt size={32} color="#13DEB9" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Purchase Orders">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {purchaseOrders.length}
              </Typography>
              <IconReceipt size={32} color="#FFAE1F" />
            </Stack>
          </DashboardCard>
        </Grid>
      </Grid>

      {loading ? (
        <Box display="flex" justifyContent="center" py={6}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={3}>
          <Grid size={{ xs: 12 }}>
            <DashboardCard
              title="Buyer Order Requests"
              subtitle="Change status directly to sync with Frappe"
              action={
                <TextField
                  size="small"
                  placeholder="Search requests..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  InputProps={{
                    startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} />,
                  }}
                />
              }
            >
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={2}>
                <Chip
                  size="small"
                  label={`All (${orderRequests.length})`}
                  color={statusFilter === "all" ? "primary" : "default"}
                  variant={statusFilter === "all" ? "filled" : "outlined"}
                  onClick={() => setStatusFilter("all")}
                />
                {STATUS_OPTIONS.map((st) => {
                  const cnt = orderRequests.filter((r) => (r.status || "Open") === st).length;
                  return (
                    <Chip
                      key={st}
                      size="small"
                      label={`${st} (${cnt})`}
                      color={statusFilter === st ? "primary" : "default"}
                      variant={statusFilter === st ? "filled" : "outlined"}
                      onClick={() => setStatusFilter(st)}
                    />
                  );
                })}
              </Stack>

              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>ID</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Request</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Priority</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Status (Frappe Sync)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredRequests.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} align="center">
                          <Typography variant="body2" color="text.secondary" py={2}>
                            No matching order requests found.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredRequests.map((req) => (
                        <TableRow key={req.name} hover>
                          <TableCell>
                            <Typography variant="subtitle2" fontWeight={600}>
                              {req.name}
                            </Typography>
                          </TableCell>
                          <TableCell>{(req.subject || "").replace("[Order Request] ", "")}</TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={req.priority || "Medium"}
                              color={
                                req.priority === "High"
                                  ? "error"
                                  : req.priority === "Low"
                                  ? "info"
                                  : "warning"
                              }
                              variant="outlined"
                            />
                          </TableCell>
                          <TableCell>
                            <Select
                              size="small"
                              value={req.status || "Open"}
                              disabled={updatingId === req.name}
                              onChange={(e) => handleStatusChange(req.name, e.target.value)}
                              sx={{ minWidth: 130, fontSize: "0.8125rem" }}
                            >
                              {STATUS_OPTIONS.map((st) => (
                                <MenuItem key={st} value={st}>
                                  {st}
                                </MenuItem>
                              ))}
                            </Select>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </DashboardCard>
          </Grid>

          <Grid size={{ xs: 12, lg: 6 }}>
            <DashboardCard title="Sales Orders">
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Order</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {salesOrders.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} align="center">
                          <Typography variant="body2" color="text.secondary" py={2}>
                            No sales orders in Frappe yet.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      salesOrders.map((so) => (
                        <TableRow key={so.name} hover>
                          <TableCell>{so.name}</TableCell>
                          <TableCell>{so.transaction_date || "—"}</TableCell>
                          <TableCell>
                            <Chip size="small" label={so.status || "Draft"} variant="outlined" />
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </DashboardCard>
          </Grid>

          <Grid size={{ xs: 12, lg: 6 }}>
            <DashboardCard title="Purchase Orders">
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Order</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Supplier</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {purchaseOrders.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} align="center">
                          <Typography variant="body2" color="text.secondary" py={2}>
                            No purchase orders available.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      purchaseOrders.map((po) => (
                        <TableRow key={po.name} hover>
                          <TableCell>{po.name}</TableCell>
                          <TableCell>{po.supplier || "—"}</TableCell>
                          <TableCell>
                            <Chip size="small" label={po.status || "Draft"} variant="outlined" />
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </DashboardCard>
          </Grid>
        </Grid>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="xs">
        <form onSubmit={handleCreateRequest}>
          <DialogTitle>Place Order Request</DialogTitle>
          <DialogContent>
            <Stack spacing={2} mt={1}>
              {saveError && <Alert severity="error">{saveError}</Alert>}
              <TextField
                label="Item / SKU Summary"
                required
                fullWidth
                size="small"
                placeholder="e.g. SKU-001 Wireless Mouse"
                value={form.item_summary}
                onChange={(e) => setForm({ ...form, item_summary: e.target.value })}
              />
              <Stack direction="row" spacing={1.5}>
                <TextField
                  label="Quantity"
                  type="number"
                  required
                  fullWidth
                  size="small"
                  inputProps={{ min: 1 }}
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                />
                <TextField
                  select
                  label="Priority"
                  fullWidth
                  size="small"
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                >
                  <MenuItem value="Low">Low</MenuItem>
                  <MenuItem value="Medium">Medium</MenuItem>
                  <MenuItem value="High">High</MenuItem>
                </TextField>
              </Stack>
              <TextField
                label="Notes (optional)"
                multiline
                rows={3}
                fullWidth
                size="small"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? "Submitting..." : "Submit Request"}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Snackbar
        open={toast.open}
        autoHideDuration={3000}
        onClose={() => setToast((t) => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
