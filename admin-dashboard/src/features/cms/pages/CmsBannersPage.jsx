import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Drawer,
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
  IconEdit,
  IconPhoto,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import { catalogApi } from "@/features/catalog/api/catalog.api";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import { FormDialog, FormField, FormSection } from "@/shared/components/FormLayout";
import { cmsApi } from "../api/cms.api";

const PLACEMENTS = [
  { value: "announcement_bar", label: "Announcement Bar", color: "primary" },
  { value: "hero", label: "Hero Banner", color: "secondary" },
  { value: "mid_strip", label: "Mid-Page Promo Strip", color: "info" },
  { value: "popup", label: "Festival Popup", color: "warning" },
];

const EMPTY_FORM = {
  title: "",
  subtitle: "",
  placement: "hero",
  image_url: "",
  mobile_image_url: "",
  cta_text: "Shop Now",
  cta_link: "/products",
  bg_color: "#6C4CF1",
  text_color: "#FFFFFF",
  start_date: "",
  end_date: "",
  sort_order: 0,
  is_active: true,
};

function toInputDateTime(iso) {
  if (!iso) return "";
  return String(iso).slice(0, 16);
}

export default function CmsBannersPage() {
  const [banners, setBanners] = useState([]);
  const [placementFilter, setPlacementFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saveError, setSaveError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadBanners = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await cmsApi.listBanners();
      setBanners(list);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load CMS banners."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBanners();
  }, [loadBanners]);

  const filtered = useMemo(() => {
    if (!placementFilter) return banners;
    return banners.filter((b) => b.placement === placementFilter);
  }, [banners, placementFilter]);

  const openCreate = () => {
    setSaveError("");
    setEditing({});
    setForm({ ...EMPTY_FORM, placement: placementFilter || "hero" });
  };

  const openEdit = (item) => {
    setSaveError("");
    setEditing(item);
    setForm({
      id: item.id,
      title: item.title || "",
      subtitle: item.subtitle || "",
      placement: item.placement || "hero",
      image_url: item.image_url || "",
      mobile_image_url: item.mobile_image_url || "",
      cta_text: item.cta_text || "",
      cta_link: item.cta_link || "",
      bg_color: item.bg_color || "#6C4CF1",
      text_color: item.text_color || "#FFFFFF",
      start_date: toInputDateTime(item.start_date),
      end_date: toInputDateTime(item.end_date),
      sort_order: item.sort_order ?? 0,
      is_active: item.is_active !== false,
    });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setSaveError("");
    try {
      const res = await catalogApi.uploadImage(file);
      if (res?.url) {
        setForm((f) => ({ ...f, image_url: res.url }));
      }
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Image upload failed."));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setSaveError("Title is required.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      await cmsApi.saveBanner({
        ...form,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        sort_order: Number(form.sort_order || 0),
        start_date: form.start_date ? new Date(form.start_date).toISOString() : null,
        end_date: form.end_date ? new Date(form.end_date).toISOString() : null,
      });
      setToast({
        open: true,
        message: `${form.id ? "Updated" : "Created"} banner "${form.title.trim()}".`,
        severity: "success",
      });
      setEditing(null);
      await loadBanners();
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Could not save banner."));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item) => {
    try {
      await cmsApi.saveBanner({ id: item.id, is_active: !item.is_active });
      setBanners((prev) =>
        prev.map((b) => (b.id === item.id ? { ...b, is_active: !b.is_active } : b))
      );
      setToast({
        open: true,
        message: `"${item.title}" is now ${!item.is_active ? "Active" : "Inactive"}.`,
        severity: "success",
      });
    } catch (err) {
      setToast({
        open: true,
        message: getApiErrorMessage(err, "Could not update status."),
        severity: "error",
      });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await cmsApi.deleteBanner(deleteTarget.id);
      setToast({ open: true, message: `Deleted "${deleteTarget.title}".`, severity: "success" });
      setDeleteTarget(null);
      await loadBanners();
    } catch (err) {
      setToast({
        open: true,
        message: getApiErrorMessage(err, "Could not delete banner."),
        severity: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  const placementMeta = (val) => PLACEMENTS.find((p) => p.value === val) || { label: val, color: "default" };

  return (
    <Box>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "flex-start", sm: "center" }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h4" fontWeight={800}>
            Banners &amp; Ads
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage festival hoardings, announcement bars, hero carousels, and promos shown on the Buyer Storefront.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.25}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconRefresh size={16} />}
            onClick={loadBanners}
            disabled={loading}
          >
            Refresh
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={<IconPlus size={16} />}
            onClick={openCreate}
          >
            Add Banner
          </Button>
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <DashboardCard>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
          <Chip
            label={`All (${banners.length})`}
            size="small"
            clickable
            color={!placementFilter ? "primary" : "default"}
            variant={!placementFilter ? "filled" : "outlined"}
            onClick={() => setPlacementFilter("")}
          />
          {PLACEMENTS.map((p) => {
            const count = banners.filter((b) => b.placement === p.value).length;
            return (
              <Chip
                key={p.value}
                label={`${p.label} (${count})`}
                size="small"
                clickable
                color={placementFilter === p.value ? "primary" : "default"}
                variant={placementFilter === p.value ? "filled" : "outlined"}
                onClick={() => setPlacementFilter(p.value)}
              />
            );
          })}
        </Stack>

        {loading ? (
          <Box display="flex" justifyContent="center" py={6}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Preview</TableCell>
                  <TableCell>Title</TableCell>
                  <TableCell>Placement</TableCell>
                  <TableCell>Schedule</TableCell>
                  <TableCell align="right">Order</TableCell>
                  <TableCell>Active</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 5 }}>
                      <Typography variant="body2" color="text.secondary">
                        No banners created yet. Click <strong>Add Banner</strong> to publish your first festival hoarding or offer strip.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((item) => {
                    const meta = placementMeta(item.placement);
                    const scheduleText =
                      item.start_date || item.end_date
                        ? `${item.start_date ? new Date(item.start_date).toLocaleDateString() : "Now"} → ${item.end_date ? new Date(item.end_date).toLocaleDateString() : "Always"}`
                        : "Always on";
                    return (
                      <TableRow key={item.id} hover>
                        <TableCell>
                          {item.image_url ? (
                            <Avatar variant="rounded" src={item.image_url} sx={{ width: 64, height: 36 }} />
                          ) : (
                            <Box
                              sx={{
                                width: 64,
                                height: 36,
                                borderRadius: 1,
                                bgcolor: item.bg_color || "#6C4CF1",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: item.text_color || "#FFFFFF",
                              }}
                            >
                              <IconPhoto size={16} />
                            </Box>
                          )}
                        </TableCell>
                        <TableCell>
                          <Typography variant="subtitle2" fontWeight={700}>
                            {item.title}
                          </Typography>
                          {item.subtitle && (
                            <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: 260, display: "block" }}>
                              {item.subtitle}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Chip size="small" label={meta.label} color={meta.color} variant="outlined" />
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" color="text.secondary">
                            {scheduleText}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">{item.sort_order ?? 0}</TableCell>
                        <TableCell>
                          <Switch
                            size="small"
                            checked={Boolean(item.is_active)}
                            onChange={() => handleToggle(item)}
                          />
                        </TableCell>
                        <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                          <Tooltip title="Edit">
                            <IconButton size="small" onClick={() => openEdit(item)}>
                              <IconEdit size={18} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete">
                            <IconButton size="small" color="error" onClick={() => setDeleteTarget(item)}>
                              <IconTrash size={18} />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DashboardCard>

      <FormDialog
        open={Boolean(editing)}
        title={form.id ? "Edit Banner" : "Add Banner"}
        subtitle="Active banners within their schedule window appear live on the Buyer Storefront."
        submitLabel={form.id ? "Save Changes" : "Publish Banner"}
        saving={saving}
        error={saveError}
        onClose={() => !saving && setEditing(null)}
        onSubmit={handleSave}
      >
        <FormSection title="Content & Placement">
          <FormField label="Placement" htmlFor="cms-placement" required>
            <TextField
              id="cms-placement"
              select
              fullWidth
              size="small"
              value={form.placement}
              onChange={(e) => setForm((f) => ({ ...f, placement: e.target.value }))}
            >
              {PLACEMENTS.map((p) => (
                <MenuItem key={p.value} value={p.value}>
                  {p.label}
                </MenuItem>
              ))}
            </TextField>
          </FormField>
          <FormField label="Title" htmlFor="cms-title" required>
            <TextField
              id="cms-title"
              autoFocus
              required
              fullWidth
              size="small"
              placeholder="e.g. Diwali Industrial Sale 2026"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </FormField>
          <FormField label="Subtitle" htmlFor="cms-subtitle">
            <TextField
              id="cms-subtitle"
              fullWidth
              size="small"
              multiline
              rows={2}
              placeholder="e.g. Up to 15% off bulk orders on MCBs & Contactors"
              value={form.subtitle}
              onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
            />
          </FormField>
          <FormField label="Banner Image" htmlFor="cms-image">
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} alignItems={{ sm: "center" }}>
              <TextField
                id="cms-image"
                fullWidth
                size="small"
                placeholder="/products/festival-banner.png"
                value={form.image_url}
                onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
              />
              <Button
                component="label"
                variant="outlined"
                startIcon={<IconUpload size={16} />}
                disabled={uploading}
                sx={{ whiteSpace: "nowrap" }}
              >
                {uploading ? "Uploading..." : "Upload"}
                <input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload} />
              </Button>
            </Stack>
          </FormField>
          <FormField label="CTA Button Text" htmlFor="cms-cta-text">
            <TextField
              id="cms-cta-text"
              fullWidth
              size="small"
              placeholder="e.g. Shop Now"
              value={form.cta_text}
              onChange={(e) => setForm((f) => ({ ...f, cta_text: e.target.value }))}
            />
          </FormField>
          <FormField label="CTA Link" htmlFor="cms-cta-link">
            <TextField
              id="cms-cta-link"
              fullWidth
              size="small"
              placeholder="e.g. /category/mcb or /rfq"
              value={form.cta_link}
              onChange={(e) => setForm((f) => ({ ...f, cta_link: e.target.value }))}
            />
          </FormField>
        </FormSection>

        <FormSection title="Styling & Schedule">
          <FormField label="Background Color" htmlFor="cms-bg">
            <TextField
              id="cms-bg"
              type="color"
              size="small"
              sx={{ width: 90 }}
              value={form.bg_color || "#6C4CF1"}
              onChange={(e) => setForm((f) => ({ ...f, bg_color: e.target.value }))}
            />
          </FormField>
          <FormField label="Text Color" htmlFor="cms-tc">
            <TextField
              id="cms-tc"
              type="color"
              size="small"
              sx={{ width: 90 }}
              value={form.text_color || "#FFFFFF"}
              onChange={(e) => setForm((f) => ({ ...f, text_color: e.target.value }))}
            />
          </FormField>
          <FormField label="Start Date (optional)" htmlFor="cms-start">
            <TextField
              id="cms-start"
              type="datetime-local"
              fullWidth
              size="small"
              value={form.start_date}
              onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))}
            />
          </FormField>
          <FormField label="End Date (optional)" htmlFor="cms-end">
            <TextField
              id="cms-end"
              type="datetime-local"
              fullWidth
              size="small"
              value={form.end_date}
              onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value }))}
            />
          </FormField>
          <FormField label="Sort Order" htmlFor="cms-sort">
            <TextField
              id="cms-sort"
              type="number"
              inputProps={{ min: 0 }}
              size="small"
              sx={{ width: 120 }}
              value={form.sort_order}
              onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))}
            />
          </FormField>
          <FormField label="Active">
            <Switch
              checked={Boolean(form.is_active)}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
          </FormField>
        </FormSection>
      </FormDialog>

      <Drawer
        anchor="right"
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 420 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem" }}>
          Delete Banner
        </Box>
        <Box sx={{ p: 3, flexGrow: 1 }}>
          <Typography variant="body2">
            Are you sure you want to delete <strong>{deleteTarget?.title}</strong>? It will be removed from the Buyer Storefront immediately.
          </Typography>
        </Box>
        <Stack
          direction="row"
          spacing={1.5}
          justifyContent="flex-end"
          sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default" }}
        >
          <Button variant="outlined" onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={deleting}>
            {deleting ? "Deleting..." : "Delete"}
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
