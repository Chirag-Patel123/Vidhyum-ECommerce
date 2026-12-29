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
  Drawer,
  MenuItem,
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
  Typography,
} from "@mui/material";
import { IconCheck, IconEdit, IconRefresh, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import apiClient, { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import { sortRows } from "@/shared/utils/sortRows";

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
  }, [statusFilter]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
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
            Review buyer quote requests, update status, and sync locally Desk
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
          <>
          <TableContainer sx={{ maxHeight: 620 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell><TableSortLabel active={orderBy === "id"} direction={orderBy === "id" ? order : "asc"} onClick={() => handleSort("id")}>RFQ #</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "company"} direction={orderBy === "company" ? order : "asc"} onClick={() => handleSort("company")}>Buyer / Company</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "part_number"} direction={orderBy === "part_number" ? order : "asc"} onClick={() => handleSort("part_number")}>Part Number</TableSortLabel></TableCell>
                  <TableCell align="right"><TableSortLabel active={orderBy === "quantity"} direction={orderBy === "quantity" ? order : "asc"} onClick={() => handleSort("quantity")}>Qty</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "required_by"} direction={orderBy === "required_by" ? order : "asc"} onClick={() => handleSort("required_by")}>Required By</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "status"} direction={orderBy === "status" ? order : "asc"} onClick={() => handleSort("status")}>Status</TableSortLabel></TableCell>
                  <TableCell align="right">Actions</TableCell>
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
                  sortRows(quotes, orderBy, order, { id: (r) => Number(r.id || 0), quantity: (r) => Number(r.quantity || 0) }).slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((q) => (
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
                        {q.attachment_url && (
                          <Typography
                            component="a"
                            href={q.attachment_url}
                            target="_blank"
                            rel="noreferrer"
                            variant="caption"
                            sx={{ color: "primary.main", fontWeight: 600, display: "inline-block", mt: 0.25 }}
                          >
                            View Attachment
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
            count={quotes.length}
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
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 440 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem" }}>
          Update RFQ #{editing?.id}
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
          <Stack spacing={2}>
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
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default" }}>
          <Button variant="outlined" onClick={() => setEditing(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </Stack>
      </Drawer>

      <Drawer
        anchor="right"
        open={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 440 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem" }}>
          {decisionModal?.decision === "approve"
            ? `Approve RFQ #${decisionModal?.quote?.id}`
            : `Reject RFQ #${decisionModal?.quote?.id}`}
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              {decisionModal?.decision === "approve"
                ? "Approving this quote will mark it as Quote Sent."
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
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default" }}>
          <Button variant="outlined" onClick={() => setDecisionModal(null)}>Cancel</Button>
          <Button
            variant="contained"
            color={decisionModal?.decision === "approve" ? "success" : "error"}
            onClick={handleDecision}
            disabled={deciding}
          >
            {deciding ? "Saving..." : decisionModal?.decision === "approve" ? "Approve & Add to Calendar" : "Reject Quote"}
          </Button>
        </Stack>
      </Drawer>

      <Snackbar open={toast.open} autoHideDuration={3000} onClose={() => setToast((t) => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}
