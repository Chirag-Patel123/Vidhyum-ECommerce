import { Avatar, Button, MenuItem, Stack, TextField } from "@mui/material";
import { IconUpload } from "@tabler/icons-react";
import { FormDialog, FormField, FormSection } from "@/shared/components/FormLayout";
import ProductIdentityFields from "./ProductIdentityFields";
import VariantFields from "./VariantFields";
import { useAuth } from "@/features/auth/context/AuthContext";

export default function ProductFormDialog({
  open, editing, form, setForm, categories, brands, saving, error, onError,
  uploadingImage, onImageUpload, onClose, onSubmit,
}) {
  const { hasPermission } = useAuth();
  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));

  return (
    <FormDialog
      open={open}
      title={editing ? `Edit ${editing.sku}` : "Add New Product"}
      subtitle="Fields marked * are required"
      submitLabel={editing ? "Save Changes" : "Create Product"}
      saving={saving}
      error={error}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <FormSection title="Basic Information">
        <ProductIdentityFields codeLocked={Boolean(editing) && !hasPermission("sku.edit_code")} form={form} setForm={setForm} categories={categories} brands={brands} />
        <FormField label="Description" htmlFor="description">
          <TextField id="description" multiline rows={3} placeholder="e.g. Compact 12V constant-current driver for LED lighting" fullWidth size="small" value={form.description} onChange={set("description")} />
        </FormField>
      </FormSection>

      <FormSection title="Variant (optional)">
        <VariantFields form={form} setForm={setForm} onError={onError} />
      </FormSection>

      <FormSection title="Selling & Supply">
        <FormField label="Status" htmlFor="is_active" required>
          <TextField id="is_active" select fullWidth size="small" value={form.is_active ? "published" : "unpublished"}
            onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === "published" }))}
            helperText="Publishing needs a product image.">
            <MenuItem value="published">Published</MenuItem>
            <MenuItem value="unpublished">Unpublished</MenuItem>
          </TextField>
        </FormField>
        <FormField label="Selling Method" htmlFor="selling_method" required>
          <TextField id="selling_method" select fullWidth size="small" value={form.selling_method}
            onChange={(e) => setForm((f) => ({
              ...f,
              selling_method: e.target.value,
              supply_method: e.target.value === "quotation" ? "made_to_order" : f.supply_method,
            }))}>
            <MenuItem value="direct">Direct Purchase (fixed price)</MenuItem>
            <MenuItem value="quotation">Request Quotation</MenuItem>
          </TextField>
        </FormField>
        <FormField label="Supply Method" htmlFor="supply_method" required>
          <TextField id="supply_method" select fullWidth size="small" value={form.supply_method} onChange={set("supply_method")}
            disabled={form.selling_method === "quotation"}
            helperText={form.supply_method === "made_to_order" ? "Stock must be 0 for Made-to-Order." : ""}>
            <MenuItem value="stocked">Stocked (in warehouse)</MenuItem>
            <MenuItem value="made_to_order">Made-to-Order</MenuItem>
          </TextField>
        </FormField>
      </FormSection>

      <FormSection title="Pricing">
        <FormField label="Selling Price (₹)" htmlFor="price" required>
          <TextField id="price" required type="number" inputProps={{ min: 1, step: "0.01" }} placeholder="e.g. 450" fullWidth size="small" value={form.price} onChange={set("price")} />
        </FormField>
        <FormField label="MRP (₹)" htmlFor="original_price">
          <TextField id="original_price" type="number" inputProps={{ min: 0, step: "0.01" }} placeholder="e.g. 520 (optional)" fullWidth size="small" value={form.original_price} onChange={set("original_price")} />
        </FormField>
      </FormSection>

      <FormSection title="Stock">
        <FormField label="Stock Quantity" htmlFor="stock" required>
          <TextField id="stock" required type="number" inputProps={{ min: 0 }} placeholder="e.g. 25" fullWidth size="small" value={form.stock} onChange={set("stock")} />
        </FormField>
        <FormField label="Reorder Level" htmlFor="reorder_level" required>
          <TextField id="reorder_level" required type="number" inputProps={{ min: 0 }} placeholder="e.g. 10" fullWidth size="small" value={form.reorder_level} onChange={set("reorder_level")} />
        </FormField>
        <FormField label="Unit" htmlFor="unit">
          <TextField id="unit" placeholder="e.g. Nos" fullWidth size="small" value={form.unit} onChange={set("unit")} />
        </FormField>
      </FormSection>

      <FormSection title="Image">
        <FormField label="Product Image" htmlFor="image_url">
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
                <TextField
                  id="image_url"
                  placeholder="e.g. /products/led-driver.png"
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
                    accept="image/png,image/jpeg,image/webp"
                    onChange={onImageUpload}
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
        </FormField>
      </FormSection>

      <FormSection title="Technical Specifications">
        <FormField label="Specifications" htmlFor="specsText">
          <TextField
            id="specsText"
            placeholder={"One per line, e.g.\nVoltage: 12V\nOutput Power: 10W\nMaterial: FR4"}
            multiline
            rows={4}
            fullWidth
            size="small"
            value={form.specsText}
            onChange={set("specsText")}
          />
        </FormField>
      </FormSection>
    </FormDialog>
  );
}