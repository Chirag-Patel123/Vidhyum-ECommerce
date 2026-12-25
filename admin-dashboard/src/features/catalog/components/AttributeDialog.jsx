import { useEffect, useState } from "react";
import { Button, Chip, IconButton, MenuItem, Stack, Switch, TextField, Tooltip } from "@mui/material";
import { IconTrash } from "@tabler/icons-react";
import { getApiErrorMessage } from "@/shared/api/client";
import { FormDialog, FormField, FormSection } from "@/shared/components/FormLayout";
import { catalogApi } from "../api/catalog.api";

const EMPTY = { name: "", is_active: true, sort_order: 0, categories: [], values: [] };
const newRow = () => ({ value: "", is_active: true });

/** Popup to add or edit one attribute with its values. `attribute` null = closed. */
export default function AttributeDialog({ attribute, categories, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!attribute) return;
    const next = { ...EMPTY, ...attribute };
    if (!next.values.length) next.values = [newRow()];
    setForm(next);
    setError("");
  }, [attribute]);

  const setRow = (index, patch) =>
    setForm((f) => ({ ...f, values: f.values.map((v, i) => (i === index ? { ...v, ...patch } : v)) }));

  const submit = async (e) => {
    e.preventDefault();
    // The popup can sit inside the product form, which must not submit too.
    e.stopPropagation();
    setSaving(true);
    setError("");
    try {
      const saved = await catalogApi.saveAttribute({
        ...form,
        name: form.name.trim(),
        sort_order: Number(form.sort_order || 0),
        values: form.values.filter((v) => v.value.trim()).map((v) => ({ ...v, value: v.value.trim() })),
      });
      await onSaved(saved);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save the attribute."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={Boolean(attribute)} title={form.id ? "Edit Attribute" : "Add Attribute"} error={error} saving={saving} onClose={onClose} onSubmit={submit}>
      <FormSection title="Attribute">
        <FormField label="Name" htmlFor="attr-name" required>
          <TextField id="attr-name" autoFocus required fullWidth size="small" placeholder="e.g. Voltage" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </FormField>
        <FormField label="Categories" htmlFor="attr-categories">
          <TextField id="attr-categories" select fullWidth size="small" value={form.categories}
            onChange={(e) => setForm((f) => ({ ...f, categories: e.target.value }))}
            helperText="Shown in the product form for these primary categories."
            SelectProps={{
              multiple: true,
              renderValue: (ids) => (
                <Stack direction="row" gap={0.5} flexWrap="wrap">
                  {ids.map((id) => <Chip key={id} size="small" label={categories.find((c) => c.id === id)?.name} />)}
                </Stack>
              ),
            }}>
            {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
          </TextField>
        </FormField>
        <FormField label="Sort Order" htmlFor="attr-sort">
          <TextField id="attr-sort" type="number" inputProps={{ min: 0 }} fullWidth size="small" value={form.sort_order} onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))} />
        </FormField>
        <FormField label="Active">
          <Switch checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} />
        </FormField>
      </FormSection>

      <FormSection title="Values">
        {form.values.map((row, i) => (
          <FormField key={row.id || `new-${i}`} label={`Value ${i + 1}`}>
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField fullWidth size="small" placeholder="e.g. 12V" value={row.value} onChange={(e) => setRow(i, { value: e.target.value })} />
              <Tooltip title="Active">
                <Switch checked={row.is_active} onChange={(e) => setRow(i, { is_active: e.target.checked })} />
              </Tooltip>
              <Tooltip title="Remove (a value in use is only made inactive)">
                <IconButton onClick={() => setForm((f) => ({ ...f, values: f.values.filter((_, x) => x !== i) }))}><IconTrash size={18} /></IconButton>
              </Tooltip>
            </Stack>
          </FormField>
        ))}
        <FormField label="">
          <Button size="small" onClick={() => setForm((f) => ({ ...f, values: [...f.values, newRow()] }))}>+ Add value</Button>
        </FormField>
      </FormSection>
    </FormDialog>
  );
}