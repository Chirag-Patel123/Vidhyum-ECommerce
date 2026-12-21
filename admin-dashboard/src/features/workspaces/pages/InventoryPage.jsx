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
import {
  IconBuildingWarehouse,
  IconDownload,
  IconPackages,
  IconRefresh,
  IconSearch,
  IconTruckDelivery,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getApiErrorMessage } from "@/shared/api/client";
import { workspacesApi } from "@/features/workspaces/api/workspaces.api";
import DashboardCard from "@/shared/components/DashboardCard";
import { exportToCsv } from "@/shared/utils/exportCsv";

export default function InventoryPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedWh, setSelectedWh] = useState(null);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadData = useCallback(async (showToast = false) => {
    setLoading(true);
    setError("");
    try {
      const res = await workspacesApi.getInventory();
      setData(res);
      if (showToast) {
        setToast({ open: true, message: "Synced latest inventory from Frappe.", severity: "success" });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load inventory workspace."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const warehouses = data?.warehouses || [];
  const bins = data?.stock_bins || [];
  const entries = data?.stock_entries || [];
  const notices = data?.notices || [];

  const filteredWarehouses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return warehouses.filter((wh) => !q || (wh.name || "").toLowerCase().includes(q));
  }, [warehouses, search]);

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
            Warehouse &amp; Inventory
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Live warehouses, stock levels, and recent stock movements synced from Frappe/ERPNext
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button component={Link} to="/skus" variant="outlined" size="small">
            View SKUs
          </Button>
          <Button component={Link} to="/materials" variant="outlined" size="small">
            View Materials
          </Button>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconDownload size={16} />}
            disabled={bins.length === 0 && filteredWarehouses.length === 0}
            onClick={() => {
              if (bins.length > 0) {
                exportToCsv("inventory_stock_bins.csv", bins, [
                  { label: "Item Code", key: "item_code" },
                  { label: "Warehouse", key: "warehouse" },
                  { label: "Actual Qty", key: "actual_qty" },
                  { label: "Reserved Qty", key: "reserved_qty" },
                  { label: "Projected Qty", key: "projected_qty" },
                ]);
              } else {
                exportToCsv("inventory_warehouses.csv", filteredWarehouses, [
                  { label: "Warehouse Name", key: "name" },
                ]);
              }
              setToast({ open: true, message: "Inventory CSV downloaded.", severity: "success" });
            }}
          >
            Export CSV
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={<IconRefresh size={16} />}
            onClick={() => loadData(true)}
            disabled={loading}
          >
            Sync Frappe
          </Button>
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
          {notices.length > 1 ? ` (+${notices.length - 1} more Frappe permission notice(s))` : ""}
        </Alert>
      )}

      <Grid container spacing={3} mb={3}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Warehouses">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {warehouses.length}
              </Typography>
              <IconBuildingWarehouse size={32} color="#5D87FF" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Tracked SKUs">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {data?.items_count ?? 0}
              </Typography>
              <IconPackages size={32} color="#13DEB9" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Recent Stock Entries">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {entries.length}
              </Typography>
              <IconTruckDelivery size={32} color="#FFAE1F" />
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
          <Grid size={{ xs: 12, lg: 6 }}>
            <DashboardCard
              title="Frappe Warehouses"
              subtitle="Click any warehouse row to inspect details"
              action={
                <TextField
                  size="small"
                  placeholder="Filter warehouses..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  InputProps={{
                    startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} />,
                  }}
                />
              }
            >
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Warehouse Name</TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">
                        Source
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredWarehouses.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={2} align="center">
                          <Typography variant="body2" color="text.secondary" py={2}>
                            No matching warehouses found.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredWarehouses.map((wh) => (
                        <TableRow
                          key={wh.name}
                          hover
                          onClick={() => setSelectedWh(wh)}
                          sx={{ cursor: "pointer" }}
                        >
                          <TableCell>
                            <Typography variant="subtitle2" fontWeight={600}>
                              {wh.name}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Chip size="small" label="ERPNext" color="primary" variant="outlined" />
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
            <DashboardCard title="Stock Levels (Bin)">
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Item</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Warehouse</TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">
                        Qty
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {bins.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} align="center">
                          <Typography variant="body2" color="text.secondary" py={2}>
                            No stock bin records found yet.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      bins.map((b, idx) => (
                        <TableRow key={`${b.item_code}-${b.warehouse}-${idx}`} hover>
                          <TableCell>{b.item_code}</TableCell>
                          <TableCell>{b.warehouse}</TableCell>
                          <TableCell align="right">{b.actual_qty}</TableCell>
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

      <Dialog open={Boolean(selectedWh)} onClose={() => setSelectedWh(null)} fullWidth maxWidth="xs">
        <DialogTitle>Warehouse Details</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} mt={1}>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Warehouse Name
              </Typography>
              <Typography variant="subtitle1" fontWeight={700}>
                {selectedWh?.name}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Source System
              </Typography>
              <Typography variant="body2">Frappe / ERPNext (`Warehouse` DocType)</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Tracked SKUs Across System
              </Typography>
              <Typography variant="body2">{data?.items_count ?? 0} SKU(s)</Typography>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedWh(null)}>Close</Button>
          <Button component={Link} to="/skus" variant="contained" onClick={() => setSelectedWh(null)}>
            Open SKUs
          </Button>
        </DialogActions>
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
