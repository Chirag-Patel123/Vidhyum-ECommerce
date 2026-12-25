import { useCallback, useEffect, useState } from "react";
import { Button, MenuItem, Stack, TextField } from "@mui/material";
import { getApiErrorMessage } from "@/shared/api/client";
import { FormField } from "@/shared/components/FormLayout";
import { catalogApi } from "../api/catalog.api";
import AttributeDialog from "./AttributeDialog";

export default function VariantFields({ form, setForm, onError }) {
  const [families, setFamilies] = useState([]);
  const [attributes, setAttributes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [editingAttribute, setEditingAttribute] = useState(null);
  // Whether the "new variant group" box is open.
  const [adding, setAdding] = useState(null);
  const [text, setText] = useState("");

  const load = useCallback(async () => {
    try {
      const [fams, attrs, cats] = await Promise.all([catalogApi.getFamilies(), catalogApi.getAttributes(), catalogApi.getCategories()]);
      setCategories(cats || []);
      setFamilies(fams || []);
      setAttributes(attrs || []);
    } catch (err) {
      onError(getApiErrorMessage(err, "Could not load variant options."));
    }
  }, [onError]);

  useEffect(() => {
    load();
  }, [load]);

  // Keep only one chosen value per attribute.
  const choose = (attribute, valueId) => {
    const own = attribute.values.map((v) => v.id);
    setForm((f) => {
      const rest = f.attribute_values.filter((id) => !own.includes(id) && id !== valueId);
      return { ...f, attribute_values: valueId ? [...rest, valueId] : rest };
    });
  };

  const open = (key) => {
    setAdding(key);
    setText("");
  };

  const save = async () => {
    const name = text.trim();
    if (!name) return;
    try {
      const family = await catalogApi.createFamily(name);
      setForm((f) => ({ ...f, family: family.id }));
      await load();
      open(null);
    } catch (err) {
      onError(getApiErrorMessage(err, "Could not save. It may already exist."));
    }
  };

  // Enter must save this box only, not submit the whole product form.
  const onKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      open(null);
    }
  };

  const addBox = (placeholder) => (
    <Stack direction="row" spacing={1.5} mt={1}>
      <TextField autoFocus placeholder={placeholder} fullWidth size="small" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} />
      <Button size="small" variant="contained" onClick={save}>Save</Button>
      <Button size="small" onClick={() => open(null)}>Cancel</Button>
    </Stack>
  );

  const category = Number(form.category);
  const chosen = (v) => form.attribute_values.includes(v.id);
  const mapped = attributes.filter((a) => a.is_active && a.categories.includes(category));
  // Category's own attributes; all active ones if it has none. Chosen values always stay visible.
  const visible = attributes.filter(
    (a) => a.values.some(chosen) || (a.is_active && (!mapped.length || mapped.includes(a)))
  );

  const side = { whiteSpace: "nowrap", width: 130, flexShrink: 0 };
  const hint = (value) => <span style={{ opacity: 0.45 }}>{value}</span>;

  return (
    <>
      <FormField label="Variant Group" htmlFor="family">
        <Stack direction="row" spacing={1.5}>
          <TextField
            id="family"
            select
            fullWidth
            size="small"
            value={families.length ? form.family : ""}
            onChange={(e) => setForm((f) => ({ ...f, family: e.target.value }))}
            SelectProps={{ displayEmpty: true, renderValue: (v) => families.find((x) => x.id === v)?.name || hint("None (single product)") }}
          >
            <MenuItem value="">None (single product)</MenuItem>
            {families.map((fam) => <MenuItem key={fam.id} value={fam.id}>{fam.name}</MenuItem>)}
          </TextField>
          <Button variant="outlined" sx={side} onClick={() => open("family")}>New group</Button>
        </Stack>
        {adding === "family" && addBox("e.g. 12V LED Driver Series")}
      </FormField>
      {visible.map((a) => (
        <FormField key={a.id} label={a.name} htmlFor={`attr-${a.id}`}>
          <Stack direction="row" spacing={1.5}>
            <TextField
              id={`attr-${a.id}`}
              select
              fullWidth
              size="small"
              value={a.values.find((v) => form.attribute_values.includes(v.id))?.id || ""}
              onChange={(e) => choose(a, e.target.value)}
              SelectProps={{ displayEmpty: true, renderValue: (id) => a.values.find((v) => v.id === id)?.value || hint(`Select ${a.name}`) }}
            >
              <MenuItem value="">Not set</MenuItem>
              {a.values.filter((v) => v.is_active || chosen(v)).map((v) => <MenuItem key={v.id} value={v.id}>{v.value}</MenuItem>)}
            </TextField>
            <Button variant="outlined" sx={side} onClick={() => setEditingAttribute(a)}>Add value</Button>
          </Stack>
        </FormField>
      ))}
      <FormField label="More Attributes">
        <Button size="small" onClick={() => setEditingAttribute({ categories: mapped.length ? [category] : [] })}>+ New attribute</Button>
      </FormField>
      <AttributeDialog attribute={editingAttribute} categories={categories} onClose={() => setEditingAttribute(null)} onSaved={load} />
    </>
  );
}