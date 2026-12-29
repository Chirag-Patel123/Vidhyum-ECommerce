import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Drawer,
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
  IconCopy,
  IconEdit,
  IconPhoto,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSparkles,
  IconTag,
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
  { value: "sub_banner", label: "Promo Sub-Banner", color: "info" },
  { value: "mid_strip", label: "Mid-Page Promo Strip", color: "success" },
  { value: "popup", label: "Festival Popup", color: "warning" },
];

const STATUS_META = {
  live: { label: "Live", color: "success" },
  scheduled: { label: "Scheduled", color: "info" },
  expired: { label: "Expired", color: "warning" },
  inactive: { label: "Inactive", color: "default" },
};

const FESTIVE_TEMPLATES = [
  {
    key: "christmas",
    label: "Christmas Offer",
    data: {
      title: "Christmas Industrial Mega Sale",
      subtitle: "Celebrate December with flat 15% off on MCBs, Contactors & Switchgear",
      badge_text: "CHRISTMAS OFFER",
      coupon_code: "XMAS15",
      placement: "hero",
      image_url: "/products/christmas-hero-banner.jpg",
      cta_text: "Shop Christmas Deals",
      cta_link: "/products",
      bg_color: "#991B1B",
      text_color: "#FFFFFF",
    },
  },
  {
    key: "diwali",
    label: "Diwali Sale",
    data: {
      title: "Diwali Mega Industrial Sale",
      subtitle: "Up to 25% off on MCBs, RCCBs, and Contactors with GST billing",
      badge_text: "DIWALI OFFER",
      coupon_code: "DIWALI25",
      placement: "hero",
      cta_text: "Shop Diwali Deals",
      cta_link: "/products",
      bg_color: "#B45309",
      text_color: "#FFFFFF",
    },
  },
  {
    key: "newyear",
    label: "New Year Bulk",
    data: {
      title: "New Year Bulk Procurement Offer",
      subtitle: "Extra 10% GST-ready savings on panel builder & contractor orders",
      badge_text: "NEW YEAR 2027",
      coupon_code: "NYBULK10",
      placement: "hero",
      cta_text: "Request Bulk Quote",
      cta_link: "/rfq",
      bg_color: "#1E3A8A",
      text_color: "#FFFFFF",
    },
  },
  {
    key: "monsoon",
    label: "Monsoon Safety",
    data: {
      title: "Monsoon Electrical Safety Drive",
      subtitle: "Upgrade panels with genuine RCCBs & IP65 enclosures",
      badge_text: "SAFETY PICK",
      coupon_code: "SAFE15",
      placement: "sub_banner",
      cta_text: "Explore RCCBs",
      cta_link: "/category/rccb",
      bg_color: "#0F766E",
      text_color: "#FFFFFF",
    },
  },
  {
    key: "clearance",
    label: "Year-End Clearance",
    data: {
      title: "Year-End Stock Clearance",
      subtitle: "Special pricing on ready-stock industrial switchgear — limited units",
      badge_text: "CLEARANCE",
      coupon_code: "CLEAR20",
      placement: "sub_banner",
      cta_text: "View Ready Stock",
      cta_link: "/products",
      bg_color: "#7C3AED",
      text_color: "#FFFFFF",
    },
  },
  {
    key: "republic",
    label: "Republic Day Strip",
    data: {
      title: "Republic Day Special: Free Shipping above ₹5,000",
      subtitle: "Use code at checkout on all genuine electrical components",
      badge_text: "LIMITED TIME",
      coupon_code: "REPUBLIC26",
      placement: "announcement_bar",
      cta_text: "Shop Now",
      cta_link: "/products",
      bg_color: "#1D4ED8",
      text_color: "#FFFFFF",
    },
  },
];

const EMPTY_FORM = {
  title: "",
  subtitle: "",
  badge_text: "",
  coupon_code: "",
  placement: "hero",
  image_url: "",
  mobile_image_url: "",
  media_type: "image",
  animation_style: "none",
  cta_text: "Shop Now",
  cta_link: "/products",
  bg_color: "#6C4CF1",
  text_color: "#FFFFFF",
  start_date: "",
  end_date: "",
  sort_order: 0,
  show_on_all_pages: false,
  target_pages: [],
  is_active: true,
};

function toInputDateTime(iso) {
  if (!iso) return "";
  return String(iso).slice(0, 16);
}

function getEffectiveStatus(item) {
  if (item.effective_status) return item.effective_status;
  if (!item.is_active) return "inactive";
  const now = Date.now();
  if (item.start_date && new Date(item.start_date).getTime() > now) return "scheduled";
  if (item.end_date && new Date(item.end_date).getTime() < now) return "expired";
  return "live";
}

export default function CmsBannersPage() {
  const [banners, setBanners] = useState([]);
  const [categories, setCategories] = useState([]);
  const [placementFilter, setPlacementFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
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
      const [list, cats] = await Promise.all([
        cmsApi.listBanners(),
        catalogApi.getCategories().catch(() => []),
      ]);
      setBanners(list);
      setCategories(Array.isArray(cats) ? cats : []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load CMS banners."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBanners();
  }, [loadBanners]);

  const counts = useMemo(() => {
    const res = { total: banners.length, live: 0, scheduled: 0, expired: 0, inactive: 0 };
    for (const b of banners) {
      const st = getEffectiveStatus(b);
      if (res[st] !== undefined) res[st] += 1;
    }
    return res;
  }, [banners]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return banners.filter((b) => {
      if (placementFilter && b.placement !== placementFilter) return false;
      if (statusFilter && getEffectiveStatus(b) !== statusFilter) return false;
      if (!q) return true;
      return (
        (b.title || "").toLowerCase().includes(q) ||
        (b.subtitle || "").toLowerCase().includes(q) ||
        (b.badge_text || "").toLowerCase().includes(q) ||
        (b.coupon_code || "").toLowerCase().includes(q)
      );
    });
  }, [banners, placementFilter, statusFilter, search]);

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
      badge_text: item.badge_text || "",
      coupon_code: item.coupon_code || "",
      placement: item.placement || "hero",
      image_url: item.image_url || "",
      mobile_image_url: item.mobile_image_url || "",
      media_type: item.media_type || "image",
      animation_style: item.animation_style || "none",
      cta_text: item.cta_text || "",
      cta_link: item.cta_link || "",
      bg_color: item.bg_color || "#6C4CF1",
      text_color: item.text_color || "#FFFFFF",
      start_date: toInputDateTime(item.start_date),
      end_date: toInputDateTime(item.end_date),
      sort_order: item.sort_order ?? 0,
      show_on_all_pages: Boolean(item.show_on_all_pages),
      target_pages: Array.isArray(item.target_pages) ? item.target_pages : [],
      is_active: item.is_active !== false,
    });
  };

  const handleImageUpload = async (fieldName, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setSaveError("");
    try {
      const res = await cmsApi.uploadMedia(file);
      if (res?.url) {
        setForm((f) => ({
          ...f,
          [fieldName]: res.url,
          ...(res.media_type ? { media_type: res.media_type } : {}),
        }));
      }
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Media upload failed."));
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
        badge_text: form.badge_text.trim(),
        coupon_code: form.coupon_code.trim().toUpperCase(),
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
      const updated = await cmsApi.saveBanner({ id: item.id, is_active: !item.is_active });
      setBanners((prev) => prev.map((b) => (b.id === item.id ? { ...b, ...updated } : b)));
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

  const handleDuplicate = async (item) => {
    try {
      await cmsApi.duplicateBanner(item.id);
      setToast({
        open: true,
        message: `Duplicated "${item.title}" as an inactive draft.`,
        severity: "success",
      });
      await loadBanners();
    } catch (err) {
      setToast({
        open: true,
        message: getApiErrorMessage(err, "Could not duplicate banner."),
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

  const quickLinks = useMemo(
    () => [
      { label: "Homepage (/)", value: "/" },
      { label: "All Products (/products)", value: "/products" },
      { label: "Latest Products (/products?sort=latest)", value: "/products?sort=latest" },
      { label: "Popular Products (/products?sort=popular)", value: "/products?sort=popular" },
      { label: "Request Quote / RFQ (/rfq)", value: "/rfq" },
      { label: "Shopping Cart (/cart)", value: "/cart" },
      { label: "Checkout (/checkout)", value: "/checkout" },
      { label: "Wishlist (/wishlist)", value: "/wishlist" },
      { label: "My Account / Track Order (/account)", value: "/account" },
      { label: "Login (/login)", value: "/login" },
      { label: "Sign Up (/signup)", value: "/signup" },
      ...categories.map((c) => ({ label: `Category: ${c.name} (/category/${c.slug})`, value: `/category/${c.slug}` })),
    ],
    [categories]
  );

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
            Banners &amp; Festive Offers
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage festival hoardings, promo sub-banners, coupon codes, announcement strips, and popups live on the Buyer Storefront.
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
            Add Banner / Offer
          </Button>
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {/* Status KPI Strip */}
      <Grid container spacing={2} mb={2.5}>
        {[
          { key: "", label: "Total Campaigns", value: counts.total, color: "text.primary" },
          { key: "live", label: "Live Now", value: counts.live, color: "success.main" },
          { key: "scheduled", label: "Scheduled", value: counts.scheduled, color: "info.main" },
          { key: "expired", label: "Expired", value: counts.expired, color: "warning.main" },
          { key: "inactive", label: "Inactive Drafts", value: counts.inactive, color: "text.secondary" },
        ].map((kpi) => (
          <Grid key={kpi.label} size={{ xs: 6, sm: 4, md: 2.4 }}>
            <Box
              onClick={() => setStatusFilter((prev) => (prev === kpi.key ? "" : kpi.key))}
              sx={{ cursor: "pointer" }}
            >
              <DashboardCard
                title={kpi.label}
                sx={{
                  border: statusFilter === kpi.key && kpi.key ? "1.5px solid #6C4CF1" : undefined,
                }}
              >
                <Typography variant="h4" fontWeight={800} color={kpi.color}>
                  {kpi.value}
                </Typography>
              </DashboardCard>
            </Box>
          </Grid>
        ))}
      </Grid>

      <DashboardCard>
        {/* Placement filters + search */}
        <Stack
          direction={{ xs: "column", md: "row" }}
          justifyContent="space-between"
          alignItems={{ md: "center" }}
          spacing={1.5}
          sx={{ mb: 2 }}
        >
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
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
          <TextField
            size="small"
            placeholder="Search title, badge, coupon..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{
              startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} />,
            }}
            sx={{ minWidth: { xs: "100%", md: 240 } }}
          />
        </Stack>

        {loading ? (
          <Box display="flex" justifyContent="center" py={6}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 820 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Preview</TableCell>
                  <TableCell>Title &amp; Offer</TableCell>
                  <TableCell>Placement</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Schedule</TableCell>
                  <TableCell align="right">Order</TableCell>
                  <TableCell>Active</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 5 }}>
                      <Typography variant="body2" color="text.secondary">
                        No banners match the current filters. Click <strong>Add Banner / Offer</strong> to create one.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((item) => {
                    const meta = placementMeta(item.placement);
                    const effStatus = getEffectiveStatus(item);
                    const sMeta = STATUS_META[effStatus] || STATUS_META.inactive;
                    const scheduleText =
                      item.start_date || item.end_date
                        ? `${item.start_date ? new Date(item.start_date).toLocaleDateString() : "Now"} → ${item.end_date ? new Date(item.end_date).toLocaleDateString() : "Always"}`
                        : "Always on";
                    return (
                      <TableRow key={item.id} hover>
                        <TableCell>
                          {item.image_url ? (
                            <Avatar variant="rounded" src={item.image_url} sx={{ width: 68, height: 38 }} />
                          ) : (
                            <Box
                              sx={{
                                width: 68,
                                height: 38,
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
                          {(item.badge_text || item.coupon_code) && (
                            <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ mt: 0.5 }}>
                              {item.badge_text && (
                                <Chip size="small" label={item.badge_text} color="warning" sx={{ height: 18, fontSize: 10, fontWeight: 700 }} />
                              )}
                              {item.coupon_code && (
                                <Chip
                                  size="small"
                                  icon={<IconTag size={11} />}
                                  label={item.coupon_code}
                                  variant="outlined"
                                  sx={{ height: 18, fontSize: 10, fontWeight: 700, fontFamily: "monospace" }}
                                />
                              )}
                            </Stack>
                          )}
                        </TableCell>
                        <TableCell>
                          <Chip size="small" label={meta.label} color={meta.color} variant="outlined" />
                        </TableCell>
                        <TableCell>
                          <Chip size="small" label={sMeta.label} color={sMeta.color} />
                        </TableCell>
                        <TableCell sx={{ whiteSpace: "nowrap" }}>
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
                          <Tooltip title="Duplicate as Draft">
                            <IconButton size="small" onClick={() => handleDuplicate(item)}>
                              <IconCopy size={17} />
                            </IconButton>
                          </Tooltip>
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
        title={form.id ? "Edit Banner / Offer" : "Add Banner / Offer"}
        subtitle="Active banners within their schedule window appear live on the Buyer Storefront."
        submitLabel={form.id ? "Save Changes" : "Publish Banner"}
        saving={saving}
        error={saveError}
        onClose={() => !saving && setEditing(null)}
        onSubmit={handleSave}
      >
        {/* Quick Festive Templates */}
        {!form.id && (
          <FormSection title="Quick Festive Templates">
            <FormField label="Start from template">
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {FESTIVE_TEMPLATES.map((tpl) => (
                  <Chip
                    key={tpl.key}
                    size="small"
                    icon={<IconSparkles size={13} />}
                    label={tpl.label}
                    clickable
                    variant="outlined"
                    color="primary"
                    onClick={() => setForm((f) => ({ ...f, ...tpl.data }))}
                  />
                ))}
              </Stack>
            </FormField>
          </FormSection>
        )}

        {/* Live Banner Preview */}
        <FormSection title="Live Preview">
          <FormField label="Preview">
            <Box
              sx={{
                position: "relative",
                overflow: "hidden",
                borderRadius: 2,
                bgcolor: form.bg_color || "#6C4CF1",
                color: form.text_color || "#FFFFFF",
                minHeight: form.placement === "announcement_bar" ? 44 : 118,
                p: form.placement === "announcement_bar" ? 1.25 : 2.5,
                display: "flex",
                flexDirection: form.placement === "announcement_bar" ? "row" : "column",
                justifyContent: form.placement === "announcement_bar" ? "center" : "center",
                alignItems: form.placement === "announcement_bar" ? "center" : "flex-start",
                gap: 1,
                border: "1px solid rgba(0,0,0,0.08)",
              }}
            >
              {form.image_url && form.placement !== "announcement_bar" && (
                <Box
                  component="img"
                  src={form.image_url}
                  alt=""
                  sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.45 }}
                />
              )}
              <Box sx={{ position: "relative", zIndex: 1 }}>
                <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                  {form.badge_text && (
                    <Chip
                      size="small"
                      label={form.badge_text}
                      sx={{ bgcolor: "#F59E0B", color: "#111827", fontWeight: 800, height: 20, fontSize: 10 }}
                    />
                  )}
                  <Typography variant={form.placement === "announcement_bar" ? "body2" : "subtitle1"} fontWeight={800}>
                    {form.title || "Your festival banner title"}
                  </Typography>
                  {form.coupon_code && (
                    <Chip
                      size="small"
                      label={`CODE: ${form.coupon_code.toUpperCase()}`}
                      sx={{
                        bgcolor: "rgba(255,255,255,0.22)",
                        color: "inherit",
                        fontWeight: 700,
                        height: 20,
                        fontSize: 10,
                        fontFamily: "monospace",
                        border: "1px dashed rgba(255,255,255,0.6)",
                      }}
                    />
                  )}
                </Stack>
                {form.subtitle && form.placement !== "announcement_bar" && (
                  <Typography variant="caption" sx={{ opacity: 0.92, display: "block", mt: 0.5 }}>
                    {form.subtitle}
                  </Typography>
                )}
                {form.cta_text && form.placement !== "announcement_bar" && (
                  <Box
                    component="span"
                    sx={{
                      display: "inline-block",
                      mt: 1.25,
                      px: 1.75,
                      py: 0.5,
                      borderRadius: 1,
                      bgcolor: "#FFFFFF",
                      color: "#111827",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    {form.cta_text}
                  </Box>
                )}
              </Box>
            </Box>
          </FormField>
        </FormSection>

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
              placeholder="e.g. Up to 25% off bulk orders on MCBs & Contactors"
              value={form.subtitle}
              onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
            />
          </FormField>
          <FormField label="Badge Text" htmlFor="cms-badge">
            <TextField
              id="cms-badge"
              fullWidth
              size="small"
              placeholder="e.g. FESTIVAL OFFER, NEW, CLEARANCE"
              value={form.badge_text}
              onChange={(e) => setForm((f) => ({ ...f, badge_text: e.target.value }))}
            />
          </FormField>
          <FormField label="Coupon / Offer Code" htmlFor="cms-coupon">
            <TextField
              id="cms-coupon"
              fullWidth
              size="small"
              placeholder="e.g. DIWALI25 (shown as copyable pill on storefront)"
              value={form.coupon_code}
              onChange={(e) => setForm((f) => ({ ...f, coupon_code: e.target.value.toUpperCase() }))}
            />
          </FormField>
          <FormField label="Banner Media (Image / GIF / Video)" htmlFor="cms-image">
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} alignItems={{ sm: "center" }}>
              <TextField
                id="cms-image"
                fullWidth
                size="small"
                placeholder="/products/christmas-hero-banner.jpg or .gif / .mp4"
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
                <input
                  type="file"
                  hidden
                  accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
                  onChange={(e) => handleImageUpload("image_url", e)}
                />
              </Button>
            </Stack>
          </FormField>
          <FormField label="Media Type" htmlFor="cms-media-type">
            <TextField
              id="cms-media-type"
              select
              fullWidth
              size="small"
              value={form.media_type || "image"}
              onChange={(e) => setForm((f) => ({ ...f, media_type: e.target.value }))}
            >
              <MenuItem value="image">Image (PNG / JPG / WEBP)</MenuItem>
              <MenuItem value="gif">Animated GIF</MenuItem>
              <MenuItem value="video">Short Video (MP4 / WebM)</MenuItem>
            </TextField>
          </FormField>
          <FormField label="Animation Style" htmlFor="cms-animation">
            <TextField
              id="cms-animation"
              select
              fullWidth
              size="small"
              value={form.animation_style || "none"}
              onChange={(e) => setForm((f) => ({ ...f, animation_style: e.target.value }))}
              helperText="Applies smooth motion to the banner on the Buyer Storefront."
            >
              <MenuItem value="none">None (Static)</MenuItem>
              <MenuItem value="ken_burns">Slow Zoom (Ken Burns)</MenuItem>
              <MenuItem value="fade_slide">Fade &amp; Slide In</MenuItem>
              <MenuItem value="float">Gentle Float</MenuItem>
              <MenuItem value="pulse_glow">Pulse Glow</MenuItem>
            </TextField>
          </FormField>
          <FormField label="CTA Button Text" htmlFor="cms-cta-text">
            <TextField
              id="cms-cta-text"
              fullWidth
              size="small"
              placeholder="e.g. Shop Now, Request Bulk Quote"
              value={form.cta_text}
              onChange={(e) => setForm((f) => ({ ...f, cta_text: e.target.value }))}
            />
          </FormField>
          <FormField label="Pick Target Link" htmlFor="cms-link-picker">
            <TextField
              id="cms-link-picker"
              select
              fullWidth
              size="small"
              value=""
              onChange={(e) => setForm((f) => ({ ...f, cta_link: e.target.value }))}
              SelectProps={{ displayEmpty: true }}
            >
              <MenuItem value="" disabled>
                Choose a category or storefront page...
              </MenuItem>
              {quickLinks.map((ql) => (
                <MenuItem key={ql.value} value={ql.value}>
                  {ql.label}
                </MenuItem>
              ))}
            </TextField>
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
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                id="cms-bg"
                type="color"
                size="small"
                sx={{ width: 90 }}
                value={form.bg_color || "#6C4CF1"}
                onChange={(e) => setForm((f) => ({ ...f, bg_color: e.target.value }))}
              />
              <Typography variant="caption" color="text.secondary">{form.bg_color}</Typography>
            </Stack>
          </FormField>
          <FormField label="Text Color" htmlFor="cms-tc">
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                id="cms-tc"
                type="color"
                size="small"
                sx={{ width: 90 }}
                value={form.text_color || "#FFFFFF"}
                onChange={(e) => setForm((f) => ({ ...f, text_color: e.target.value }))}
              />
              <Typography variant="caption" color="text.secondary">{form.text_color}</Typography>
            </Stack>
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
          <FormField label="Show on Pages" htmlFor="cms-target-pages">
            <TextField
              id="cms-target-pages"
              select
              fullWidth
              size="small"
              value={Array.isArray(form.target_pages) ? form.target_pages : []}
              onChange={(e) => {
                const next = typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value;
                setForm((f) => ({
                  ...f,
                  target_pages: next,
                  show_on_all_pages: next.includes("*"),
                }));
              }}
              helperText="Leave empty for Homepage only. Pick All Pages (*) or specific pages."
              SelectProps={{
                multiple: true,
                displayEmpty: true,
                renderValue: (selected) =>
                  !selected?.length ? (
                    <span style={{ opacity: 0.6 }}>Homepage only (default)</span>
                  ) : (
                    <Stack direction="row" gap={0.5} flexWrap="wrap">
                      {selected.map((val) => (
                        <Chip
                          key={val}
                          size="small"
                          label={val === "*" ? "All Pages" : val}
                        />
                      ))}
                    </Stack>
                  ),
              }}
            >
              <MenuItem value="*">All Pages (*)</MenuItem>
              {quickLinks
                .filter((ql) => !ql.value.includes("?"))
                .map((ql) => (
                  <MenuItem key={ql.value} value={ql.value}>
                    {ql.label}
                  </MenuItem>
                ))}
            </TextField>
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
