import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Snackbar,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { IconPlus, IconRefresh, IconSearch, IconTrash } from "@tabler/icons-react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { getApiErrorMessage } from "@/shared/api/client";
import { catalogApi } from "../api/catalog.api";

const emptyCategory = () => ({
  id: null,
  name: "",
  parent: "",
  description: "",
  image_url: "",
  sort_order: 0,
  is_active: true,
});

const emptyBrand = () => ({
  id: null,
  name: "",
  is_active: true,
});

export default function MasterDataPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("sku.manage");

  const [tab, setTab] = useState(0);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  // Category dialog state
  const [catForm, setCatForm] = useState(null);
  const [catSaving, setCatSaving] = useState(false);

  // Brand dialog state
  const [brandForm, setBrandForm] = useState(null);
  const [brandSaving, setBrandSaving] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [cats, brs] = await Promise.all([catalogApi.getCategories(), catalogApi.getBrands()]);
      setCategories(cats || []);
      setBrands(brs || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load master data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter(
      (c) =>
        !q ||
        (c.name || "").toLowerCase().includes(q) ||
        (c.parent_name || "").toLowerCase().includes(q) ||
        (c.slug || "").toLowerCase().includes(q)
    );
  }, [categories, search]);

  const filteredBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brands.filter(
      (b) => !q || (b.name || "").toLowerCase().includes(q) || (b.slug || "").toLowerCase().includes(q)
    );
  }, [brands, search]);

  const saveCategory = async (e) => {
    e.preventDefault();
    if (!catForm.name.trim()) return setError("Category name is required.");
    setCatSaving(true);
    setError("");
    try {
      await catalogApi.saveCategory({
        id: catForm.id,
        name: catForm.name.trim(),
        parent: catForm.parent || null,
        description: catForm.description || "",
        image_url: catForm.image_url || "",
        sort_order: Number(catForm.sort_order || 0),
        is_active: Boolean(catForm.is_active),
      });
      setCatForm(null);
      setToast({
        open: true,
        message: catForm.id ? "Category updated." : "Category created.",
        severity: "success",
      });
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save category."));
    } finally {
      setCatSaving(false);
    }
  };

  const saveBrand = async (e) => {
    e.preventDefault();
    if (!brandForm.name.trim()) return setError("Brand name is required.");
    setBrandSaving(true);
    setError("");
    try {
      await catalogApi.saveBrand({
        id: brandForm.id,
        name: brandForm.name.trim(),
        is_active: Boolean(brandForm.is_active),
      });
      setBrandForm(null);
      setToast({
        open: true,
        message: brandForm.id ? "Brand updated." : "Brand created.",
        severity: "success",
      });
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save brand."));
    } finally {
      setBrandSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === "category") {
        await catalogApi.deleteCategory(deleteTarget.id);
        setToast({ open: true, message: "Category deleted.", severity: "success" });
      } else {
        await catalogApi.deleteBrand(deleteTarget.id);
        setToast({ open: true, message: "Brand deleted.", severity: "success" });
      }
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setDeleteTarget(null);
      setError(getApiErrorMessage(err, "Could not delete. Make sure no products use it."));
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
            Categories &amp; Brands
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Central master data synced directly with Product forms and the Vidhyum Storefront
          </Typography>
        </Box>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconRefresh size={16} />}
            onClick={load}
            disabled={loading}
          >
            Refresh
          </Button>
          {canManage && tab === 0 && (
            <Button
              variant="contained"
              size="small"
              startIcon={<IconPlus size={16} />}
              onClick={() => {
                setError("");
                setCatForm(emptyCategory());
              }}
            >
              Add Category
            </Button>
          )}
          {canManage && tab === 1 && (
            <Button
              variant="contained"
              size="small"
              startIcon={<IconPlus size={16} />}
              onClick={() => {
                setError("");
                setBrandForm(emptyBrand());
              }}
            >
              Add Brand
            </Button>
          )}
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>
          {error}
        </Alert>
      )}

      <Card>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ sm: "center" }}
          px={2}
          pt={1.5}
          pb={1}
          spacing={1.5}
          borderBottom="1px solid #E5EAEF"
        >
          <Tabs
            value={tab}
            onChange={(_, next) => {
              setTab(next);
              setSearch("");
            }}
          >
            <Tab label={`Categories (${categories.length})`} sx={{ fontWeight: 600, textTransform: "none" }} />
            <Tab label={`Brands (${brands.length})`} sx={{ fontWeight: 600, textTransform: "none" }} />
          </Tabs>
          <TextField
            size="small"
            placeholder={tab === 0 ? "Search category or parent..." : "Search brand..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{
              startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} />,
            }}
            sx={{ minWidth: 220 }}
          />
        </Stack>

        {tab === 0 ? (
          <TableContainer sx={{ overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 680 }}>
              <TableHead>
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "#F8FAFC" } }}>
                  <TableCell>Name</TableCell>
                  <TableCell>Parent (Sub-Category Of)</TableCell>
                  <TableCell>Slug</TableCell>
                  <TableCell align="right">Order</TableCell>
                  <TableCell align="right">Products</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredCategories.map((c) => (
                  <TableRow key={c.id} hover>
                    <TableCell sx={{ fontWeight: 600 }}>{c.name}</TableCell>
                    <TableCell>
                      {c.parent_name ? (
                        <Chip size="small" variant="outlined" label={c.parent_name} />
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          Top-level
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ color: "text.secondary" }}>{c.slug}</TableCell>
                    <TableCell align="right">{c.sort_order ?? 0}</TableCell>
                    <TableCell align="right">{c.product_count ?? 0}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={c.is_active ? "Active" : "Inactive"}
                        color={c.is_active ? "success" : "default"}
                      />
                    </TableCell>
                    {canManage && (
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        <Button
                          size="small"
                          onClick={() =>
                            setCatForm({
                              id: c.id,
                              name: c.name,
                              parent: c.parent || "",
                              description: c.description || "",
                              image_url: c.image_url || "",
                              sort_order: c.sort_order ?? 0,
                              is_active: Boolean(c.is_active),
                            })
                          }
                        >
                          Edit
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          startIcon={<IconTrash size={14} />}
                          onClick={() =>
                            setDeleteTarget({ type: "category", id: c.id, name: c.name })
                          }
                        >
                          Delete
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {!filteredCategories.length && (
                  <TableRow>
                    <TableCell colSpan={canManage ? 7 : 6} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        No categories found.
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <TableContainer sx={{ overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 520 }}>
              <TableHead>
                <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "#F8FAFC" } }}>
                  <TableCell>Brand Name</TableCell>
                  <TableCell>Slug</TableCell>
                  <TableCell align="right">Products</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredBrands.map((b) => (
                  <TableRow key={b.id} hover>
                    <TableCell sx={{ fontWeight: 600 }}>{b.name}</TableCell>
                    <TableCell sx={{ color: "text.secondary" }}>{b.slug}</TableCell>
                    <TableCell align="right">{b.product_count ?? 0}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={b.is_active ? "Active" : "Inactive"}
                        color={b.is_active ? "success" : "default"}
                      />
                    </TableCell>
                    {canManage && (
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        <Button
                          size="small"
                          onClick={() =>
                            setBrandForm({
                              id: b.id,
                              name: b.name,
                              is_active: Boolean(b.is_active),
                            })
                          }
                        >
                          Edit
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          startIcon={<IconTrash size={14} />}
                          onClick={() => setDeleteTarget({ type: "brand", id: b.id, name: b.name })}
                        >
                          Delete
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {!filteredBrands.length && (
                  <TableRow>
                    <TableCell colSpan={canManage ? 5 : 4} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        No brands found.
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      {/* Category Create / Edit Dialog */}
      <Dialog open={Boolean(catForm)} onClose={() => !catSaving && setCatForm(null)} fullWidth maxWidth="xs">
        <form onSubmit={saveCategory}>
          <DialogTitle sx={{ fontWeight: 700 }}>
            {catForm?.id ? "Edit Category" : "Add Category / Sub-Category"}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} mt={0.5}>
              <TextField
                label="Category Name"
                size="small"
                fullWidth
                required
                value={catForm?.name || ""}
                onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Circuit Breakers or Miniature CB"
              />
              <TextField
                label="Parent Category (optional)"
                select
                size="small"
                fullWidth
                value={catForm?.parent ?? ""}
                onChange={(e) => setCatForm((f) => ({ ...f, parent: e.target.value }))}
                helperText="Leave empty for a top-level category, or choose a parent to make it a sub-category."
              >
                <MenuItem value="">None (Top-level Category)</MenuItem>
                {categories
                  .filter((c) => c.id !== catForm?.id)
                  .map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.name}
                    </MenuItem>
                  ))}
              </TextField>
              <TextField
                label="Sort Order"
                type="number"
                size="small"
                fullWidth
                value={catForm?.sort_order ?? 0}
                onChange={(e) => setCatForm((f) => ({ ...f, sort_order: e.target.value }))}
              />
              <TextField
                label="Description (optional)"
                size="small"
                fullWidth
                multiline
                minRows={2}
                value={catForm?.description || ""}
                onChange={(e) => setCatForm((f) => ({ ...f, description: e.target.value }))}
              />
              <TextField
                label="Image URL (optional)"
                size="small"
                fullWidth
                value={catForm?.image_url || ""}
                onChange={(e) => setCatForm((f) => ({ ...f, image_url: e.target.value }))}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(catForm?.is_active)}
                    onChange={(e) => setCatForm((f) => ({ ...f, is_active: e.target.checked }))}
                  />
                }
                label="Active (visible in storefront & product forms)"
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setCatForm(null)} disabled={catSaving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={catSaving}>
              {catSaving ? "Saving..." : "Save"}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Brand Create / Edit Dialog */}
      <Dialog open={Boolean(brandForm)} onClose={() => !brandSaving && setBrandForm(null)} fullWidth maxWidth="xs">
        <form onSubmit={saveBrand}>
          <DialogTitle sx={{ fontWeight: 700 }}>
            {brandForm?.id ? "Edit Brand" : "Add Brand"}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} mt={0.5}>
              <TextField
                label="Brand Name"
                size="small"
                fullWidth
                required
                value={brandForm?.name || ""}
                onChange={(e) => setBrandForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Schneider Electric"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(brandForm?.is_active)}
                    onChange={(e) => setBrandForm((f) => ({ ...f, is_active: e.target.checked }))}
                  />
                }
                label="Active (visible in storefront & product forms)"
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setBrandForm(null)} disabled={brandSaving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={brandSaving}>
              {brandSaving ? "Saving..." : "Save"}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Delete {deleteTarget?.name}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to delete this {deleteTarget?.type}? Items linked to existing products
            cannot be deleted — deactivate them instead.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={confirmDelete}>
            Delete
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
