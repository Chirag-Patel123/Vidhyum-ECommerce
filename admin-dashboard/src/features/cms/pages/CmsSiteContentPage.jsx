import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Grid2 as Grid,
  IconButton,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  IconDeviceFloppy,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import { catalogApi } from "@/features/catalog/api/catalog.api";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import { cmsApi } from "../api/cms.api";

const EMPTY_SETTINGS = {
  header_logo_url: "",
  footer_logo_url: "",
  footer_description: "",
  footer_categories_limit: 6,
  quick_links: [],
  contact_email: "",
  contact_phone: "",
  contact_hours: "",
  copyright_text: "",
};

export default function CmsSiteContentPage() {
  const [form, setForm] = useState(EMPTY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await cmsApi.getSiteSettings();
      setForm({
        ...EMPTY_SETTINGS,
        ...data,
        quick_links: Array.isArray(data?.quick_links) ? data.quick_links : [],
      });
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load site content settings."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleUpload = (field) => async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(field);
    setError("");
    try {
      const res = await catalogApi.uploadImage(file);
      if (res?.url) {
        setForm((f) => ({ ...f, [field]: res.url }));
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Image upload failed."));
    } finally {
      setUploadingField("");
      e.target.value = "";
    }
  };

  const updateLink = (idx, key, value) => {
    setForm((f) => ({
      ...f,
      quick_links: f.quick_links.map((l, i) => (i === idx ? { ...l, [key]: value } : l)),
    }));
  };

  const addLink = () => {
    setForm((f) => ({
      ...f,
      quick_links: [...f.quick_links, { label: "", href: "/" }],
    }));
  };

  const removeLink = (idx) => {
    setForm((f) => ({
      ...f,
      quick_links: f.quick_links.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      await cmsApi.saveSiteSettings({
        header_logo_url: form.header_logo_url.trim(),
        footer_logo_url: form.footer_logo_url.trim(),
        footer_description: form.footer_description,
        footer_categories_limit: Number(form.footer_categories_limit || 6),
        quick_links: form.quick_links.filter((l) => l.label.trim() && l.href.trim()),
        contact_email: form.contact_email.trim(),
        contact_phone: form.contact_phone.trim(),
        contact_hours: form.contact_hours.trim(),
        copyright_text: form.copyright_text.trim(),
      });
      setToast({
        open: true,
        message: "Storefront header, footer & contact content saved.",
        severity: "success",
      });
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save site content."));
    } finally {
      setSaving(false);
    }
  };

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
            Header, Footer &amp; Site Content
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Edit your storefront logos, footer description, quick links, contact details, and copyright text centrally.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.25}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconRefresh size={16} />}
            onClick={loadSettings}
            disabled={loading}
          >
            Refresh
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={<IconDeviceFloppy size={16} />}
            onClick={handleSave}
            disabled={saving || loading}
          >
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Box display="flex" justifyContent="center" py={8}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={2.5}>
          {/* Logos */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <DashboardCard title="Logos" subtitle="Leave blank to use the default Vidhyum SVG logo.">
              <Stack spacing={2.5}>
                {[
                  { field: "header_logo_url", label: "Header Logo URL" },
                  { field: "footer_logo_url", label: "Footer Logo URL" },
                ].map(({ field, label }) => (
                  <Box key={field}>
                    <Typography variant="caption" fontWeight={600} color="text.secondary" display="block" mb={0.75}>
                      {label}
                    </Typography>
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <TextField
                        fullWidth
                        size="small"
                        placeholder="/products/logo.png"
                        value={form[field]}
                        onChange={(e) => setForm((f) => ({ ...f, [field]: e.target.value }))}
                      />
                      <Button
                        component="label"
                        variant="outlined"
                        size="small"
                        startIcon={<IconUpload size={16} />}
                        disabled={uploadingField === field}
                        sx={{ whiteSpace: "nowrap" }}
                      >
                        {uploadingField === field ? "Uploading..." : "Upload"}
                        <input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={handleUpload(field)} />
                      </Button>
                      {form[field] && (
                        <Avatar variant="rounded" src={form[field]} sx={{ width: 42, height: 34 }} />
                      )}
                    </Stack>
                  </Box>
                ))}
              </Stack>
            </DashboardCard>
          </Grid>

          {/* Contact */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <DashboardCard title="Contact Information" subtitle="Shown in the Contact column of the footer.">
              <Stack spacing={2}>
                <TextField
                  label="Contact Email"
                  size="small"
                  fullWidth
                  value={form.contact_email}
                  onChange={(e) => setForm((f) => ({ ...f, contact_email: e.target.value }))}
                />
                <TextField
                  label="Contact Phone"
                  size="small"
                  fullWidth
                  value={form.contact_phone}
                  onChange={(e) => setForm((f) => ({ ...f, contact_phone: e.target.value }))}
                />
                <TextField
                  label="Business Hours"
                  size="small"
                  fullWidth
                  value={form.contact_hours}
                  onChange={(e) => setForm((f) => ({ ...f, contact_hours: e.target.value }))}
                />
              </Stack>
            </DashboardCard>
          </Grid>

          {/* Footer About & Copyright */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <DashboardCard title="Footer About & Copyright">
              <Stack spacing={2}>
                <TextField
                  label="About / Description"
                  size="small"
                  fullWidth
                  multiline
                  rows={3}
                  value={form.footer_description}
                  onChange={(e) => setForm((f) => ({ ...f, footer_description: e.target.value }))}
                />
                <TextField
                  label="Categories Shown in Footer"
                  type="number"
                  size="small"
                  inputProps={{ min: 1, max: 20 }}
                  sx={{ width: 220 }}
                  value={form.footer_categories_limit}
                  onChange={(e) => setForm((f) => ({ ...f, footer_categories_limit: e.target.value }))}
                />
                <TextField
                  label="Copyright Text"
                  size="small"
                  fullWidth
                  value={form.copyright_text}
                  onChange={(e) => setForm((f) => ({ ...f, copyright_text: e.target.value }))}
                />
              </Stack>
            </DashboardCard>
          </Grid>

          {/* Quick Links */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <DashboardCard
              title="Footer Quick Links"
              action={
                <Button size="small" variant="outlined" startIcon={<IconPlus size={16} />} onClick={addLink}>
                  Add Link
                </Button>
              }
            >
              <Stack spacing={1.5}>
                {form.quick_links.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No quick links added. Click <strong>Add Link</strong> to create one.
                  </Typography>
                ) : (
                  form.quick_links.map((link, idx) => (
                    <Stack key={idx} direction="row" spacing={1} alignItems="center">
                      <TextField
                        size="small"
                        label="Label"
                        fullWidth
                        value={link.label}
                        onChange={(e) => updateLink(idx, "label", e.target.value)}
                      />
                      <TextField
                        size="small"
                        label="URL"
                        fullWidth
                        value={link.href}
                        onChange={(e) => updateLink(idx, "href", e.target.value)}
                      />
                      <IconButton color="error" size="small" onClick={() => removeLink(idx)}>
                        <IconTrash size={18} />
                      </IconButton>
                    </Stack>
                  ))
                )}
              </Stack>
            </DashboardCard>
          </Grid>
        </Grid>
      )}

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
