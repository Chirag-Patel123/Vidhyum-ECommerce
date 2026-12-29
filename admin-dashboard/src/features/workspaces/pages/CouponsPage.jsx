import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Drawer,
  FormControlLabel,
  MenuItem,
  Snackbar,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { IconEdit, IconPlus, IconRefresh, IconTrash } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import apiClient, { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";

const EMPTY_FORM = {
  code: "",
  description: "",
  discount_type: "percent",
  discount_value: "10",
  min_order_amount: "0",
  max_discount_amount: "",
  usage_limit: "",
  end_date: "",
  is_active: true,
};

const STATUS_COLOR = {
  active: "success",
  scheduled: "info",
  expired: "warning",
  exhausted: "warning",
  inactive: "default",
};

export default function CouponsPage() {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiClient.get("/orders/coupons/");
      setCoupons(Array.isArray(res.data) ? res.data : res.data?.results || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load coupons."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDrawerOpen(true);
  };

  const openEdit = (c) => {
    setEditingId(c.id);
    setForm({
      code: c.code || "",
      description: c.description || "",
      discount_type: c.discount_type || "percent",
      discount_value: String(c.discount_value ?? ""),
      min_order_amount: String(c.min_order_amount ?? "0"),
      max_discount_amount: c.max_discount_amount != null ? String(c.max_discount_amount) : "",
      usage_limit: c.usage_limit != null ? String(c.usage_limit) : "",
      end_date: c.end_date ? c.end_date.slice(0, 16) : "",
      is_active: Boolean(c.is_active),
    });
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.code.trim()) {
      setToast({ open: true, message: "Coupon code is required.", severity: "warning" });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        description: form.description.trim(),
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
        min_order_amount: Number(form.min_order_amount || 0),
        max_discount_amount: form.max_discount_amount ? Number(form.max_discount_amount) : null,
        usage_limit: form.usage_limit ? Number(form.usage_limit) : null,
        end_date: form.end_date ? new Date(form.end_date).toISOString() : null,
        is_active: Boolean(form.is_active),
      };
      if (editingId) {
        await apiClient.patch(`/orders/coupons/${editingId}/`, payload);
        setToast({ open: true, message: "Coupon updated.", severity: "success" });
      } else {
        await apiClient.post("/orders/coupons/", payload);
        setToast({ open: true, message: "Coupon created.", severity: "success" });
      }
      setDrawerOpen(false);
      await load();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Failed to save coupon."), severity: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`Delete coupon ${c.code}?`)) return;
    try {
      await apiClient.delete(`/orders/coupons/${c.id}/`);
      setToast({ open: true, message: `Coupon ${c.code} deleted.`, severity: "success" });
      await load();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Delete failed."), severity: "error" });
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={2} mb={3}>
        <Box>
          <Typography variant="h4" fontWeight={700}>Coupons & Promo Codes</Typography>
          <Typography variant="body2" color="text.secondary">
            Manage discount codes available on the buyer storefront cart and checkout.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" size="small" startIcon={<IconRefresh size={16} />} onClick={load} disabled={loading}>
            Refresh
          </Button>
          <Button variant="contained" size="small" startIcon={<IconPlus size={16} />} onClick={openNew}>
            Add Coupon
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <DashboardCard title={`Active & Scheduled Coupons (${coupons.length})`}>
        {loading ? (
          <Box display="flex" justifyContent="center" py={5}><CircularProgress /></Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Code</TableCell>
                  <TableCell>Discount</TableCell>
                  <TableCell>Min Order</TableCell>
                  <TableCell>Usage</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {coupons.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center">
                      <Typography variant="body2" color="text.secondary" py={3}>No coupons yet.</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  coupons.map((c) => (
                    <TableRow key={c.id} hover>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={700} sx={{ fontFamily: "monospace" }}>{c.code}</Typography>
                        {c.description && <Typography variant="caption" color="text.secondary">{c.description}</Typography>}
                      </TableCell>
                      <TableCell>
                        {c.discount_type === "percent"
                          ? `${Number(c.discount_value)}% off${c.max_discount_amount ? ` (max ₹${Number(c.max_discount_amount).toLocaleString("en-IN")})` : ""}`
                          : `₹${Number(c.discount_value).toLocaleString("en-IN")} off`}
                      </TableCell>
                      <TableCell>₹{Number(c.min_order_amount || 0).toLocaleString("en-IN")}</TableCell>
                      <TableCell>{c.used_count} / {c.usage_limit ?? "∞"}</TableCell>
                      <TableCell>
                        <Chip size="small" label={c.effective_status} color={STATUS_COLOR[c.effective_status] || "default"} sx={{ textTransform: "capitalize" }} />
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <Button size="small" variant="outlined" startIcon={<IconEdit size={14} />} onClick={() => openEdit(c)}>
                            Edit
                          </Button>
                          <Button size="small" variant="outlined" color="error" startIcon={<IconTrash size={14} />} onClick={() => handleDelete(c)}>
                            Delete
                          </Button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DashboardCard>

      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 440 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem" }}>
          {editingId ? "Edit Coupon" : "Create Coupon"}
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
          <Stack spacing={2}>
            <TextField label="Coupon Code *" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} fullWidth />
            <TextField label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} multiline rows={2} fullWidth />
            <Stack direction="row" spacing={2}>
              <TextField select label="Type" value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value })} fullWidth>
                <MenuItem value="percent">Percentage (%)</MenuItem>
                <MenuItem value="fixed">Fixed (₹)</MenuItem>
              </TextField>
              <TextField label="Value *" type="number" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: e.target.value })} fullWidth />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField label="Min Order (₹)" type="number" value={form.min_order_amount} onChange={(e) => setForm({ ...form, min_order_amount: e.target.value })} fullWidth />
              <TextField label="Max Discount (₹)" type="number" value={form.max_discount_amount} onChange={(e) => setForm({ ...form, max_discount_amount: e.target.value })} fullWidth />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField label="Usage Limit" type="number" value={form.usage_limit} onChange={(e) => setForm({ ...form, usage_limit: e.target.value })} fullWidth />
              <TextField label="Expiry Date" type="datetime-local" InputLabelProps={{ shrink: true }} value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} fullWidth />
            </Stack>
            <FormControlLabel
              control={<Switch checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />}
              label="Active"
            />
          </Stack>
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider" }}>
          <Button variant="outlined" onClick={() => setDrawerOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save Coupon"}</Button>
        </Stack>
      </Drawer>

      <Snackbar open={toast.open} autoHideDuration={3000} onClose={() => setToast((t) => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}
