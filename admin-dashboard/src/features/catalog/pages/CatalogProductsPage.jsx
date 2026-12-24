import {
  Alert,
  Avatar,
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
  InputAdornment,
  MenuItem,
  Snackbar,
  Stack,
  Switch,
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
  IconAlertTriangle,
  IconBoxOff,
  IconDownload,
  IconEdit,
  IconPackages,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import { exportToCsv } from "@/shared/utils/exportCsv";
import { catalogApi } from "../api/catalog.api";
import VariantFields from "../components/VariantFields";

const CUSTOM_OPTION = "__custom__";

const EMPTY_FORM = {
  sku: "",
  name: "",
  brand: "",
  category: "",
  family: "",
  attribute_values: [],
  price: "",
  original_price: "",
  unit: "Nos",
  stock: "0",
  reorder_level: "10",
  image_url: "",
  description: "",
  specsText: "",
  is_active: true,
};

export default function CatalogProductsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("sku.manage");

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [customCategory, setCustomCategory] = useState("");
  const [customBrand, setCustomBrand] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [syncingFrappe, setSyncingFrappe] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [prods, cats, brs, sum] = await Promise.all([
        catalogApi.listProducts(),
        catalogApi.getCategories(),
        catalogApi.getBrands(),
        catalogApi.getSummary(),
      ]);
      setProducts(prods || []);
      setCategories(cats || []);
      setBrands(brs || []);
      setSummary(sum || null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load Vidhyum catalog."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (lowStockOnly && !p.is_low_stock) return false;
      if (categoryFilter && String(p.category) !== String(categoryFilter)) return false;
      if (!q) return true;
      return (
        (p.sku || "").toLowerCase().includes(q) ||
        (p.name || "").toLowerCase().includes(q) ||
        (p.brand_name || "").toLowerCase().includes(q) ||
        (p.category_name || "").toLowerCase().includes(q) ||
        (p.family_name || "").toLowerCase().includes(q) ||
        (p.variant_label || "").toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter, lowStockOnly]);

  const openCreate = () => {
    setEditing(null);
    setSaveError("");
    setCustomCategory("");
    setCustomBrand("");
    setForm({
      ...EMPTY_FORM,
      brand: brands[0]?.id || "",
      category: categories[0]?.id || "",
    });
    setDialogOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setSaveError("");
    setCustomCategory("");
    setCustomBrand("");
    setForm({
      sku: p.sku,
      name: p.name,
      brand: p.brand,
      category: p.category,
      family: p.family || "",
      attribute_values: p.attribute_values || [],
      price: String(p.price),
      original_price: p.original_price ? String(p.original_price) : "",
      unit: p.unit || "Nos",
      stock: String(p.stock_quantity ?? 0),
      reorder_level: String(p.reorder_level ?? 10),
      image_url: p.primary_image_url || "",
      description: p.description || "",
      specsText: p.specs && typeof p.specs === "object"
        ? Object.entries(p.specs).map(([k, v]) => `${k}: ${v}`).join("\n")
        : "",
      is_active: Boolean(p.is_active),
    });
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      const imageUrl = (form.image_url || "").trim();
      if (!imageUrl) {
        setSaveError("Product image is required (upload an image or enter an image URL).");
        setSaving(false);
        return;
      }

      const description = (form.description || "").trim();
      if (!description) {
        setSaveError("Product description is required.");
        setSaving(false);
        return;
      }

      const parsedSpecs = {};
      String(form.specsText || "")
        .split("\n")
        .forEach((line) => {
          const idx = line.indexOf(":");
          if (idx > 0) {
            const k = line.slice(0, idx).trim();
            const v = line.slice(idx + 1).trim();
            if (k && v) parsedSpecs[k] = v;
          }
        });
      if (Object.keys(parsedSpecs).length === 0) {
        setSaveError("Please enter at least one technical specification (Key: Value).");
        setSaving(false);
        return;
      }
      let categoryId = form.category;
      if (categoryId === CUSTOM_OPTION) {
        const newCatName = customCategory.trim();
        if (!newCatName) {
          setSaveError("Please enter a new category name.");
          setSaving(false);
          return;
        }
        const existingCat = categories.find(
          (c) => (c.name || "").trim().toLowerCase() === newCatName.toLowerCase()
        );
        if (existingCat) {
          categoryId = existingCat.id;
        } else {
          const createdCat = await catalogApi.createCategory(newCatName);
          categoryId = createdCat.id;
          setCategories((prev) => [...prev, createdCat]);
        }
      }

      let brandId = form.brand;
      if (brandId === CUSTOM_OPTION) {
        const newBrandName = customBrand.trim();
        if (!newBrandName) {
          setSaveError("Please enter a new brand name.");
          setSaving(false);
          return;
        }
        const existingBrand = brands.find(
          (b) => (b.name || "").trim().toLowerCase() === newBrandName.toLowerCase()
        );
        if (existingBrand) {
          brandId = existingBrand.id;
        } else {
          const createdBrand = await catalogApi.createBrand(newBrandName);
          brandId = createdBrand.id;
          setBrands((prev) => [...prev, createdBrand]);
        }
      }

      const payload = {
        sku: form.sku.trim().toUpperCase(),
        name: form.name.trim(),
        brand: Number(brandId),
        category: Number(categoryId),
        family: form.family ? Number(form.family) : null,
        attribute_values: form.attribute_values,
        price: Number(form.price),
        original_price: form.original_price ? Number(form.original_price) : null,
        unit: form.unit || "Nos",
        description,
        specs: parsedSpecs,
        image_url: imageUrl,
        is_active: Boolean(form.is_active),
        set_reorder_level: Number(form.reorder_level || 0),
      };
      if (editing) {
        payload.set_stock = Number(form.stock || 0);
        await catalogApi.updateProduct(editing.id, payload);
        setToast({ open: true, message: `Updated ${payload.sku}.`, severity: "success" });
      } else {
        payload.initial_stock = Number(form.stock || 0);
        await catalogApi.createProduct(payload);
        setToast({ open: true, message: `Created ${payload.sku}.`, severity: "success" });
      }
      setDialogOpen(false);
      await loadAll();
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Failed to save product."));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p) => {
    setDeleteTarget(null);
    try {
      await catalogApi.deleteProduct(p.id);
      setToast({ open: true, message: `Deleted ${p.sku}.`, severity: "info" });
      await loadAll();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Cannot delete product (it may be in an order)."), severity: "error" });
    }
  };

  const handleToggleActive = async (p) => {
    try {
      await catalogApi.toggleActive(p.id);
      await loadAll();
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Could not update product status."), severity: "error" });
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setSaveError("");
    try {
      const res = await catalogApi.uploadImage(file);
      if (res?.url) {
        setForm((prev) => ({ ...prev, image_url: res.url }));
        setToast({ open: true, message: "Image uploaded successfully.", severity: "success" });
      }
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Image upload failed."));
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleSyncFrappe = async () => {
    setSyncingFrappe(true);
    try {
      const res = await catalogApi.syncFrappe();
      const failedCnt = res?.failed?.length || 0;
      setToast({
        open: true,
        message: `Synced locally: ${res.created} created, ${res.updated} updated${failedCnt ? `, ${failedCnt} failed` : ""}.`,
        severity: failedCnt ? "warning" : "success",
      });
    } catch (err) {
      setToast({ open: true, message: getApiErrorMessage(err, "Frappe sync failed."), severity: "error" });
    } finally {
      setSyncingFrappe(false);
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={2} mb={3}>
        <Box>
          <Typography variant="h4" fontWeight={700}>
            Catalog &amp; SKUs
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage Vidhyum products, INR pricing, MRP, stock levels, and low-stock alerts
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {canManage && (
            <Button
              variant="outlined"
              color="secondary"
              size="small"
              startIcon={<IconRefresh size={16} />}
              onClick={handleSyncFrappe}
              disabled={syncingFrappe}
            >
              {syncingFrappe ? "Syncing..." : "Refresh"}
            </Button>
          )}
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconDownload size={16} />}
            disabled={filtered.length === 0}
            onClick={() =>
              exportToCsv("vidhyum_catalog_skus.csv", filtered, [
                { label: "SKU", key: "sku" },
                { label: "Name", key: "name" },
                { label: "Brand", key: "brand_name" },
                { label: "Category", key: "category_name" },
                { label: "Price (INR)", key: "price" },
                { label: "MRP (INR)", key: "original_price" },
                { label: "Stock", key: "stock_quantity" },
                { label: "Reorder Level", key: "reorder_level" },
                { label: "Low Stock", value: (r) => (r.is_low_stock ? "Yes" : "No") },
                { label: "Active", value: (r) => (r.is_active ? "Yes" : "No") },
              ])
            }
          >
            Export CSV
          </Button>
          <Button variant="outlined" size="small" startIcon={<IconRefresh size={16} />} onClick={loadAll} disabled={loading}>
            Refresh
          </Button>
          {canManage && (
            <Button variant="contained" size="small" startIcon={<IconPlus size={16} />} onClick={openCreate}>
              Add Product
            </Button>
          )}
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={3} mb={3}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <DashboardCard title="Total SKUs">
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h3" fontWeight={700}>{summary?.total_products ?? 0}</Typography>
              <IconPackages size={30} color="#5D87FF" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <DashboardCard title="Active Products">
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h3" fontWeight={700} color="success.main">{summary?.active_products ?? 0}</Typography>
              <IconPackages size={30} color="#13DEB9" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <DashboardCard title="Low Stock Alerts">
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h3" fontWeight={700} color="warning.main">{summary?.low_stock_count ?? 0}</Typography>
              <IconAlertTriangle size={30} color="#FFAE1F" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <DashboardCard title="Out of Stock">
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h3" fontWeight={700} color="error.main">{summary?.out_of_stock_count ?? 0}</Typography>
              <IconBoxOff size={30} color="#FA896B" />
            </Stack>
          </DashboardCard>
        </Grid>
      </Grid>

      <DashboardCard
        title="Product Inventory"
        action={
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="center">
            <Chip
              label={`Low Stock Only (${summary?.low_stock_count ?? 0})`}
              color={lowStockOnly ? "warning" : "default"}
              variant={lowStockOnly ? "filled" : "outlined"}
              size="small"
              icon={<IconAlertTriangle size={14} />}
              onClick={() => setLowStockOnly((v) => !v)}
            />
            <TextField
              select
              size="small"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              sx={{ minWidth: 155 }}
            >
              <MenuItem value="">All Categories</MenuItem>
              {categories.map((c) => (
                <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              placeholder="Search SKU or name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              InputProps={{ startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} /> }}
            />
          </Stack>
        }
      >
        {loading ? (
          <Box display="flex" justifyContent="center" py={5}><CircularProgress /></Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>SKU</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Product</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Category / Brand</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Price (₹)</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Stock</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Active</TableCell>
                  {canManage && <TableCell sx={{ fontWeight: 700 }} align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canManage ? 7 : 6} align="center">
                      <Typography variant="body2" color="text.secondary" py={3}>No products match your filters.</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((p) => (
                    <TableRow key={p.id} hover>
                      <TableCell><Typography variant="subtitle2" fontWeight={700}>{p.sku}</Typography></TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1.5} alignItems="center">
                          <Avatar
                            src={p.primary_image_url || undefined}
                            variant="rounded"
                            sx={{
                              width: 46,
                              height: 46,
                              bgcolor: "#F4F6FA",
                              border: "1px solid #E5EAEF",
                              "& img": { objectFit: "contain", p: 0.4 },
                            }}
                          >
                            <IconPackages size={20} color="#5D87FF" />
                          </Avatar>
                          <Box>
                            <Typography variant="body2" fontWeight={600}>{p.name}</Typography>
                            {p.variant_label && (
                              <Typography variant="caption" color="text.secondary" display="block">
                                {p.family_name ? `${p.family_name} · ` : ""}{p.variant_label}
                              </Typography>
                            )}
                          </Box>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" display="block">{p.category_name}</Typography>
                        <Typography variant="caption" color="text.secondary">{p.brand_name}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={700}>₹{Number(p.price).toLocaleString("en-IN")}</Typography>
                        {p.original_price && (
                          <Typography variant="caption" color="text.secondary" sx={{ textDecoration: "line-through" }}>
                            ₹{Number(p.original_price).toLocaleString("en-IN")}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Chip
                          size="small"
                          label={p.stock_quantity === 0 ? "Out of stock" : `${p.stock_quantity} ${p.unit || "Nos"}`}
                          color={p.stock_quantity === 0 ? "error" : p.is_low_stock ? "warning" : "success"}
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell>
                        <Switch size="small" checked={Boolean(p.is_active)} disabled={!canManage} onChange={() => handleToggleActive(p)} />
                      </TableCell>
                      {canManage && (
                        <TableCell align="right">
                          <Tooltip title="Edit Product"><IconButton size="small" onClick={() => openEdit(p)}><IconEdit size={16} /></IconButton></Tooltip>
                          <Tooltip title="Delete Product"><IconButton size="small" color="error" onClick={() => setDeleteTarget(p)}><IconTrash size={16} /></IconButton></Tooltip>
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

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <form onSubmit={handleSave}>
          <DialogTitle>{editing ? `Edit ${editing.sku}` : "Add New Product"}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} mt={1}>
              {saveError && <Alert severity="error">{saveError}</Alert>}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                <TextField label="SKU" required fullWidth size="small" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
                <TextField label="Product Name" required fullWidth size="small" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                {form.category === CUSTOM_OPTION ? (
                  <TextField
                    label="Category"
                    placeholder="Enter new category"
                    required
                    fullWidth
                    size="small"
                    autoFocus
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    slotProps={{
                      input: {
                        endAdornment: (
                          <InputAdornment position="end">
                            <Tooltip title="Back to category list">
                              <IconButton
                                size="small"
                                edge="end"
                                onClick={() => {
                                  setCustomCategory("");
                                  setForm({ ...form, category: categories[0]?.id || "" });
                                }}
                              >
                                <IconX size={16} />
                              </IconButton>
                            </Tooltip>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                ) : (
                  <TextField
                    select
                    label="Category"
                    required
                    fullWidth
                    size="small"
                    value={form.category}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm({ ...form, category: val });
                      if (val !== CUSTOM_OPTION) setCustomCategory("");
                    }}
                  >
                    {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
                    <MenuItem
                      value={CUSTOM_OPTION}
                      sx={{ fontWeight: 600, color: "primary.main", borderTop: "1px solid #E5EAEF", mt: 0.5 }}
                    >
                      New Category
                    </MenuItem>
                  </TextField>
                )}
                {form.brand === CUSTOM_OPTION ? (
                  <TextField
                    label="Brand"
                    placeholder="Enter new brand"
                    required
                    fullWidth
                    size="small"
                    autoFocus
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    slotProps={{
                      input: {
                        endAdornment: (
                          <InputAdornment position="end">
                            <Tooltip title="Back to brand list">
                              <IconButton
                                size="small"
                                edge="end"
                                onClick={() => {
                                  setCustomBrand("");
                                  setForm({ ...form, brand: brands[0]?.id || "" });
                                }}
                              >
                                <IconX size={16} />
                              </IconButton>
                            </Tooltip>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                ) : (
                  <TextField
                    select
                    label="Brand"
                    required
                    fullWidth
                    size="small"
                    value={form.brand}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm({ ...form, brand: val });
                      if (val !== CUSTOM_OPTION) setCustomBrand("");
                    }}
                  >
                    {brands.map((b) => <MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>)}
                    <MenuItem
                      value={CUSTOM_OPTION}
                      sx={{ fontWeight: 600, color: "primary.main", borderTop: "1px solid #E5EAEF", mt: 0.5 }}
                    >
                      New Brand
                    </MenuItem>
                  </TextField>
                )}
              </Stack>
              <VariantFields form={form} setForm={setForm} onError={setSaveError} />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                <TextField label="Selling Price (₹)" type="number" required fullWidth size="small" inputProps={{ min: 1, step: "0.01" }} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
                <TextField label="MRP (₹, optional)" type="number" fullWidth size="small" inputProps={{ min: 0, step: "0.01" }} value={form.original_price} onChange={(e) => setForm({ ...form, original_price: e.target.value })} />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                <TextField label="Stock Quantity" type="number" required fullWidth size="small" inputProps={{ min: 0 }} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
                <TextField label="Reorder Level" type="number" required fullWidth size="small" inputProps={{ min: 0 }} value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} />
                <TextField label="Unit" fullWidth size="small" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
                <TextField
                  label="Image URL (e.g. /products/image.png)"
                  required
                  fullWidth
                  size="small"
                  value={form.image_url}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                />
                <Button
                  component="label"
                  variant="outlined"
                  startIcon={<IconUpload size={16} />}
                  disabled={uploadingImage}
                  sx={{ whiteSpace: "nowrap", textTransform: "none", fontWeight: 600 }}
                >
                  {uploadingImage ? "Uploading..." : "Upload Image"}
                  <input
                    type="file"
                    hidden
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleImageUpload}
                  />
                </Button>
                {form.image_url && (
                  <Avatar
                    variant="rounded"
                    src={form.image_url}
                    alt="Preview"
                    sx={{ width: 42, height: 42, border: "1px solid #E5EAEF", flexShrink: 0 }}
                  />
                )}
              </Stack>
              <TextField label="Description" required multiline rows={2} fullWidth size="small" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              <TextField
                label="Technical Specifications (one per line, Key: Value)"
                required
                placeholder={"Current Rating: 20A\nPoles: 2P\nCurve: C-Curve\nBreaking Capacity: 10kA"}
                multiline
                rows={4}
                fullWidth
                size="small"
                value={form.specsText}
                onChange={(e) => setForm({ ...form, specsText: e.target.value })}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? "Saving..." : editing ? "Save Changes" : "Create Product"}</Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs">
        <DialogTitle>Delete product?</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{deleteTarget?.sku} - {deleteTarget?.name}</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={() => handleDelete(deleteTarget)}>Delete</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={toast.open} autoHideDuration={3000} onClose={() => setToast((t) => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((t) => ({ ...t, open: false }))}>{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}