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
import { IconDownload, IconRefresh, IconSearch } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { inventoryApi } from "@/features/workspaces/api/inventory.api";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import { exportToCsv } from "@/shared/utils/exportCsv";

const TYPE_FILTERS = [
  { key: "", label: "All" },
  { key: "receipt", label: "Inward" },
  { key: "order_deduction", label: "Orders" },
  { key: "transfer_out", label: "Transfer Out" },
  { key: "transfer_in", label: "Transfer In" },
  { key: "adjustment", label: "Adjustment" },
  { key: "damaged_conversion", label: "Damaged" },
];

export default function StockMovementsPage() {
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await inventoryApi.listMovements({ limit: 250 });
      setMovements(res?.movements || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load stock movement history."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (typeFilter && m.movement_type !== typeFilter) return false;
      if (!q) return true;
      return (
        (m.product_sku || "").toLowerCase().includes(q) ||
        (m.product_name || "").toLowerCase().includes(q) ||
        (m.reference || "").toLowerCase().includes(q) ||
        (m.note || "").toLowerCase().includes(q) ||
        (m.warehouse_code || "").toLowerCase().includes(q)
      );
    });
  }, [movements, typeFilter, search]);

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
            Stock Movement History
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Read-only audit register of every inward, outward, transfer, and adjustment transaction
          </Typography>
        </Box>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconDownload size={16} />}
            disabled={filtered.length === 0}
            onClick={() =>
              exportToCsv("stock_movement_history.csv", filtered, [
                { label: "Date", key: "created_at" },
                { label: "Type", key: "movement_label" },
                { label: "SKU", key: "product_sku" },
                { label: "Product", key: "product_name" },
                { label: "Warehouse", key: "warehouse_code" },
                { label: "In", key: "quantity_in" },
                { label: "Out", key: "quantity_out" },
                { label: "Balance", key: "balance_after" },
                { label: "Reference", key: "reference" },
                { label: "User", key: "created_by" },
              ])
            }
          >
            Export CSV
          </Button>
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
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <DashboardCard
        title={`Movements (${filtered.length})`}
        action={
          <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
            {TYPE_FILTERS.map((opt) => (
              <Chip
                key={opt.key || "all"}
                label={opt.label}
                size="small"
                clickable
                color={typeFilter === opt.key ? "primary" : "default"}
                variant={typeFilter === opt.key ? "filled" : "outlined"}
                onClick={() => setTypeFilter(opt.key)}
                sx={{ fontWeight: 600 }}
              />
            ))}
            <TextField
              size="small"
              placeholder="Search SKU, ref, warehouse..."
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
          <TableContainer sx={{ maxHeight: 560, overflowY: "auto" }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "#F8FAFC" } }}>
                  <TableCell>Date &amp; Time</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>SKU</TableCell>
                  <TableCell>Product</TableCell>
                  <TableCell>Warehouse</TableCell>
                  <TableCell align="right">In</TableCell>
                  <TableCell align="right">Out</TableCell>
                  <TableCell align="right">Balance</TableCell>
                  <TableCell>Reference</TableCell>
                  <TableCell>User</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        No stock movements match the current filter.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((m) => (
                    <TableRow
                      key={m.id}
                      hover
                      sx={{ cursor: "pointer" }}
                      onClick={() => setSelected(m)}
                    >
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {new Date(m.created_at).toLocaleString()}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        <Chip size="small" variant="outlined" label={m.movement_label || m.movement_type} />
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>{m.product_sku}</TableCell>
                      <TableCell>{m.product_name}</TableCell>
                      <TableCell>{m.warehouse_code}</TableCell>
                      <TableCell align="right" sx={{ color: "#0F9D84", fontWeight: m.quantity_in ? 700 : 400 }}>
                        {m.quantity_in || "—"}
                      </TableCell>
                      <TableCell align="right" sx={{ color: "#FA896B", fontWeight: m.quantity_out ? 700 : 400 }}>
                        {m.quantity_out || "—"}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>{m.balance_after}</TableCell>
                      <TableCell>{m.reference || "—"}</TableCell>
                      <TableCell>{m.created_by}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DashboardCard>

      <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Movement Details</DialogTitle>
        <DialogContent dividers>
          {selected && (
            <Stack spacing={1.2}>
              <Typography variant="body2"><strong>Type:</strong> {selected.movement_label || selected.movement_type}</Typography>
              <Typography variant="body2"><strong>Product:</strong> {selected.product_sku} — {selected.product_name}</Typography>
              <Typography variant="body2"><strong>Warehouse:</strong> {selected.warehouse_name || selected.warehouse_code}</Typography>
              <Typography variant="body2"><strong>Change:</strong> {selected.quantity_change > 0 ? `+${selected.quantity_change}` : selected.quantity_change} (Balance: {selected.balance_after})</Typography>
              <Typography variant="body2"><strong>Reference:</strong> {selected.reference || "—"}</Typography>
              <Typography variant="body2"><strong>Note:</strong> {selected.note || "—"}</Typography>
              <Typography variant="body2"><strong>Performed By:</strong> {selected.created_by}</Typography>
              <Typography variant="body2"><strong>Date:</strong> {new Date(selected.created_at).toLocaleString()}</Typography>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
