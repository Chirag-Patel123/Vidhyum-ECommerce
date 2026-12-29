import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  Drawer,
  FormControlLabel,
  MenuItem,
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
import { IconCheck, IconCurrencyRupee, IconEye, IconRefresh, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import apiClient, { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";

const STATUS_OPTIONS = [
  { value: "", label: "All" },
  { value: "requested", label: "Requested" },
  { value: "approved", label: "Approved" },
  { value: "pickup_scheduled", label: "Pickup Scheduled" },
  { value: "received", label: "Received" },
  { value: "inspected", label: "Inspected" },
  { value: "refunded", label: "Refunded" },
  { value: "replacement_shipped", label: "Replacement Shipped" },
  { value: "completed", label: "Completed" },
  { value: "rejected", label: "Rejected" },
];

const STATUS_COLOR = {
  requested: "warning",
  approved: "info",
  pickup_scheduled: "info",
  received: "primary",
  inspected: "primary",
  refunded: "success",
  replacement_shipped: "success",
  completed: "success",
  rejected: "error",
  cancelled: "default",
};

const fmt = (v) => String(v || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function ReturnsPage() {
  const [rows, setRows] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [active, setActive] = useState(null);
  const [note, setNote] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [restock, setRestock] = useState(true);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundMethod, setRefundMethod] = useState("original_payment");
  const [refundRef, setRefundRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiClient.get("/orders/returns/", {
        params: statusFilter ? { status: statusFilter } : undefined,
      });
      setRows(Array.isArray(res.data) ? res.data : res.data?.results || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load return requests."));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = (r) => {
    setActive(r);
    setNote(r.resolution_note || "");
    setNextStatus(r.status);
    setRestock(!r.restocked);
    setRefundAmount(String(r.refund_amount || r.order_total || ""));
    setRefundMethod(r.refund_method || (r.order_payment_method === "cod" ? "upi" : "original_payment"));
    setRefundRef(r.refund_reference || "");
  };

  const handleReview = async (decision) => {
    if (!active) return;
    if (decision === "reject" && !note.trim()) {
      setToast({ open: true, message: "Enter a rejection reason in the note field.", severity: "warning" });
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.patch(`/orders/returns/${active.id}/review/`, { decision, note: note.trim() });
      setActive(res.data);
      setToast({ open: true, message: `Request ${decision}d.`, severity: decision === "approve" ? "success" : "info" });
      await load();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Action failed."), severity: "error" });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusUpdate = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await apiClient.patch(`/orders/returns/${active.id}/status/`, {
        status: nextStatus,
        note: note.trim(),
        restock: Boolean(restock && !active.restocked),
      });
      setActive(res.data);
      setToast({ open: true, message: "Status updated.", severity: "success" });
      await load();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Update failed."), severity: "error" });
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await apiClient.post(`/orders/returns/${active.id}/refund/`, {
        refundAmount: Number(refundAmount),
        refundMethod,
        refundReference: refundRef.trim(),
        note: note.trim(),
        restock: Boolean(restock && !active.restocked),
      });
      setActive(res.data);
      setToast({ open: true, message: `Refund processed! Credit Note: ${res.data.credit_note_number}`, severity: "success" });
      await load();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Refund failed."), severity: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={2} mb={3}>
        <Box>
          <Typography variant="h4" fontWeight={700}>Returns, Replacements & Refunds</Typography>
          <Typography variant="body2" color="text.secondary">
            Review buyer RMA requests, restock returned goods, and issue refunds with GST credit notes.
          </Typography>
        </Box>
        <Button variant="outlined" size="small" startIcon={<IconRefresh size={16} />} onClick={load} disabled={loading}>
          Refresh
        </Button>
      </Stack>

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={2}>
        {STATUS_OPTIONS.map((opt) => (
          <Chip
            key={opt.value || "all"}
            label={opt.label}
            size="small"
            color={statusFilter === opt.value ? "primary" : "default"}
            variant={statusFilter === opt.value ? "filled" : "outlined"}
            onClick={() => setStatusFilter(opt.value)}
          />
        ))}
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <DashboardCard title={`Return Requests (${rows.length})`}>
        {loading ? (
          <Box display="flex" justifyContent="center" py={5}><CircularProgress /></Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>RMA #</TableCell>
                  <TableCell>Order / Buyer</TableCell>
                  <TableCell>Type / Reason</TableCell>
                  <TableCell align="right">Refund Est.</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Restocked</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center">
                      <Typography variant="body2" color="text.secondary" py={3}>No return requests found.</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((r) => (
                    <TableRow key={r.id} hover>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={700} sx={{ fontFamily: "monospace" }}>{r.rma_number}</Typography>
                        {r.credit_note_number && (
                          <Typography variant="caption" color="success.main" sx={{ fontFamily: "monospace", display: "block" }}>
                            {r.credit_note_number}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600} sx={{ fontFamily: "monospace" }}>{r.order_number}</Typography>
                        <Typography variant="caption" color="text.secondary">{r.customer_name} · {r.customer_email}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{fmt(r.request_type)}</Typography>
                        <Typography variant="caption" color="text.secondary">{fmt(r.reason)}</Typography>
                      </TableCell>
                      <TableCell align="right">₹{Number(r.refund_amount || 0).toLocaleString("en-IN")}</TableCell>
                      <TableCell><Chip size="small" label={fmt(r.status)} color={STATUS_COLOR[r.status] || "default"} /></TableCell>
                      <TableCell>
                        <Chip size="small" variant="outlined" color={r.restocked ? "success" : "default"} label={r.restocked ? "Yes" : "No"} />
                      </TableCell>
                      <TableCell align="right">
                        <Button size="small" variant="outlined" startIcon={<IconEye size={14} />} onClick={() => openDetail(r)}>
                          Manage
                        </Button>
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
        open={Boolean(active)}
        onClose={() => setActive(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 480 }, display: "flex", flexDirection: "column" } }}
      >
        {active && (
          <>
            <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider" }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="h6" fontWeight={700} sx={{ fontFamily: "monospace" }}>{active.rma_number}</Typography>
                <Chip size="small" label={fmt(active.status)} color={STATUS_COLOR[active.status] || "default"} />
              </Stack>
              <Typography variant="caption" color="text.secondary">
                Order {active.order_number} · {active.customer_name} ({active.order_payment_method?.toUpperCase()} / {fmt(active.order_payment_status)})
              </Typography>
            </Box>

            <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
              <Stack spacing={2.5}>
                <Box>
                  <Typography variant="subtitle2" fontWeight={700} mb={0.5}>Items ({active.items?.length || 0})</Typography>
                  {(active.items || []).map((it) => (
                    <Box key={it.id} sx={{ p: 1.25, mb: 0.75, borderRadius: 1, bgcolor: "action.hover" }}>
                      <Typography variant="body2" fontWeight={600}>{it.name} × {it.quantity}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        SKU: {it.sku} · Condition: {fmt(it.condition)} · Est. ₹{Number(it.refund_line_total || 0).toLocaleString("en-IN")}
                      </Typography>
                    </Box>
                  ))}
                </Box>

                {active.description && (
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700}>Buyer Description</Typography>
                    <Typography variant="body2" color="text.secondary">{active.description}</Typography>
                  </Box>
                )}

                {active.evidence_urls?.length > 0 && (
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700} mb={0.5}>Evidence</Typography>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      {active.evidence_urls.map((u, i) => (
                        <Button key={u} size="small" variant="outlined" component="a" href={u} target="_blank" rel="noreferrer">
                          Evidence {i + 1}
                        </Button>
                      ))}
                    </Stack>
                  </Box>
                )}

                {(active.payout_details?.upiId || active.payout_details?.bankAccount) && (
                  <Box sx={{ p: 1.5, borderRadius: 1, bgcolor: "action.hover" }}>
                    <Typography variant="subtitle2" fontWeight={700}>COD Refund Payout Details</Typography>
                    {active.payout_details.upiId && <Typography variant="caption" display="block">UPI: {active.payout_details.upiId}</Typography>}
                    {active.payout_details.bankAccount && <Typography variant="caption" display="block">Bank: {active.payout_details.bankAccount}</Typography>}
                  </Box>
                )}

                <TextField label="Admin Note / Resolution Reason" value={note} onChange={(e) => setNote(e.target.value)} multiline rows={2} fullWidth />

                {active.status === "requested" && (
                  <Stack direction="row" spacing={1.5}>
                    <Button fullWidth variant="contained" color="success" startIcon={<IconCheck size={16} />} disabled={busy} onClick={() => handleReview("approve")}>
                      Approve
                    </Button>
                    <Button fullWidth variant="outlined" color="error" startIcon={<IconX size={16} />} disabled={busy} onClick={() => handleReview("reject")}>
                      Reject
                    </Button>
                  </Stack>
                )}

                <Divider />

                <Box>
                  <Typography variant="subtitle2" fontWeight={700} mb={1}>Workflow Status & Restock</Typography>
                  <Stack spacing={1.5}>
                    <TextField select label="Status" size="small" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} fullWidth>
                      {STATUS_OPTIONS.filter((o) => o.value).map((o) => (
                        <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
                      ))}
                    </TextField>
                    {!active.restocked && (
                      <FormControlLabel
                        control={<Checkbox checked={restock} onChange={(e) => setRestock(e.target.checked)} />}
                        label="Restock returned items (unopened -> sellable, damaged -> quarantine)"
                      />
                    )}
                    <Button variant="outlined" onClick={handleStatusUpdate} disabled={busy}>Update Status</Button>
                  </Stack>
                </Box>

                {active.request_type !== "replacement" && (
                  <>
                    <Divider />
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700} mb={1}>Process Refund & Credit Note</Typography>
                      <Stack spacing={1.5}>
                        <TextField label="Refund Amount (₹)" type="number" size="small" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} fullWidth />
                        <TextField select label="Refund Method" size="small" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} fullWidth>
                          <MenuItem value="original_payment">Original Payment Method (Razorpay)</MenuItem>
                          <MenuItem value="bank_transfer">Bank Transfer (NEFT/IMPS)</MenuItem>
                          <MenuItem value="upi">UPI Transfer</MenuItem>
                          <MenuItem value="store_credit">Store Credit</MenuItem>
                        </TextField>
                        <TextField label="Refund ID / UTR Reference" size="small" value={refundRef} onChange={(e) => setRefundRef(e.target.value)} fullWidth />
                        <Button variant="contained" color="success" startIcon={<IconCurrencyRupee size={16} />} disabled={busy} onClick={handleRefund}>
                          Mark Refunded & Generate Credit Note
                        </Button>
                      </Stack>
                    </Box>
                  </>
                )}
              </Stack>
            </Box>
            <Box sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", textAlign: "right" }}>
              <Button variant="outlined" onClick={() => setActive(null)}>Close</Button>
            </Box>
          </>
        )}
      </Drawer>

      <Snackbar open={toast.open} autoHideDuration={3500} onClose={() => setToast((t) => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}
