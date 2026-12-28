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

export default function InventoryPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("inventory.manage");

  const [data, setData] = useState(null);
  const [stockLevels, setStockLevels] = useState([]);
  const [stockSummary, setStockSummary] = useState({ total_skus: 0, low_stock_count: 0, out_of_stock_count: 0 });
  const [movements, setMovements] = useState([]);
  const [movementTypeFilter, setMovementTypeFilter] = useState("");
  const [movementSearch, setMovementSearch] = useState("");
  const [selectedMovement, setSelectedMovement] = useState(null);
  const [reservations, setReservations] = useState([]);
  const [reservationSummary, setReservationSummary] = useState({
    active_count: 0,
    active_units: 0,
    released_count: 0,
    consumed_count: 0,
  });
  const [resFilter, setResFilter] = useState("active");
  const [lowStockOnly, setLowStockOnly] = useState(false);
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
      const [itemsRes, stockRes, resRes, movRes] = await Promise.allSettled([
        workspacesApi.getInventory(),
        inventoryApi.listStockLevels(),
        inventoryApi.listReservations(),
        inventoryApi.listMovements({ limit: 150 }),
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
      if (resRes.status === "fulfilled") {
        setReservations(resRes.value?.reservations || []);
        setReservationSummary(
          resRes.value?.summary || {
            active_count: 0,
            active_units: 0,
            released_count: 0,
            consumed_count: 0,
          }
        );
      }
      if (movRes.status === "fulfilled") {
        setMovements(movRes.value?.movements || []);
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
      ) : (
        <Grid container spacing={3}>
        </Grid>
      )}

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
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "#F8FAFC" } }}>
                  <TableCell>Product</TableCell>
                  <TableCell>Variant</TableCell>
                  <TableCell>SKU</TableCell>
                  <TableCell>Warehouse</TableCell>
                  <TableCell align="right">Physical</TableCell>
                  <TableCell align="right">Reserved</TableCell>
                  <TableCell align="right">Available</TableCell>
                  <TableCell align="right">Damaged</TableCell>
                  <TableCell align="right">Reorder At</TableCell>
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
                  filteredStockLevels.map((sl) => {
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
        </DashboardCard>
      </Box>

      <Box mb={3}>
        <DashboardCard
          title={`Stock Reservations (${reservationSummary.active_units} units reserved across ${reservationSummary.active_count} active)`}
          action={
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {[
                { key: "active", label: `Active (${reservationSummary.active_count})` },
                { key: "consumed", label: `Dispatched (${reservationSummary.consumed_count})` },
                { key: "released", label: `Released (${reservationSummary.released_count})` },
                { key: "all", label: "All" },
              ].map((opt) => (
                <Chip
                  key={opt.key}
                  label={opt.label}
                  size="small"
                  clickable
                  color={resFilter === opt.key ? "primary" : "default"}
                  variant={resFilter === opt.key ? "filled" : "outlined"}
                  onClick={() => setResFilter(opt.key)}
                  sx={{ fontWeight: 600 }}
                />
              ))}
            </Stack>
          }
        >
          <TableContainer sx={{ maxHeight: 320, overflowY: "auto" }}>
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
                {reservations.filter((r) => resFilter === "all" || r.status === resFilter).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 3 }}>
                      <Typography variant="body2" color="text.secondary">
                        No {resFilter === "all" ? "" : `${resFilter} `}stock reservations found.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  reservations
                    .filter((r) => resFilter === "all" || r.status === resFilter)
                    .map((r) => (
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
        </DashboardCard>
      </Box>

      <Box mb={3}>
        <DashboardCard
          title={`Low Stock Alerts (${stockLevels.filter((s) => s.needs_reorder).length})`}
        >
          <TableContainer sx={{ maxHeight: 280, overflowY: "auto" }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "#F8FAFC" } }}>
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

      <Box mb={3}>
        <DashboardCard
          title="Stock Movement History"
          action={
            <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
              {[
                { key: "", label: "All" },
                { key: "receipt", label: "Inward" },
                { key: "order_deduction", label: "Orders" },
                { key: "transfer_out", label: "Transfer Out" },
                { key: "transfer_in", label: "Transfer In" },
                { key: "adjustment", label: "Adjustment" },
                { key: "damaged_conversion", label: "Damaged" },
              ].map((opt) => (
                <Chip
                  key={opt.key || "all"}
                  label={opt.label}
                  size="small"
                  clickable
                  color={movementTypeFilter === opt.key ? "primary" : "default"}
                  variant={movementTypeFilter === opt.key ? "filled" : "outlined"}
                  onClick={() => setMovementTypeFilter(opt.key)}
                  sx={{ fontWeight: 600 }}
                />
              ))}
              <TextField
                size="small"
                placeholder="Search SKU or ref..."
                value={movementSearch}
                onChange={(e) => setMovementSearch(e.target.value)}
                sx={{ minWidth: 180 }}
              />
            </Stack>
          }
        >
          <TableContainer sx={{ maxHeight: 340, overflowY: "auto" }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "#F8FAFC" } }}>
                  <TableCell>Date &amp; Time</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>SKU</TableCell>
                  <TableCell>Warehouse</TableCell>
                  <TableCell align="right">In</TableCell>
                  <TableCell align="right">Out</TableCell>
                  <TableCell align="right">Balance</TableCell>
                  <TableCell>Reference</TableCell>
                  <TableCell>User</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {movements
                  .filter((m) => {
                    if (movementTypeFilter && m.movement_type !== movementTypeFilter) return false;
                    const q = movementSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (m.product_sku || "").toLowerCase().includes(q) ||
                      (m.product_name || "").toLowerCase().includes(q) ||
                      (m.reference || "").toLowerCase().includes(q) ||
                      (m.note || "").toLowerCase().includes(q)
                    );
                  })
                  .map((m) => (
                    <TableRow
                      key={m.id}
                      hover
                      sx={{ cursor: "pointer" }}
                      onClick={() => setSelectedMovement(m)}
                    >
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {new Date(m.created_at).toLocaleString()}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        <Chip size="small" variant="outlined" label={m.movement_label || m.movement_type} />
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>{m.product_sku}</TableCell>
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
                  ))}
                {movements.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} align="center" sx={{ py: 3 }}>
                      <Typography variant="body2" color="text.secondary">
                        No stock movements recorded yet.
                      </Typography>
                    </TableCell>
                  </TableRow>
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

      <Dialog open={Boolean(selectedMovement)} onClose={() => setSelectedMovement(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Movement Details</DialogTitle>
        <DialogContent dividers>
          {selectedMovement && (
            <Stack spacing={1.2}>
              <Typography variant="body2"><strong>Type:</strong> {selectedMovement.movement_label || selectedMovement.movement_type}</Typography>
              <Typography variant="body2"><strong>Product:</strong> {selectedMovement.product_sku} — {selectedMovement.product_name}</Typography>
              <Typography variant="body2"><strong>Warehouse:</strong> {selectedMovement.warehouse_name || selectedMovement.warehouse_code}</Typography>
              <Typography variant="body2"><strong>Change:</strong> {selectedMovement.quantity_change > 0 ? `+${selectedMovement.quantity_change}` : selectedMovement.quantity_change} (Balance: {selectedMovement.balance_after})</Typography>
              <Typography variant="body2"><strong>Reference:</strong> {selectedMovement.reference || "—"}</Typography>
              <Typography variant="body2"><strong>Note:</strong> {selectedMovement.note || "—"}</Typography>
              <Typography variant="body2"><strong>Performed By:</strong> {selectedMovement.created_by}</Typography>
              <Typography variant="body2"><strong>Date:</strong> {new Date(selectedMovement.created_at).toLocaleString()}</Typography>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedMovement(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <WarehousesCard
        canManage={canManage}
        listOpen={whListOpen}
        onCloseList={() => setWhListOpen(false)}
        addOpen={whAddOpen}
        onCloseAdd={() => setWhAddOpen(false)}
        onSaved={() => loadData()}
      />

      <Dialog open={binsOpen} onClose={() => setBinsOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 700 }}>Stock Levels (Bin)</DialogTitle>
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

      <Dialog open={Boolean(adjustTarget)} onClose={() => !adjustSaving && setAdjustTarget(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Adjust Stock</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={0.5}>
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
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setAdjustTarget(null)} color="inherit" disabled={adjustSaving}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleAdjustSave} disabled={adjustSaving}>
            {adjustSaving ? "Saving..." : "Save Adjustment"}
          </Button>
        </DialogActions>
      </Dialog>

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
              <Typography variant="body2">Local Database (`Warehouse` DocType)</Typography>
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