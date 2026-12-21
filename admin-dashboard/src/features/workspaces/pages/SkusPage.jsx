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
  IconButton,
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
  Tooltip,
  Typography,
} from "@mui/material";
import {
  IconCategory,
  IconDownload,
  IconEdit,
  IconPackages,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { workspacesApi } from "@/features/workspaces/api/workspaces.api";
import DashboardCard from "@/shared/components/DashboardCard";
import { useAuth } from "@/features/auth/context/AuthContext";
import { exportToCsv } from "@/shared/utils/exportCsv";

const EMPTY_FORM = {
  item_code: "",
  item_name: "",
  item_group: "Products",
  stock_uom: "Nos",
  standard_rate: "0",
};

export default function SkusPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("sku.manage");

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadData = useCallback(async (showToast = false) => {
    setLoading(true);
    setError("");
    try {
      const res = await workspacesApi.getSkus();
      setData(res);
      if (showToast) {
        setToast({ open: true, message: "Synced SKUs from Frappe.", severity: "success" });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load SKU catalog."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const items = data?.items || [];
  const itemGroups = data?.item_groups || [];

  const groupCounts = useMemo(() => {
    const counts = {};
    items.forEach((it) => {
      const g = it.item_group || "Other";
      counts[g] = (counts[g] || 0) + 1;
    });
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesGroup = groupFilter === "all" || item.item_group === groupFilter;
      const matchesSearch =
        !q ||
        (item.name || "").toLowerCase().includes(q) ||
        (item.item_name || "").toLowerCase().includes(q) ||
        (item.item_group || "").toLowerCase().includes(q);
      return matchesGroup && matchesSearch;
    });
  }, [items, search, groupFilter]);

  const openCreate = () => {
    setEditingItem(null);
    setSaveError("");
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    setSaveError("");
    setForm({
      item_code: item.name,
      item_name: item.item_name || "",
      item_group: item.item_group || "Products",
      stock_uom: "Nos",
      standard_rate: "0",
    });
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      if (editingItem) {
        await workspacesApi.updateSku(editingItem.name, {
          item_name: form.item_name,
          item_group: form.item_group,
        });
        setToast({ open: true, message: `Updated ${editingItem.name} in Frappe.`, severity: "success" });
      } else {
        await workspacesApi.createSku({
          ...form,
          standard_rate: Number(form.standard_rate || 0),
        });
        setToast({ open: true, message: `Created ${form.item_code} in Frappe.`, severity: "success" });
      }
      setDialogOpen(false);
      setForm(EMPTY_FORM);
      await loadData(false);
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Failed to save SKU in Frappe."));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete SKU "${item.name}" from Frappe?`)) return;
    try {
      await workspacesApi.deleteSku(item.name);
      setToast({ open: true, message: `Deleted ${item.name} from Frappe.`, severity: "info" });
      await loadData(false);
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Could not delete SKU."), severity: "error" });
    }
  };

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
            SKU Catalog
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Product SKUs, raw materials, and consumables synced directly with Frappe/ERPNext
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconDownload size={16} />}
            disabled={filteredItems.length === 0}
            onClick={() => {
              exportToCsv("skus_catalog.csv", filteredItems, [
                { label: "SKU Code", key: "name" },
                { label: "Item Name", key: "item_name" },
                { label: "Item Group", key: "item_group" },
              ]);
              setToast({ open: true, message: "SKUs CSV downloaded.", severity: "success" });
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
            Sync Frappe
          </Button>
          {canManage && (
            <Button variant="contained" size="small" startIcon={<IconPlus size={16} />} onClick={openCreate}>
              New SKU
            </Button>
          )}
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Grid container spacing={3} mb={3}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <DashboardCard title="Total SKUs">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {items.length}
              </Typography>
              <IconPackages size={32} color="#5D87FF" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <DashboardCard title="Item Groups">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {itemGroups.length}
              </Typography>
              <IconCategory size={32} color="#FFAE1F" />
            </Stack>
          </DashboardCard>
        </Grid>
      </Grid>

      <DashboardCard
        title="Items & Variants"
        action={
          <TextField
            size="small"
            placeholder="Search SKU or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{
              startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} />,
            }}
          />
        }
      >
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={2}>
          <Chip
            label={`All (${items.length})`}
            color={groupFilter === "all" ? "primary" : "default"}
            variant={groupFilter === "all" ? "filled" : "outlined"}
            onClick={() => setGroupFilter("all")}
            size="small"
          />
          {Object.entries(groupCounts).map(([group, count]) => (
            <Chip
              key={group}
              label={`${group} (${count})`}
              color={groupFilter === group ? "primary" : "default"}
              variant={groupFilter === group ? "filled" : "outlined"}
              onClick={() => setGroupFilter(group)}
              size="small"
            />
          ))}
        </Stack>

        {loading ? (
          <Box display="flex" justifyContent="center" py={5}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>SKU Code</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Item Name</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Item Group</TableCell>
                  {canManage && (
                    <TableCell sx={{ fontWeight: 700 }} align="right">
                      Actions
                    </TableCell>
                  )}
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canManage ? 4 : 3} align="center">
                      <Typography variant="body2" color="text.secondary" py={2}>
                        No matching SKUs found.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredItems.map((item) => (
                    <TableRow key={item.name} hover>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={600}>
                          {item.name}
                        </Typography>
                      </TableCell>
                      <TableCell>{item.item_name}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={item.item_group || "—"}
                          variant="outlined"
                          color={
                            item.item_group === "Raw Material"
                              ? "info"
                              : item.item_group === "Consumable"
                              ? "warning"
                              : "primary"
                          }
                        />
                      </TableCell>
                      {canManage && (
                        <TableCell align="right">
                          <Tooltip title="Edit SKU">
                            <IconButton size="small" onClick={() => openEdit(item)}>
                              <IconEdit size={16} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete SKU">
                            <IconButton size="small" color="error" onClick={() => handleDelete(item)}>
                              <IconTrash size={16} />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DashboardCard>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="xs">
        <form onSubmit={handleSave}>
          <DialogTitle>{editingItem ? `Edit SKU (${editingItem.name})` : "Create New SKU"}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} mt={1}>
              {saveError && <Alert severity="error">{saveError}</Alert>}
              {!editingItem && (
                <TextField
                  label="SKU Code"
                  required
                  fullWidth
                  size="small"
                  placeholder="e.g. SKU-005"
                  value={form.item_code}
                  onChange={(e) => setForm({ ...form, item_code: e.target.value })}
                />
              )}
              <TextField
                label="Item Name"
                required
                fullWidth
                size="small"
                placeholder="e.g. Ergonomic Stand"
                value={form.item_name}
                onChange={(e) => setForm({ ...form, item_name: e.target.value })}
              />
              <TextField
                select
                label="Item Group"
                fullWidth
                size="small"
                value={form.item_group}
                onChange={(e) => setForm({ ...form, item_group: e.target.value })}
              >
                {(itemGroups.length ? itemGroups : [{ name: "Products" }, { name: "Raw Material" }]).map((g) => (
                  <MenuItem key={g.name} value={g.name}>
                    {g.name}
                  </MenuItem>
                ))}
              </TextField>
              {!editingItem && (
                <Stack direction="row" spacing={1.5}>
                  <TextField
                    label="UOM"
                    fullWidth
                    size="small"
                    value={form.stock_uom}
                    onChange={(e) => setForm({ ...form, stock_uom: e.target.value })}
                  />
                  <TextField
                    label="Standard Rate"
                    type="number"
                    fullWidth
                    size="small"
                    inputProps={{ min: 0, step: "0.01" }}
                    value={form.standard_rate}
                    onChange={(e) => setForm({ ...form, standard_rate: e.target.value })}
                  />
                </Stack>
              )}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? "Saving..." : editingItem ? "Save Changes" : "Create SKU"}
            </Button>
          </DialogActions>
        </form>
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
