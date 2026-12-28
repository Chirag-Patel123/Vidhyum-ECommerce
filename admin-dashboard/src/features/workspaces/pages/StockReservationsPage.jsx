import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid2 as Grid,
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
import { IconRefresh, IconSearch } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { inventoryApi } from "@/features/workspaces/api/inventory.api";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";

export default function StockReservationsPage() {
  const [reservations, setReservations] = useState([]);
  const [summary, setSummary] = useState({
    active_count: 0,
    active_units: 0,
    released_count: 0,
    consumed_count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("active");
  const [search, setSearch] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await inventoryApi.listReservations();
      setReservations(res?.reservations || []);
      setSummary(
        res?.summary || {
          active_count: 0,
          active_units: 0,
          released_count: 0,
          consumed_count: 0,
        }
      );
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load stock reservations."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reservations.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (!q) return true;
      return (
        (r.order_number || "").toLowerCase().includes(q) ||
        (r.customer_name || "").toLowerCase().includes(q) ||
        (r.product_sku || "").toLowerCase().includes(q) ||
        (r.product_name || "").toLowerCase().includes(q) ||
        (r.warehouse_code || "").toLowerCase().includes(q)
      );
    });
  }, [reservations, filter, search]);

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
            Stock Reservations
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Track stock temporarily allocated to confirmed customer orders, released on cancel, or consumed on dispatch
          </Typography>
        </Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<IconRefresh size={16} />}
          onClick={loadData}
          disabled={loading}
        >
          Refresh
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Grid container spacing={3} mb={3}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Active Reservations">
            <Typography variant="h3" fontWeight={700} color="warning.main">
              {summary.active_count}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {summary.active_units} unit(s) currently reserved
            </Typography>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Dispatched">
            <Typography variant="h3" fontWeight={700} color="success.main">
              {summary.consumed_count}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Consumed via customer order dispatch
            </Typography>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Released">
            <Typography variant="h3" fontWeight={700} color="text.secondary">
              {summary.released_count}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Returned to available stock on cancel/reject
            </Typography>
          </DashboardCard>
        </Grid>
      </Grid>

      <DashboardCard
        title={`Reservations (${filtered.length})`}
        action={
          <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
            {[
              { key: "active", label: `Active (${summary.active_count})` },
              { key: "consumed", label: `Dispatched (${summary.consumed_count})` },
              { key: "released", label: `Released (${summary.released_count})` },
              { key: "all", label: "All" },
            ].map((opt) => (
              <Chip
                key={opt.key}
                label={opt.label}
                size="small"
                clickable
                color={filter === opt.key ? "primary" : "default"}
                variant={filter === opt.key ? "filled" : "outlined"}
                onClick={() => setFilter(opt.key)}
                sx={{ fontWeight: 600 }}
              />
            ))}
            <TextField
              size="small"
              placeholder="Search order, SKU, customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              InputProps={{
                startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} />,
              }}
              sx={{ minWidth: 210 }}
            />
          </Stack>
        }
      >
        {loading ? (
          <Box display="flex" justifyContent="center" py={6}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer sx={{ maxHeight: 520, overflowY: "auto" }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "#F8FAFC" } }}>
                  <TableCell>Order</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>SKU</TableCell>
                  <TableCell>Product</TableCell>
                  <TableCell>Warehouse</TableCell>
                  <TableCell align="right">Reserved Qty</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Note</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        No {filter === "all" ? "" : `${filter} `}stock reservations found.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((r) => (
                    <TableRow key={r.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{r.order_number}</TableCell>
                      <TableCell>{r.customer_name}</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>{r.product_sku}</TableCell>
                      <TableCell>{r.product_name}</TableCell>
                      <TableCell>{r.warehouse_code}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>{r.quantity}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={
                            r.status === "active"
                              ? "Reserved"
                              : r.status === "consumed"
                              ? "Dispatched"
                              : "Released"
                          }
                          color={
                            r.status === "active"
                              ? "warning"
                              : r.status === "consumed"
                              ? "success"
                              : "default"
                          }
                        />
                      </TableCell>
                      <TableCell>{r.note || "—"}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DashboardCard>
    </Box>
  );
}
