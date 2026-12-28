import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid2 as Grid,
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
  Typography,
} from "@mui/material";
import {
  IconCheck,
  IconClock,
  IconCurrencyRupee,
  IconDownload,
  IconReceipt,
  IconRefresh,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { ordersApi } from "@/features/orders/api/orders.api";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import KpiCard from "@/shared/components/KpiCard";
import { exportToCsv } from "@/shared/utils/exportCsv";
import { sortRows } from "@/shared/utils/sortRows";

const formatLabel = (val) => String(val || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function FinancePage() {
  const { hasPermission } = useAuth();
  const canVerify = hasPermission("finance.verify");

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actingId, setActingId] = useState(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [orderBy, setOrderBy] = useState("");
  const [order, setOrder] = useState("asc");

  const handleSort = (col) => {
    setOrder((prev) => (orderBy === col && prev === "asc" ? "desc" : "asc"));
    setOrderBy(col);
    setPage(0);
  };
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await ordersApi.getFinanceSummary();
      setData(res);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load finance & verification data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleVerify = async (payment, decision) => {
    setActingId(payment.id);
    try {
      await ordersApi.verifyPayment(payment.id, decision);
      setToast({
        open: true,
        message: `Payment for ${payment.order_number} ${decision === "approve" ? "approved" : "rejected"}.`,
        severity: decision === "approve" ? "success" : "info",
      });
      await loadData();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Verification failed."), severity: "error" });
    } finally {
      setActingId(null);
    }
  };

  const summary = data?.summary || {};
  const payments = data?.payments || [];

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2} mb={3}>
        <Typography variant="h4" fontWeight={700}>
          Finance &amp; Verification
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconDownload size={16} />}
            disabled={payments.length === 0}
            onClick={() =>
              exportToCsv("vidhyum_finance_payments.csv", payments, [
                { label: "Order #", key: "order_number" },
                { label: "Customer", key: "customer_name" },
                { label: "Method", key: "method" },
                { label: "Amount (INR)", key: "amount" },
                { label: "UTR / Ref", key: "utr" },
                { label: "Status", key: "status" },
                { label: "Verified By", key: "verified_by_email" },
                { label: "Created", key: "created_at" },
              ])
            }
          >
            Export CSV
          </Button>
          <Button variant="outlined" size="small" startIcon={<IconRefresh size={16} />} onClick={loadData} disabled={loading}>
            Refresh
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={2.5} mb={3}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KpiCard
            label="Verified Paid Revenue"
            value={`₹${Number(summary.total_paid_revenue || 0).toLocaleString("en-IN")}`}
            color="success.main"
            icon={<IconCurrencyRupee size={22} color="#13DEB9" />}
            iconBg="#E6FFFA"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KpiCard
            label="Captured Transactions"
            value={summary.captured_count ?? 0}
            icon={<IconReceipt size={22} color="#5D87FF" />}
            iconBg="#ECF2FF"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KpiCard
            label="Pending UPI / Bank UTRs"
            value={summary.pending_verification_count ?? 0}
            color="warning.main"
            icon={<IconClock size={22} color="#FFAE1F" />}
            iconBg="#FEF5E5"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KpiCard
            label="Pending Purchase Orders"
            value={summary.pending_po_count ?? 0}
            color="info.main"
            icon={<IconClock size={22} color="#49BEFF" />}
            iconBg="#E8F7FF"
          />
        </Grid>
      </Grid>

      <DashboardCard title="Payments & Verification Queue">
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
                  <TableCell><TableSortLabel active={orderBy === "method"} direction={orderBy === "method" ? order : "asc"} onClick={() => handleSort("method")}>Method</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "utr"} direction={orderBy === "utr" ? order : "asc"} onClick={() => handleSort("utr")}>UTR / Ref</TableSortLabel></TableCell>
                  <TableCell align="right"><TableSortLabel active={orderBy === "amount"} direction={orderBy === "amount" ? order : "asc"} onClick={() => handleSort("amount")}>Amount (₹)</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={orderBy === "status"} direction={orderBy === "status" ? order : "asc"} onClick={() => handleSort("status")}>Status</TableSortLabel></TableCell>
                  {canVerify && <TableCell align="right">Verify</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {payments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canVerify ? 7 : 6} align="center">
                      <Typography variant="body2" color="text.secondary" py={3}>No payment records found.</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  sortRows(payments, orderBy, order, { amount: (r) => Number(r.amount || 0), utr: (r) => r.utr || r.gateway_payment_id || "" }).slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((pay) => (
                    <TableRow key={pay.id} hover>
                      <TableCell><Typography variant="subtitle2" fontWeight={700}>{pay.order_number}</Typography></TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{pay.customer_name}</Typography>
                        <Typography variant="caption" color="text.secondary">{pay.customer_email}</Typography>
                      </TableCell>
                      <TableCell>{formatLabel(pay.method)}</TableCell>
                      <TableCell>
                        <Typography variant="caption" fontWeight={600}>
                          {pay.utr || pay.gateway_payment_id || "—"}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={700}>₹{Number(pay.amount).toLocaleString("en-IN")}</Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={formatLabel(pay.status)}
                          color={pay.status === "captured" ? "success" : pay.status === "rejected" || pay.status === "failed" ? "error" : "warning"}
                        />
                      </TableCell>
                      {canVerify && (
                        <TableCell align="right">
                          {pay.status === "pending" ? (
                            <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                              <Button
                                size="small"
                                variant="contained"
                                color="success"
                                startIcon={<IconCheck size={14} />}
                                disabled={actingId === pay.id}
                                onClick={() => handleVerify(pay, "approve")}
                              >
                                Approve
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                startIcon={<IconX size={14} />}
                                disabled={actingId === pay.id}
                                onClick={() => handleVerify(pay, "reject")}
                              >
                                Reject
                              </Button>
                            </Stack>
                          ) : (
                            <Typography variant="caption" color="text.secondary">
                              {pay.verified_by_email || "Verified"}
                            </Typography>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={payments.length}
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

      <Snackbar open={toast.open} autoHideDuration={3000} onClose={() => setToast((t) => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}
