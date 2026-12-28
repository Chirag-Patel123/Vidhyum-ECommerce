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
  Grid2 as Grid,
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
import {
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconBuildingWarehouse,
  IconDownload,
  IconPackages,
  IconRefresh,
  IconSearch,
  IconTruckDelivery,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/features/auth/context/AuthContext";
import WarehousesCard from "../components/WarehousesCard";
import StockInwardDialog from "../components/StockInwardDialog";
import StockOutwardDialog from "../components/StockOutwardDialog";
import StockTransferDialog from "../components/StockTransferDialog";
import StockAdjustmentDialog from "../components/StockAdjustmentDialog";
import { getApiErrorMessage } from "@/shared/api/client";
import { inventoryApi } from "@/features/workspaces/api/inventory.api";
import { workspacesApi } from "@/features/workspaces/api/workspaces.api";
import DashboardCard from "@/shared/components/DashboardCard";
import { exportToCsv } from "@/shared/utils/exportCsv";
import { sortRows } from "@/shared/utils/sortRows";

export default function InventoryPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("inventory.manage");

  const [data, setData] = useState(null);
  const [stockLevels, setStockLevels] = useState([]);
  const [stockSummary, setStockSummary] = useState({ total_skus: 0, low_stock_count: 0, out_of_stock_count: 0 });
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [stockPage, setStockPage] = useState(0);
  const [stockRowsPerPage, setStockRowsPerPage] = useState(10);
  const [binPage, setBinPage] = useState(0);
  const [binRowsPerPage, setBinRowsPerPage] = useState(10);
  const [stockOrderBy, setStockOrderBy] = useState("");
  const [stockOrder, setStockOrder] = useState("asc");

  const handleStockSort = (col) => {
    setStockOrder((prev) => (stockOrderBy === col && prev === "asc" ? "desc" : "asc"));
    setStockOrderBy(col);
    setStockPage(0);
  };
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustDelta, setAdjustDelta] = useState("");
  const [adjustType, setAdjustType] = useState("adjustment");
  const [adjustReorder, setAdjustReorder] = useState("");
  const [place, setPlace] = useState({ rack: "", shelf: "", bin: "" });
  const [adjustNote, setAdjustNote] = useState("");
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedWh, setSelectedWh] = useState(null);
  const [binsOpen, setBinsOpen] = useState(false);
  const [whListOpen, setWhListOpen] = useState(false);
  const [whAddOpen, setWhAddOpen] = useState(false);
  const [inwardOpen, setInwardOpen] = useState(false);
  const [outwardOpen, setOutwardOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [adjustmentOpen, setAdjustmentOpen] = useState(false);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadData = useCallback(async (showToast = false) => {
    setLoading(true);
    setError("");
    try {
      const [itemsRes, stockRes] = await Promise.allSettled([
        workspacesApi.getInventory(),
        inventoryApi.listStockLevels(),
      ]);
      if (itemsRes.status === "fulfilled") {
        setData(itemsRes.value);
      }
      if (stockRes.status === "fulfilled") {
        setStockLevels(stockRes.value?.stock_levels || []);
        setStockSummary(
          stockRes.value?.summary || { total_skus: 0, low_stock_count: 0, out_of_stock_count: 0 }
        );
      } else {
        setError(getApiErrorMessage(stockRes.reason, "Could not load stock levels."));
      }
      if (showToast) {
        setToast({ open: true, message: "Inventory refreshed.", severity: "success" });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load inventory workspace."));
    } finally {
      setLoading(false);
    }
  }, []);

  const openAdjustModal = (sl) => {
    setAdjustTarget(sl);
    setAdjustDelta("");
    setAdjustType("adjustment");
    setAdjustReorder(String(sl.reorder_level ?? 0));
    setPlace({ rack: sl.rack || "", shelf: sl.shelf || "", bin: sl.bin || "" });
    setAdjustNote("");
  };

  const handleAdjustSave = async () => {
    if (!adjustTarget) return;
    const delta = parseInt(adjustDelta || "0", 10);
    const reorderChanged = adjustReorder !== String(adjustTarget.reorder_level ?? 0);
    const placeChanged = ["rack", "shelf", "bin"].some((f) => place[f] !== (adjustTarget[f] || ""));
    if (Number.isNaN(delta) || (!delta && !reorderChanged && !placeChanged)) {
      setToast({ open: true, message: "Change the quantity or the reorder level.", severity: "error" });
      return;
    }
    setAdjustSaving(true);
    try {
      const res = await inventoryApi.adjustStock(adjustTarget.id, {
        delta,
        movement_type: adjustType,
        reorder_level: adjustReorder,
        ...place,
        note: adjustNote,
      });
      const updated = res?.stock_level;
      if (updated) {
        setStockLevels((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
        setToast({
          open: true,
          message: `Updated ${updated.product_sku} to ${updated.quantity} unit(s).${updated.needs_reorder ? " Low-stock alert sent." : ""}`,
          severity: updated.needs_reorder ? "warning" : "success",
        });
      }
      setAdjustTarget(null);
      loadData(false);
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Could not adjust stock."), severity: "error" });
    } finally {
      setAdjustSaving(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  useEffect(() => {
    const handleAction = (e) => {
      switch (e.detail) {
        case "inward":
          setInwardOpen(true);
          break;
        case "outward":
          setOutwardOpen(true);
          break;
        case "transfer":
          setTransferOpen(true);
          break;
        case "adjustment":
          setAdjustmentOpen(true);
          break;
        default:
          break;
      }
    };
    window.addEventListener("inventory:action", handleAction);
    return () => window.removeEventListener("inventory:action", handleAction);
  }, []);

  const warehouses = data?.warehouses || [];
  const bins = data?.stock_bins || [];
  const entries = data?.stock_entries || [];
  const notices = data?.notices || [];

  const filteredWarehouses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return warehouses.filter((wh) => !q || (wh.name || "").toLowerCase().includes(q));
  }, [warehouses, search]);

  const filteredStockLevels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockLevels.filter((sl) => {
      if (lowStockOnly && !sl.needs_reorder) return false;
      if (!q) return true;
      return (
        (sl.product_sku || "").toLowerCase().includes(q) ||
        (sl.product_name || "").toLowerCase().includes(q) ||
        (sl.warehouse_code || "").toLowerCase().includes(q)
      );
    });
  }, [stockLevels, search, lowStockOnly]);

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
            Live warehouses, stock levels, and recent stock movements loaded locally
          </Typography>
        </Box>
        <Stack direction="row" flexWrap="wrap" gap={1}>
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
            variant="outlined"
            size="small"
            startIcon={<IconRefresh size={16} />}
            onClick={() => loadData(true)}
            disabled={loading}
          >
            Refresh
          </Button>
          <Stack
            direction="row"
            flexWrap="wrap"
            gap={1}
            sx={{ display: { xs: "flex", md: "none" } }}
          >
            <Button variant="contained" size="small" onClick={() => setInwardOpen(true)}>Stock Inward</Button>
            <Button variant="contained" size="small" onClick={() => setOutwardOpen(true)}>Stock Outward</Button>
            <Button variant="contained" size="small" onClick={() => setTransferOpen(true)}>Stock Transfer</Button>
            <Button variant="contained" size="small" onClick={() => setAdjustmentOpen(true)}>Stock Adjustment</Button>
          </Stack>
          {canManage && (
            <Button variant="contained" size="small" onClick={() => setWhAddOpen(true)}>Add Warehouse</Button>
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
          {notices.length > 1 ? ` (+${notices.length - 1} more permission notice(s))` : ""}
        </Alert>
      )}

      <Grid container spacing={3} mb={3}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Box onClick={() => setWhListOpen(true)} sx={{ cursor: "pointer" }} title="Click to see warehouses">
          <DashboardCard title="Warehouses">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {warehouses.length}
              </Typography>
              <IconBuildingWarehouse size={32} color="#5D87FF" />
            </Stack>
          </DashboardCard>
          </Box>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Box onClick={() => setBinsOpen(true)} sx={{ cursor: "pointer" }} title="Click to see stock levels">
          <DashboardCard title="Tracked SKUs">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {data?.items_count ?? 0}
              </Typography>
              <IconPackages size={32} color="#13DEB9" />
            </Stack>
          </DashboardCard>
          </Box>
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
      ) : null}

      {/* Vidhyum Stock Levels & Low-Stock Alerts */}
      {(stockSummary.low_stock_count > 0 || stockSummary.out_of_stock_count > 0) && (
        <Alert
          severity="warning"
          icon={<IconAlertTriangle size={20} />}
          sx={{ mb: 2.5, borderRadius: "8px" }}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => setLowStockOnly((prev) => !prev)}
              sx={{ textTransform: "none", fontWeight: 600 }}
            >
              {lowStockOnly ? "Show All" : "Filter Low Stock"}
            </Button>
          }
        >
          <strong>{stockSummary.low_stock_count}</strong> low-stock SKU(s) and{" "}
          <strong>{stockSummary.out_of_stock_count}</strong> out-of-stock SKU(s) need attention.
        </Alert>
      )}

      <Box mb={3}>
        <DashboardCard
          title={`Vidhyum Stock Levels (${filteredStockLevels.length})`}
          action={
            <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
              <Chip
                label={lowStockOnly ? "Low Stock Only" : "All Stock"}
                size="small"
                clickable
                color={lowStockOnly ? "warning" : "default"}
                variant={lowStockOnly ? "filled" : "outlined"}
                onClick={() => setLowStockOnly((prev) => !prev)}
                sx={{ fontWeight: 600 }}
              />
              <TextField
                size="small"
                placeholder="Search SKU or product..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{
                  startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} />,
                }}
                sx={{ minWidth: 220 }}
              />
            </Stack>
          }
        >
          <TableContainer sx={{ maxHeight: 420, overflowY: "auto" }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "background.default" } }}>
                  <TableCell><TableSortLabel active={stockOrderBy === "product_name"} direction={stockOrderBy === "product_name" ? stockOrder : "asc"} onClick={() => handleStockSort("product_name")}>Product</TableSortLabel></TableCell>
                  <TableCell>Variant</TableCell>
                  <TableCell><TableSortLabel active={stockOrderBy === "product_sku"} direction={stockOrderBy === "product_sku" ? stockOrder : "asc"} onClick={() => handleStockSort("product_sku")}>SKU</TableSortLabel></TableCell>
                  <TableCell><TableSortLabel active={stockOrderBy === "warehouse_code"} direction={stockOrderBy === "warehouse_code" ? stockOrder : "asc"} onClick={() => handleStockSort("warehouse_code")}>Warehouse</TableSortLabel></TableCell>
                  <TableCell align="right"><TableSortLabel active={stockOrderBy === "quantity"} direction={stockOrderBy === "quantity" ? stockOrder : "asc"} onClick={() => handleStockSort("quantity")}>Physical</TableSortLabel></TableCell>
                  <TableCell align="right">Reserved</TableCell>
                  <TableCell align="right"><TableSortLabel active={stockOrderBy === "available_quantity"} direction={stockOrderBy === "available_quantity" ? stockOrder : "asc"} onClick={() => handleStockSort("available_quantity")}>Available</TableSortLabel></TableCell>
                  <TableCell align="right">Damaged</TableCell>
                  <TableCell align="right"><TableSortLabel active={stockOrderBy === "reorder_level"} direction={stockOrderBy === "reorder_level" ? stockOrder : "asc"} onClick={() => handleStockSort("reorder_level")}>Reorder At</TableSortLabel></TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Action</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredStockLevels.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canManage ? 11 : 10} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        No stock records match the current filter.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  sortRows(filteredStockLevels, stockOrderBy, stockOrder, {
                    quantity: (r) => Number(r.quantity ?? 0),
                    available_quantity: (r) => Number(r.available_quantity ?? 0),
                    reorder_level: (r) => Number(r.reorder_level ?? 0),
                  }).slice(stockPage * stockRowsPerPage, stockPage * stockRowsPerPage + stockRowsPerPage).map((sl) => {
                    const isOut = sl.available_quantity <= 0;
                    const isLow = sl.needs_reorder && !isOut;
                    return (
                      <TableRow key={sl.id} hover>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>
                            {sl.family_name || sl.product_name}
                          </Typography>
                          {sl.family_name && sl.family_name !== sl.product_name && (
                            <Typography variant="caption" color="text.secondary">
                              {sl.product_name}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>{sl.variant_label || "—"}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{sl.product_sku}</TableCell>
                        <TableCell>{[sl.warehouse_code, sl.rack, sl.shelf, sl.bin].filter(Boolean).join(" / ")}</TableCell>
                        <TableCell align="right">{sl.quantity}</TableCell>
                        <TableCell align="right" sx={{ color: sl.reserved_quantity > 0 ? "#D97706" : "text.secondary", fontWeight: sl.reserved_quantity > 0 ? 600 : 400 }}>
                          {sl.reserved_quantity}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: isOut ? "#FA896B" : "#0F9D84" }}>
                          {sl.available_quantity}
                        </TableCell>
                        <TableCell align="right" sx={{ color: sl.damaged_quantity > 0 ? "#DC2626" : "text.secondary" }}>
                          {sl.damaged_quantity ?? 0}
                        </TableCell>
                        <TableCell align="right">{sl.reorder_level}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={isOut ? "Out of Stock" : isLow ? "Low Stock" : "Healthy"}
                            sx={{
                              fontWeight: 600,
                              bgcolor: isOut ? "#FDEDE8" : isLow ? "#FEF5E5" : "#E6FFFA",
                              color: isOut ? "#FA896B" : isLow ? "#E59819" : "#0F9D84",
                            }}
                          />
                        </TableCell>
                        {canManage && (
                          <TableCell align="right">
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<IconAdjustmentsHorizontal size={15} />}
                              onClick={() => openAdjustModal(sl)}
                              sx={{ textTransform: "none", fontWeight: 600 }}
                            >
                              Adjust
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={filteredStockLevels.length}
            page={stockPage}
            onPageChange={(_, newPage) => setStockPage(newPage)}
            rowsPerPage={stockRowsPerPage}
            onRowsPerPageChange={(e) => {
              setStockRowsPerPage(parseInt(e.target.value, 10));
              setStockPage(0);
            }}
            rowsPerPageOptions={[10, 25, 50, 100]}
          />
        </DashboardCard>
      </Box>

      <Box mb={3}>
        <DashboardCard
          title={`Low Stock Alerts (${stockLevels.filter((s) => s.needs_reorder).length})`}
        >
          <TableContainer sx={{ maxHeight: 280, overflowY: "auto" }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "background.default" } }}>
                  <TableCell>SKU</TableCell>
                  <TableCell>Product</TableCell>
                  <TableCell>Warehouse</TableCell>
                  <TableCell align="right">Available</TableCell>
                  <TableCell align="right">Min Level</TableCell>
                  <TableCell align="right">Shortfall</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Action</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {stockLevels.filter((s) => s.needs_reorder).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canManage ? 8 : 7} align="center" sx={{ py: 3 }}>
                      <Typography variant="body2" color="text.secondary">
                        All stocked SKUs are above their minimum reorder levels.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  stockLevels
                    .filter((s) => s.needs_reorder)
                    .map((sl) => {
                      const isOut = sl.available_quantity <= 0;
                      const shortfall = Math.max(0, sl.reorder_level - sl.available_quantity);
                      return (
                        <TableRow key={`alert-${sl.id}`} hover>
                          <TableCell sx={{ fontWeight: 600 }}>{sl.product_sku}</TableCell>
                          <TableCell>{sl.product_name}</TableCell>
                          <TableCell>{sl.warehouse_code}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700, color: isOut ? "#FA896B" : "#E59819" }}>
                            {sl.available_quantity}
                          </TableCell>
                          <TableCell align="right">{sl.reorder_level}</TableCell>
                          <TableCell align="right">{shortfall}</TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={isOut ? "Out of Stock" : "Low Stock"}
                              sx={{
                                fontWeight: 600,
                                bgcolor: isOut ? "#FDEDE8" : "#FEF5E5",
                                color: isOut ? "#FA896B" : "#E59819",
                              }}
                            />
                          </TableCell>
                          {canManage && (
                            <TableCell align="right">
                              <Button
                                size="small"
                                variant="outlined"
                                onClick={() => openAdjustModal(sl)}
                                sx={{ textTransform: "none", fontWeight: 600 }}
                              >
                                Update Level
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </DashboardCard>
      </Box>

      <StockInwardDialog
        open={inwardOpen}
        onClose={() => setInwardOpen(false)}
        canManage={canManage}
        canConfirm={hasPermission("inventory.confirm_inward")}
        onStockChanged={() => loadData()}
      />

      <StockOutwardDialog
        open={outwardOpen}
        onClose={() => setOutwardOpen(false)}
        canManage={canManage}
        onStockChanged={() => loadData()}
      />

      <StockTransferDialog
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        canManage={canManage}
        onStockChanged={() => loadData()}
      />

      <StockAdjustmentDialog
        open={adjustmentOpen}
        onClose={() => setAdjustmentOpen(false)}
        canManage={canManage}
        onStockChanged={() => loadData()}
      />

      <WarehousesCard
        canManage={canManage}
        listOpen={whListOpen}
        onCloseList={() => setWhListOpen(false)}
        addOpen={whAddOpen}
        onCloseAdd={() => setWhAddOpen(false)}
        onSaved={() => loadData()}
      />

      <Dialog open={binsOpen} onClose={() => setBinsOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 700 }}>Stock Levels</DialogTitle>
        <DialogContent dividers>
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
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBinsOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Drawer
        anchor="right"
        open={Boolean(adjustTarget)}
        onClose={() => !adjustSaving && setAdjustTarget(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 440 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem" }}>
          Adjust Stock
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
          <Stack spacing={2}>
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>
                {adjustTarget?.product_sku} — {adjustTarget?.product_name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Current on-hand: {adjustTarget?.quantity ?? 0} | Reserved: {adjustTarget?.reserved_quantity ?? 0} | Warehouse: {adjustTarget?.warehouse_code}
              </Typography>
            </Box>
            <TextField
              label="Quantity Change (+/-)"
              type="number"
              size="small"
              fullWidth
              value={adjustDelta}
              onChange={(e) => setAdjustDelta(e.target.value)}
              helperText="Use positive to add stock (e.g. 20), negative to remove (e.g. -5)."
            />
            <TextField
              label="Movement Type"
              select
              size="small"
              fullWidth
              value={adjustType}
              onChange={(e) => setAdjustType(e.target.value)}
            >
              <MenuItem value="adjustment">Manual Adjustment</MenuItem>
              <MenuItem value="receipt">Goods Received</MenuItem>
            </TextField>
            <TextField
              label="Reorder Level"
              type="number"
              size="small"
              fullWidth
              value={adjustReorder}
              onChange={(e) => setAdjustReorder(e.target.value)}
              helperText="Triggers an in-app bell alert when available stock falls to or below this."
            />
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {["rack", "shelf", "bin"].map((f) => (
                <TextField key={f} size="small" fullWidth label={`${f[0].toUpperCase()}${f.slice(1)} (optional)`}
                  value={place[f]} onChange={(e) => setPlace((p) => ({ ...p, [f]: e.target.value }))} />
              ))}
            </Stack>
            <TextField
              label="Note (optional)"
              size="small"
              fullWidth
              value={adjustNote}
              onChange={(e) => setAdjustNote(e.target.value)}
              placeholder="e.g. Stock count correction"
            />
          </Stack>
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default" }}>
          <Button variant="outlined" onClick={() => setAdjustTarget(null)} disabled={adjustSaving}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleAdjustSave} disabled={adjustSaving}>
            {adjustSaving ? "Saving..." : "Save Adjustment"}
          </Button>
        </Stack>
      </Drawer>

      <Drawer
        anchor="right"
        open={Boolean(selectedWh)}
        onClose={() => setSelectedWh(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 420 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem" }}>
          Warehouse Details
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
          <Stack spacing={2}>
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
                Tracked SKUs Across System
              </Typography>
              <Typography variant="body2">{data?.items_count ?? 0} SKU(s)</Typography>
            </Box>
          </Stack>
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default" }}>
          <Button variant="outlined" onClick={() => setSelectedWh(null)}>Close</Button>
          <Button component={Link} to="/skus" variant="contained" onClick={() => setSelectedWh(null)}>
            Open SKUs
          </Button>
        </Stack>
      </Drawer>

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