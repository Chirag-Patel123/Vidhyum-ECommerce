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
  const topCategories = categories.filter((c) => !c.parent);
  const currentCat = categories.find((c) => c.id === form.category);
  const selectedParentId = currentCat ? (currentCat.parent || currentCat.id) : "";
  const selectedSubId = currentCat && currentCat.parent ? currentCat.id : "";
  const subCategories = selectedParentId
    ? categories.filter((c) => c.parent === selectedParentId)
    : [];
  const nameOf = (list, id) => list.find((x) => x.id === id)?.name || "";

  const handleParentChange = (nextParentId) => {
    setForm((f) => ({
      ...f,
      category: nextParentId,
      additional_categories: (f.additional_categories || []).filter((id) => id !== nextParentId),
    }));
  };

  const handleSubChange = (nextSubId) => {
    setForm((f) => ({
      ...f,
      category: nextSubId || selectedParentId,
    }));
  };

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
        <TextField
          id="category"
          select
          required
          fullWidth
          size="small"
          value={selectedParentId}
          onChange={(e) => handleParentChange(e.target.value)}
          SelectProps={{
            displayEmpty: true,
            renderValue: (v) => nameOf(topCategories, v) || hint("Select primary category"),
          }}
        >
          {topCategories.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.name}
            </MenuItem>
          ))}
        </TextField>
      </FormField>
      <FormField label="Sub-Category" htmlFor="sub_category">
        <TextField
          id="sub_category"
          select
          fullWidth
          size="small"
          disabled={!selectedParentId}
          value={selectedSubId}
          onChange={(e) => handleSubChange(e.target.value)}
          SelectProps={{
            displayEmpty: true,
            renderValue: (v) =>
              nameOf(subCategories, v) ||
              hint(
                !selectedParentId
                  ? "Select primary category first"
                  : subCategories.length === 0
                  ? "No sub-categories for this category"
                  : "Select sub-category (optional)"
              ),
          }}
        >
          <MenuItem value="">None (use primary category directly)</MenuItem>
          {subCategories.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.name}
            </MenuItem>
          ))}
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