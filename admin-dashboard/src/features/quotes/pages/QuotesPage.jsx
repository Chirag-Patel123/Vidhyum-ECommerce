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
import { IconCheck, IconCloudUpload, IconEdit, IconRefresh, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import apiClient, { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";

const STATUS_OPTIONS = [
  { value: "", label: "All" },
  { value: "new", label: "New" },
  { value: "in_progress", label: "In Progress" },
  { value: "quoted", label: "Quote Sent" },
  { value: "closed", label: "Closed" },
];

const STATUS_COLOR = {
  new: "warning",
  in_progress: "info",
  quoted: "success",
  closed: "default",
};

const formatLabel = (val) => String(val || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function QuotesPage() {
  const [quotes, setQuotes] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [syncingId, setSyncingId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editStatus, setEditStatus] = useState("new");
  const [editNotes, setEditNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [decisionModal, setDecisionModal] = useState(null); // { quote, decision: "approve" | "reject" }
  const [decisionReason, setDecisionReason] = useState("");
  const [deciding, setDeciding] = useState(false);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadQuotes = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiClient.get("/admin/quotes", {
        baseURL: "/api",
        params: statusFilter ? { status: statusFilter } : undefined,
      });
      setQuotes(res.data?.quotes || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load quote requests."));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadQuotes();
  }, [loadQuotes]);

  const openEdit = (q) => {
    setEditing(q);
    setEditStatus(q.status);
    setEditNotes(q.internal_notes || "");
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await apiClient.patch(
        `/admin/quotes/${editing.id}`,
        {
          status: editStatus,
          internal_notes: editNotes,
        },
        { baseURL: "/api" }
      );
      setToast({ open: true, message: `RFQ #${editing.id} updated.`, severity: "success" });
      setEditing(null);
      await loadQuotes();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Failed to update quote."), severity: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncFrappe = async (q) => {
    setSyncingId(q.id);
    try {
      await apiClient.post(`/admin/quotes/${q.id}`, {}, { baseURL: "/api" });
      setToast({ open: true, message: `RFQ #${q.id} synced to Frappe RFQ.`, severity: "success" });
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Frappe sync failed."), severity: "error" });
    } finally {
      setSyncingId(null);
    }
  };

  const openDecision = (quote, decision) => {
    setDecisionModal({ quote, decision });
    setDecisionReason("");
  };

  const handleDecision = async () => {
    if (!decisionModal) return;
    if (decisionModal.decision === "reject" && !decisionReason.trim()) {
      setToast({ open: true, message: "Please provide a reason for rejecting this quote.", severity: "warning" });
      return;
    }
    setDeciding(true);
    try {
      const res = await apiClient.patch(
        `/admin/quotes/${decisionModal.quote.id}`,
        { decision: decisionModal.decision, reason: decisionReason.trim() },
        { baseURL: "/api" }
      );
      setToast({
        open: true,
        message:
          res.data?.message ||
          (decisionModal.decision === "approve"
            ? `RFQ #${decisionModal.quote.id} approved and added to calendar.`
            : `RFQ #${decisionModal.quote.id} rejected.`),
        severity: decisionModal.decision === "approve" ? "success" : "info",
      });
      setDecisionModal(null);
      await loadQuotes();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Action failed."), severity: "error" });
    } finally {
      setDeciding(false);
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={2} mb={3}>
        <Box>
          <Typography variant="h4" fontWeight={700}>
            Quotes / RFQ
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Review buyer quote requests, update status, and sync to Frappe Desk
          </Typography>
        </Box>
        <Button variant="outlined" size="small" startIcon={<IconRefresh size={16} />} onClick={loadQuotes} disabled={loading}>
          Refresh
        </Button>
      </Stack>

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={2}>
        {STATUS_OPTIONS.map((opt) => (
          <Chip
            key={opt.value || "all"}
            label={opt.label}
            color={statusFilter === opt.value ? "primary" : "default"}
            variant={statusFilter === opt.value ? "filled" : "outlined"}
            onClick={() => setStatusFilter(opt.value)}
          />
        ))}
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <DashboardCard title="Quote Requests">
        {loading ? (
          <Box display="flex" justifyContent="center" py={5}><CircularProgress /></Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>RFQ #</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Buyer / Company</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Part Number</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Qty</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Required By</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {quotes.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center">
                      <Typography variant="body2" color="text.secondary" py={3}>No quote requests found.</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  quotes.map((q) => (
                    <TableRow key={q.id} hover>
                      <TableCell><Typography variant="subtitle2" fontWeight={700}>#{q.id}</Typography></TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{q.name} · {q.company}</Typography>
                        <Typography variant="caption" color="text.secondary">{q.email} · {q.phone}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{q.part_number}</Typography>
                        {q.specifications && (
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: 220, display: "block" }}>
                            {q.specifications}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right"><Typography variant="body2" fontWeight={700}>{q.quantity}</Typography></TableCell>
                      <TableCell>{q.required_by || "—"}</TableCell>
                      <TableCell>
                        <Chip size="small" label={formatLabel(q.status)} color={STATUS_COLOR[q.status] || "default"} />
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          {(q.status === "new" || q.status === "in_progress") && (
                            <>
                              <Button size="small" variant="contained" color="success" startIcon={<IconCheck size={14} />} onClick={() => openDecision(q, "approve")}>
                                Approve
                              </Button>
                              <Button size="small" variant="outlined" color="error" startIcon={<IconX size={14} />} onClick={() => openDecision(q, "reject")}>
                                Reject
                              </Button>
                            </>
                          )}
                          <Button size="small" variant="outlined" startIcon={<IconEdit size={14} />} onClick={() => openEdit(q)}>
                            Update
                          </Button>
                          <Button
                            size="small"
                            variant="outlined"
                            color="secondary"
                            startIcon={<IconCloudUpload size={14} />}
                            disabled={syncingId === q.id}
                            onClick={() => handleSyncFrappe(q)}
                          >
                            Frappe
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

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Update RFQ #{editing?.id}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <TextField select label="Status" value={editStatus} onChange={(e) => setEditStatus(e.target.value)} fullWidth>
              {STATUS_OPTIONS.filter((o) => o.value).map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
              ))}
            </TextField>
            <TextField
              label="Internal Notes"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              multiline
              rows={4}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditing(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(decisionModal)} onClose={() => setDecisionModal(null)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {decisionModal?.decision === "approve"
            ? `Approve RFQ #${decisionModal?.quote?.id}`
            : `Reject RFQ #${decisionModal?.quote?.id}`}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <Typography variant="body2" color="text.secondary">
              {decisionModal?.decision === "approve"
                ? "Approving this quote will mark it as Quote Sent and add it to the Frappe Calendar on the required delivery date (or today if none)."
                : "Please enter the reason for rejecting this quote request."}
            </Typography>
            <TextField
              label={decisionModal?.decision === "approve" ? "Approval Note (optional)" : "Rejection Reason *"}
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              multiline
              rows={3}
              required={decisionModal?.decision === "reject"}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDecisionModal(null)}>Cancel</Button>
          <Button
            variant="contained"
            color={decisionModal?.decision === "approve" ? "success" : "error"}
            onClick={handleDecision}
            disabled={deciding}
          >
            {deciding ? "Saving..." : decisionModal?.decision === "approve" ? "Approve & Add to Calendar" : "Reject Quote"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={toast.open} autoHideDuration={3000} onClose={() => setToast((t) => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}
