import { MenuItem, TextField } from "@mui/material";
import { FormField } from "@/shared/components/FormLayout";

const hint = (text) => <span style={{ opacity: 0.45 }}>{text}</span>;

export default function ProductIdentityFields({ codeLocked, form, setForm, categories, brands }) {
  const field = (name) => ({
    id: name,
    value: form[name],
    onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })),
    fullWidth: true,
    size: "small",
  });
  const nameOf = (list, id) => list.find((x) => x.id === id)?.name;

  return (
    <>
      <FormField label="Product Code" htmlFor="product_code">
        <TextField placeholder="e.g. PCB-0050 (leave blank to auto-generate)" {...field("product_code")} disabled={codeLocked} />
      </FormField>
      <FormField label="SKU" htmlFor="sku" required>
        <TextField required placeholder="e.g. SCAD-LED-12V-001" {...field("sku")} />
      </FormField>
      <FormField label="Product Name" htmlFor="name" required>
        <TextField required placeholder="e.g. 12V LED Driver PCB" {...field("name")} />
      </FormField>
      <FormField label="Primary Category" htmlFor="category" required>
        <TextField select required {...field("category")} SelectProps={{ displayEmpty: true, renderValue: (v) => nameOf(categories, v) || hint("Select main category") }}>
          {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
        </TextField>
      </FormField>
      <FormField label="Additional Categories" htmlFor="additional_categories">
        <TextField select {...field("additional_categories")} SelectProps={{ multiple: true, displayEmpty: true, renderValue: (ids) => ids.map((id) => nameOf(categories, id)).join(", ") || hint("Select more categories (optional)") }}>
          {categories.filter((c) => c.id !== form.category).map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
        </TextField>
      </FormField>
      <FormField label="Brand" htmlFor="brand">
        <TextField select {...field("brand")} SelectProps={{ displayEmpty: true, renderValue: (v) => nameOf(brands, v) || hint("Select brand (optional)") }}>
          <MenuItem value="">No brand</MenuItem>
          {brands.map((b) => <MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>)}
        </TextField>
      </FormField>
    </>
  );
}