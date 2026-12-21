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
import { IconBox, IconClipboardList, IconDownload, IconPlus, IconRefresh, IconSearch, IconTruck } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { workspacesApi } from "@/features/workspaces/api/workspaces.api";
import DashboardCard from "@/shared/components/DashboardCard";
import { useAuth } from "@/features/auth/context/AuthContext";
import { exportToCsv } from "@/shared/utils/exportCsv";

const EMPTY_SUPPLIER = { supplier_name: "", supplier_type: "Company", supplier_group: "" };

export default function MaterialsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("materials.manage");

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_SUPPLIER);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadData = useCallback(async (showToast = false) => {
    setLoading(true);
    setError("");
    try {
      const res = await workspacesApi.getMaterials();
      setData(res);
      if (showToast) {
        setToast({ open: true, message: "Synced materials & suppliers from Frappe.", severity: "success" });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load materials workspace."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const suppliers = data?.suppliers || [];
  const materialItems = data?.material_items || [];
  const requests = data?.material_requests || [];
  const notices = data?.notices || [];

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter(
      (s) => !q || (s.name || "").toLowerCase().includes(q) || (s.supplier_group || "").toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materialItems.filter((it) => {
      const matchGroup = groupFilter === "all" || it.item_group === groupFilter;
      const matchQ =
        !q || (it.name || "").toLowerCase().includes(q) || (it.item_name || "").toLowerCase().includes(q);
      return matchGroup && matchQ;
    });
  }, [materialItems, search, groupFilter]);

  const handleCreateSupplier = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      await workspacesApi.createSupplier(form);
      setDialogOpen(false);
      setForm(EMPTY_SUPPLIER);
      setToast({ open: true, message: `Added supplier "${form.supplier_name}" to Frappe.`, severity: "success" });
      await loadData(false);
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Failed to create supplier in Frappe."));
    } finally {
      setSaving(false);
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
            Materials &amp; Suppliers
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Raw materials, consumables, supplier directory, and procurement requests from Frappe/ERPNext
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            placeholder="Search suppliers or items..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{
              startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} />,
            }}
          />
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconDownload size={16} />}
            disabled={filteredMaterials.length === 0 && filteredSuppliers.length === 0}
            onClick={() => {
              const combined = [
                ...filteredSuppliers.map((s) => ({
                  type: "Supplier",
                  code: s.name,
                  name: s.name,
                  group: s.supplier_group || "General",
                })),
                ...filteredMaterials.map((m) => ({
                  type: "Material",
                  code: m.name,
                  name: m.item_name,
                  group: m.item_group || "",
                })),
              ];
              exportToCsv("materials_and_suppliers.csv", combined, [
                { label: "Type", key: "type" },
                { label: "Code", key: "code" },
                { label: "Name", key: "name" },
                { label: "Group", key: "group" },
              ]);
              setToast({ open: true, message: "Materials & Suppliers CSV downloaded.", severity: "success" });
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
            <Button
              variant="contained"
              size="small"
              startIcon={<IconPlus size={16} />}
              onClick={() => {
                setSaveError("");
                setForm(EMPTY_SUPPLIER);
                setDialogOpen(true);
              }}
            >
              Add Supplier
            </Button>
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
          {notices.length > 1 ? ` (+${notices.length - 1} more Frappe permission notice(s))` : ""}
        </Alert>
      )}

      <Grid container spacing={3} mb={3}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Suppliers">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {suppliers.length}
              </Typography>
              <IconTruck size={32} color="#5D87FF" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Raw Materials & Consumables">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {materialItems.length}
              </Typography>
              <IconBox size={32} color="#13DEB9" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <DashboardCard title="Material Requests">
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="h3" fontWeight={700}>
                {requests.length}
              </Typography>
              <IconClipboardList size={32} color="#FA896B" />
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
            <DashboardCard title="Active Suppliers">
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Supplier</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Group</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredSuppliers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={2} align="center">
                          <Typography variant="body2" color="text.secondary" py={2}>
                            No matching suppliers found.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredSuppliers.map((sup) => (
                        <TableRow key={sup.name} hover>
                          <TableCell>
                            <Typography variant="subtitle2" fontWeight={600}>
                              {sup.name}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Chip size="small" label={sup.supplier_group || "General"} variant="outlined" />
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
            <DashboardCard
              title="Raw Materials & Consumables"
              action={
                <Stack direction="row" spacing={0.5}>
                  {["all", "Raw Material", "Consumable"].map((g) => (
                    <Chip
                      key={g}
                      size="small"
                      label={g === "all" ? "All" : g}
                      color={groupFilter === g ? "primary" : "default"}
                      variant={groupFilter === g ? "filled" : "outlined"}
                      onClick={() => setGroupFilter(g)}
                    />
                  ))}
                </Stack>
              }
            >
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Code</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Name</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Group</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredMaterials.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} align="center">
                          <Typography variant="body2" color="text.secondary" py={2}>
                            No matching items found.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredMaterials.map((it) => (
                        <TableRow key={it.name} hover>
                          <TableCell>
                            <Typography variant="subtitle2" fontWeight={600}>
                              {it.name}
                            </Typography>
                          </TableCell>
                          <TableCell>{it.item_name}</TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={it.item_group}
                              color={it.item_group === "Raw Material" ? "info" : "warning"}
                              variant="outlined"
                            />
                          </TableCell>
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

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="xs">
        <form onSubmit={handleCreateSupplier}>
          <DialogTitle>Add New Supplier</DialogTitle>
          <DialogContent>
            <Stack spacing={2} mt={1}>
              {saveError && <Alert severity="error">{saveError}</Alert>}
              <TextField
                label="Supplier Name"
                required
                fullWidth
                size="small"
                value={form.supplier_name}
                onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
              />
              <TextField
                select
                label="Supplier Type"
                fullWidth
                size="small"
                value={form.supplier_type}
                onChange={(e) => setForm({ ...form, supplier_type: e.target.value })}
              >
                <MenuItem value="Company">Company</MenuItem>
                <MenuItem value="Individual">Individual</MenuItem>
              </TextField>
              <TextField
                label="Supplier Group (optional)"
                fullWidth
                size="small"
                value={form.supplier_group}
                onChange={(e) => setForm({ ...form, supplier_group: e.target.value })}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? "Saving..." : "Add Supplier"}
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
