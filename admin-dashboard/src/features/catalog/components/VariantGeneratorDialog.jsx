import { useEffect, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { IconTrash } from "@tabler/icons-react";
import { getApiErrorMessage } from "@/shared/api/client";
import { catalogApi } from "../api/catalog.api";

const comboKey = (ids) => [...ids].sort((a, b) => a - b).join("-");

/** Create sibling variants (SKUs) of one product. `product` null = closed. */
export default function VariantGeneratorDialog({ product, products, onClose, onSaved }) {
  const [attributes, setAttributes] = useState([]);
  const [picked, setPicked] = useState({});
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!product) return;
    setPicked({});
    setRows([]);
    setError("");
    catalogApi.getAttributes()
      .then((all) => {
        const active = all.filter((a) => a.is_active);
        const mapped = active.filter((a) => a.categories.includes(product.category));
        setAttributes(mapped.length ? mapped : active);
      })
      .catch((err) => setError(getApiErrorMessage(err, "Could not load attributes.")));
  }, [product]);

  if (!product) return null;

  const valueText = (id) => attributes.flatMap((a) => a.values).find((v) => v.id === id)?.value || "";
  const skuFor = (ids) => [product.sku, ...ids.map(valueText)].join("-").replace(/\s+/g, "").toUpperCase();
  const newRow = (values) => ({ key: `${Date.now()}-${Math.random()}`, values, sku: values.length ? skuFor(values) : "", price: product.price });

  const generate = () => {
    const groups = attributes.map((a) => picked[a.id] || []).filter((g) => g.length);
    if (!groups.length) return setError("Select at least one value.");
    const combos = groups.reduce((acc, group) => acc.flatMap((c) => group.map((id) => [...c, id])), [[]]);
    const existing = new Set(
      products.filter((p) => p.id === product.id || (product.family && p.family === product.family))
        .map((p) => comboKey(p.attribute_values || []))
    );
    rows.forEach((r) => existing.add(comboKey(r.values)));
    const fresh = combos.filter((c) => !existing.has(comboKey(c))).map(newRow);
    setRows([...rows, ...fresh]);
    setError(fresh.length ? "" : "These combinations already exist.");
  };

  const update = (key, patch) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setValue = (row, attribute, id) => {
    const ids = attribute.values.map((v) => v.id);
    update(row.key, { values: [...row.values.filter((v) => !ids.includes(v)), ...(id ? [id] : [])] });
  };

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await catalogApi.createVariants(product.id, rows.map((r) => ({ sku: r.sku.trim(), price: r.price, attribute_values: r.values })));
      await onSaved();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save the variants."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>Variants of {product.name} ({product.sku})</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack direction="row" gap={1} flexWrap="wrap" mb={2}>
          {attributes.map((a) => (
            <TextField key={a.id} select size="small" label={a.name} sx={{ minWidth: 160 }} SelectProps={{ multiple: true }}
              value={picked[a.id] || []} onChange={(e) => setPicked({ ...picked, [a.id]: e.target.value })}>
              {a.values.filter((v) => v.is_active).map((v) => <MenuItem key={v.id} value={v.id}>{v.value}</MenuItem>)}
            </TextField>
          ))}
          <Button variant="outlined" onClick={generate}>Generate</Button>
          <Button onClick={() => setRows([...rows, newRow([])])}>Add Variant Manually</Button>
        </Stack>
        {!rows.length ? (
          <Typography color="text.secondary">No new variants yet.</Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                {attributes.map((a) => <TableCell key={a.id}>{a.name}</TableCell>)}
                <TableCell>SKU</TableCell><TableCell>Price</TableCell><TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key}>
                  {attributes.map((a) => (
                    <TableCell key={a.id}>
                      <TextField select size="small" variant="standard" sx={{ minWidth: 80 }}
                        value={row.values.find((id) => a.values.some((v) => v.id === id)) || ""}
                        onChange={(e) => setValue(row, a, e.target.value)}>
                        <MenuItem value="">-</MenuItem>
                        {a.values.filter((v) => v.is_active).map((v) => <MenuItem key={v.id} value={v.id}>{v.value}</MenuItem>)}
                      </TextField>
                    </TableCell>
                  ))}
                  <TableCell><TextField size="small" value={row.sku} onChange={(e) => update(row.key, { sku: e.target.value })} /></TableCell>
                  <TableCell><TextField size="small" type="number" sx={{ width: 110 }} value={row.price} onChange={(e) => update(row.key, { price: e.target.value })} /></TableCell>
                  <TableCell><IconButton size="small" onClick={() => setRows(rows.filter((r) => r.key !== row.key))}><IconTrash size={16} /></IconButton></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving || !rows.length}>Confirm & Save {rows.length || ""}</Button>
      </DialogActions>
    </Dialog>
  );
}