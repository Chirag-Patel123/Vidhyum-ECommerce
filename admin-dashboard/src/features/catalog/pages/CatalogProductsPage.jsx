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
  IconVersions,
  IconTrash,
  } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import { exportToCsv } from "@/shared/utils/exportCsv";
import { catalogApi } from "../api/catalog.api";
import ProductFormDialog from "../components/ProductFormDialog";
import VariantGeneratorDialog from "../components/VariantGeneratorDialog";
import { EMPTY_FORM } from "../utils/productForm";


export default function CatalogProductsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("sku.manage");

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [variantsOf, setVariantsOf] = useState(null);
  const [stockPopup, setStockPopup] = useState(null); // "low" | "out"

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [prods, cats, brs] = await Promise.all([
        catalogApi.listProducts(),
        catalogApi.getCategories(),
        catalogApi.getBrands(),
      ]);
      setProducts(prods || []);
      setCategories(cats || []);
      setBrands(brs || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load Vidhyum catalog."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Cards and popups follow the selected category.
  const inCategory = products.filter(
    (p) => !categoryFilter || [p.category, ...(p.additional_categories || [])].some((id) => String(id) === String(categoryFilter))
  );
  const lowStock = inCategory.filter((p) => p.is_low_stock);
  const outOfStock = inCategory.filter((p) => p.is_active && p.supply_method === "stocked" && p.available_quantity <= 0);
  const stockPopupRows = stockPopup === "out" ? outOfStock : lowStock;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter && ![p.category, ...(p.additional_categories || [])].some((id) => String(id) === String(categoryFilter))) return false;
      if (typeFilter && p.selling_method !== typeFilter && p.supply_method !== typeFilter) return false;
      if (!q) return true;
      return (
        (p.sku || "").toLowerCase().includes(q) ||
        (p.name || "").toLowerCase().includes(q) ||
        (p.brand_name || "").toLowerCase().includes(q) ||
        (p.product_code || "").toLowerCase().includes(q) ||
        (p.category_name || "").toLowerCase().includes(q) ||
        (p.family_name || "").toLowerCase().includes(q) ||
        (p.variant_label || "").toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter, typeFilter]);

  const openCreate = () => {
    setEditing(null);
    setSaveError("");
    setForm({
      ...EMPTY_FORM,
      category: categories[0]?.id || "",
    });
    setDialogOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setSaveError("");
    setForm({
      product_code: p.product_code,
      sku: p.sku,
      name: p.name,
      brand: p.brand || "",
      additional_categories: p.additional_categories || [],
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
      selling_method: p.selling_method,
      supply_method: p.supply_method,
    });
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      const parsedSpecs = {};
      String(form.specsText || "")
        .split("\n")
        .forEach((line) => {
          const idx = line.indexOf(":");
          if (idx > 0) {
            const k = line.slice(0, idx).trim();
            const v = line.slice(idx + 1).trim();
            if (k) parsedSpecs[k] = v;
          }
        });
      const payload = {
        sku: form.sku.trim().toUpperCase(),
        name: form.name.trim(),
        brand: form.brand ? Number(form.brand) : null,
        additional_categories: form.additional_categories.filter((id) => id !== Number(form.category)),
        ...(form.product_code.trim() && { product_code: form.product_code.trim() }),
        category: Number(form.category),
        family: form.family ? Number(form.family) : null,
        attribute_values: form.attribute_values,
        price: Number(form.price),
        original_price: form.original_price ? Number(form.original_price) : null,
        unit: form.unit || "Nos",
        description: form.description || "",
        specs: parsedSpecs,
        image_url: form.image_url || "",
        is_active: Boolean(form.is_active),
        selling_method: form.selling_method,
        supply_method: form.supply_method,
      };
      if (editing) {
        await catalogApi.updateProduct(editing.id, payload);
        setToast({ open: true, message: `Updated ${payload.sku}.`, severity: "success" });
      } else {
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
              onClick={loadAll}
              disabled={loading}
            >
              Refresh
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
                { label: "Published", value: (r) => (r.is_active ? "Yes" : "No") },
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
              <Typography variant="h3" fontWeight={700}>{inCategory.length}</Typography>
              <IconPackages size={30} color="#5D87FF" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <DashboardCard title="Published Products">
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h3" fontWeight={700} color="success.main">{inCategory.filter((p) => p.is_active).length}</Typography>
              <IconPackages size={30} color="#13DEB9" />
            </Stack>
          </DashboardCard>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Box onClick={() => setStockPopup("low")} sx={{ cursor: "pointer" }} title="Click to see products">
          <DashboardCard title="Low Stock Alerts">
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h3" fontWeight={700} color="warning.main">{lowStock.length}</Typography>
              <IconAlertTriangle size={30} color="#FFAE1F" />
            </Stack>
          </DashboardCard>
          </Box>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Box onClick={() => setStockPopup("out")} sx={{ cursor: "pointer" }} title="Click to see products">
          <DashboardCard title="Out of Stock">
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h3" fontWeight={700} color="error.main">{outOfStock.length}</Typography>
              <IconBoxOff size={30} color="#FA896B" />
            </Stack>
          </DashboardCard>
          </Box>
        </Grid>
      </Grid>

      <DashboardCard
        title="Product Inventory"
        action={
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="center">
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
            <TextField select size="small" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} sx={{ minWidth: 165 }} SelectProps={{ displayEmpty: true }}>
              <MenuItem value="">All Types</MenuItem>
              <MenuItem value="direct">Direct Purchase</MenuItem>
              <MenuItem value="quotation">Request Quotation</MenuItem>
              <MenuItem value="stocked">Stocked</MenuItem>
              <MenuItem value="made_to_order">Made-to-Order</MenuItem>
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
                  <TableCell sx={{ fontWeight: 700 }}>Published</TableCell>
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
                      <TableCell><Typography variant="subtitle2" fontWeight={700}>{p.sku}</Typography><Typography variant="caption" color="text.secondary">{p.product_code}</Typography></TableCell>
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
                        <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                          <Tooltip title="Variants"><IconButton size="small" onClick={() => setVariantsOf(p)}><IconVersions size={16} /></IconButton></Tooltip>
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

      <Dialog open={Boolean(stockPopup)} onClose={() => setStockPopup(null)} fullWidth maxWidth="md">
        <DialogTitle sx={{ fontWeight: 700 }}>
          {stockPopup === "out" ? "Out of Stock" : "Low Stock Alerts"} ({stockPopupRows.length})
        </DialogTitle>
        <DialogContent dividers>
          <TableContainer sx={{ border: 1, borderColor: "divider", borderRadius: 1, maxHeight: 420 }}>
            <Table size="small" stickyHeader sx={{ "& td, & th": { py: 1.25, px: 1.5 }, "& th": { fontWeight: 700, whiteSpace: "nowrap", bgcolor: "grey.100" } }}>
              <TableHead>
                <TableRow>
                  <TableCell>#</TableCell>
                  <TableCell>SKU</TableCell>
                  <TableCell>Product</TableCell>
                  <TableCell align="center">Available</TableCell>
                  <TableCell align="center">Reorder At</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {stockPopupRows.map((p, index) => (
                  <TableRow key={p.id} hover>
                    <TableCell>{index + 1}</TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap", fontWeight: 600 }}>{p.sku}</TableCell>
                    <TableCell>{p.name}</TableCell>
                    <TableCell align="center">
                      <Chip size="small" variant="outlined" label={p.available_quantity} color={p.available_quantity <= 0 ? "error" : "warning"} />
                    </TableCell>
                    <TableCell align="center">{p.reorder_level}</TableCell>
                  </TableRow>
                ))}
                {!stockPopupRows.length && (
                  <TableRow><TableCell colSpan={5} align="center">No products.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStockPopup(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <VariantGeneratorDialog product={variantsOf} products={products} onClose={() => setVariantsOf(null)} onSaved={loadAll} />

      <ProductFormDialog
        open={dialogOpen}
        editing={editing}
        form={form}
        setForm={setForm}
        categories={categories}
        brands={brands}
        saving={saving}
        error={saveError}
        onError={setSaveError}
        uploadingImage={uploadingImage}
        onImageUpload={handleImageUpload}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSave}
      />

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