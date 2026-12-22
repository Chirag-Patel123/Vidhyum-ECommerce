import { useCallback, useEffect, useState } from "react";
import { Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { getApiErrorMessage } from "@/shared/api/client";
import { catalogApi } from "../api/catalog.api";

export default function VariantFields({ form, setForm, onError }) {
  const [families, setFamilies] = useState([]);
  const [attributes, setAttributes] = useState([]);
  // Which "add" box is open: "family", "attribute" or an attribute id.
  const [adding, setAdding] = useState(null);
  const [text, setText] = useState("");

  const load = useCallback(async () => {
    try {
      const [fams, attrs] = await Promise.all([catalogApi.getFamilies(), catalogApi.getAttributes()]);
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
      if (adding === "family") {
        const family = await catalogApi.createFamily(name);
        setForm((f) => ({ ...f, family: family.id }));
        await load();
      } else if (adding === "attribute") {
        await catalogApi.createAttribute(name);
        await load();
      } else {
        const attribute = attributes.find((a) => a.id === adding);
        const value = await catalogApi.createAttributeValue(attribute.id, name);
        await load();
        choose(attribute, value.id);
      }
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

  const addBox = (label) => (
    <Stack direction="row" spacing={1.5}>
      <TextField autoFocus label={label} fullWidth size="small" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} />
      <Button size="small" variant="contained" onClick={save}>Save</Button>
      <Button size="small" onClick={() => open(null)}>Cancel</Button>
    </Stack>
  );

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">Variant (optional)</Typography>
      <Stack direction="row" spacing={1.5}>
        <TextField select label="Variant group" fullWidth size="small" value={families.length ? form.family : ""} onChange={(e) => setForm((f) => ({ ...f, family: e.target.value }))}>
          <MenuItem value="">None (single product)</MenuItem>
          {families.map((fam) => <MenuItem key={fam.id} value={fam.id}>{fam.name}</MenuItem>)}
        </TextField>
        <Button size="small" sx={{ whiteSpace: "nowrap" }} onClick={() => open("family")}>New group</Button>
      </Stack>
      {adding === "family" && addBox("New group name (e.g. C-Curve MCB)")}
      {attributes.map((a) => (
        <Stack key={a.id} spacing={1.5}>
        <Stack direction="row" spacing={1.5}>
          <TextField select label={a.name} fullWidth size="small" value={a.values.find((v) => form.attribute_values.includes(v.id))?.id || ""} onChange={(e) => choose(a, e.target.value)}>
            <MenuItem value="">Not set</MenuItem>
            {a.values.map((v) => <MenuItem key={v.id} value={v.id}>{v.value}</MenuItem>)}
          </TextField>
          <Button size="small" sx={{ whiteSpace: "nowrap" }} onClick={() => open(a.id)}>Add value</Button>
        </Stack>
        {adding === a.id && addBox(`New value for ${a.name}`)}
        </Stack>
      ))}
      <Button size="small" sx={{ alignSelf: "flex-start" }} onClick={() => open("attribute")}>
        New attribute
      </Button>
      {adding === "attribute" && addBox("New attribute name (e.g. Poles)")}
    </Stack>
  );
}