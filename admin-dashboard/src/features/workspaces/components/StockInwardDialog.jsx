import { useCallback, useEffect, useState } from "react";
import { Alert, Autocomplete, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField } from "@mui/material";
import { IconTrash } from "@tabler/icons-react";
import { getApiErrorMessage } from "@/shared/api/client";
import { FormDialog, FormField, FormSection } from "@/shared/components/FormLayout";
import { inventoryApi } from "../api/inventory.api";

const TYPES = {
  manufacturing: "Manufacturing Completed",
  purchase: "Supplier Purchase",
  transfer: "Partner Warehouse Receipt",
  return: "Customer Return",
};
const newLine = () => ({ product: null, received: "", rejected: 0 });
const newForm = () => ({
  inward_date: new Date().toLocaleDateString("en-CA"),
  inward_type: "manufacturing", warehouse: "", source_warehouse: "", reference: "", remarks: "",
  lines: [newLine()],
});

export default function StockInwardDialog({ open, onClose, canManage, canConfirm, onStockChanged }) {
  const [inwards, setInwards] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [list, whs, prods] = await Promise.all([inventoryApi.listInwards(), inventoryApi.listWarehouses(), inventoryApi.listProducts()]);
      setInwards(list);
      setWarehouses(whs.filter((w) => w.is_active));
      setProducts(prods.filter((p) => p.supply_method !== "made_to_order"));
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load stock inward."));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError("");
    load();
  }, [open, load]);

  const run = async (work) => {
    setSaving(true);
    setError("");
    try {
      await work();
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save."));
    } finally {
      setSaving(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (form.lines.some((l) => !l.product)) return setError("Choose a product in every row.");
    return run(async () => {
      await inventoryApi.saveInward({
        ...form,
        source_warehouse: form.source_warehouse || null,
        lines: form.lines.map((l) => ({
          product: l.product,
          received: Number(l.received),
          rejected: Number(l.rejected || 0),
          accepted: Number(l.received) - Number(l.rejected || 0),
        })),
      });
      setForm(null);
    });
  };

  const field = (name) => ({
    value: form?.[name] ?? "",
    onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })),
    fullWidth: true,
    size: "small",
  });
  const setLine = (index, patch) =>
    setForm((f) => ({ ...f, lines: f.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) }));
  const warehouseSelect = (name) => (
    <TextField {...field(name)} select required>
      {warehouses.map((w) => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
    </TextField>
  );
  const edit = (row) => {
    setError("");
    setForm({ ...row, source_warehouse: row.source_warehouse || "" });
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
        <DialogTitle sx={{ fontWeight: 700 }}>Stock Inward</DialogTitle>
        <DialogContent dividers>
          {error && !form && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          {canManage && <Button variant="contained" size="small" sx={{ mb: 1 }} onClick={() => edit(newForm())}>New Inward</Button>}
          <Table size="small">
            <TableHead>
              <TableRow>
                {["Number", "Date", "Type", "Warehouse", "Status", ""].map((h) => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}
              </TableRow>
            </TableHead>
            <TableBody>
              {inwards.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.number}</TableCell>
                  <TableCell>{row.inward_date}</TableCell>
                  <TableCell>{TYPES[row.inward_type]}</TableCell>
                  <TableCell>{row.warehouse_name}</TableCell>
                  <TableCell><Chip size="small" label={row.status === "draft" ? "Draft" : "Confirmed"} color={row.status === "draft" ? "warning" : "success"} /></TableCell>
                  <TableCell align="right">
                    {row.status === "draft" && canManage && (
                      <>
                        <Button size="small" onClick={() => edit(row)}>Edit</Button>
                        <Button size="small" color="error" disabled={saving} onClick={() => run(() => inventoryApi.deleteInward(row.id))}>Delete</Button>
                      </>
                    )}
                    {row.status === "draft" && canConfirm && <Button size="small" variant="outlined" onClick={() => setConfirming(row)}>Confirm</Button>}
                  </TableCell>
                </TableRow>
              ))}
              {!inwards.length && <TableRow><TableCell colSpan={6} align="center">No entries yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </DialogContent>
        <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
      </Dialog>

      <Dialog open={Boolean(confirming)} onClose={() => setConfirming(null)}>
        <DialogTitle>Confirm {confirming?.number}?</DialogTitle>
        <DialogContent>
          {confirming?.lines.map((l) => <div key={l.product}>{l.sku}: accepted {l.accepted}, rejected {l.rejected}</div>)}
          <div>Stock will change and the entry cannot be edited.</div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(null)}>Cancel</Button>
          <Button variant="contained" disabled={saving} onClick={() => { const { id } = confirming; setConfirming(null); run(async () => { await inventoryApi.confirmInward(id); onStockChanged(); }); }}>Confirm</Button>
        </DialogActions>
      </Dialog>

      <FormDialog open={Boolean(form)} title={form?.number || "New Stock Inward"} error={error} saving={saving} onClose={() => setForm(null)} onSubmit={submit}>
        <FormSection title="Receipt">
          <FormField label="Date" required><TextField {...field("inward_date")} type="date" required /></FormField>
          <FormField label="Type" required>
            <TextField {...field("inward_type")} select>
              {Object.entries(TYPES).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </TextField>
          </FormField>
          {form?.inward_type === "transfer" && <FormField label="From Warehouse" required>{warehouseSelect("source_warehouse")}</FormField>}
          <FormField label="To Warehouse" required>{warehouseSelect("warehouse")}</FormField>
          <FormField label="Reference"><TextField {...field("reference")} placeholder="PO / production / return number" /></FormField>
          <FormField label="Remarks"><TextField {...field("remarks")} /></FormField>
        </FormSection>
        <FormSection title="Products">
          {form?.lines.map((line, i) => (
            <FormField key={i} label={`Item ${i + 1}`}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Autocomplete size="small" sx={{ flex: 1 }} options={products} getOptionLabel={(p) => `${p.sku} - ${p.name}`}
                  value={products.find((p) => p.id === line.product) || null}
                  onChange={(_, p) => setLine(i, { product: p?.id || null })}
                  renderInput={(params) => <TextField {...params} placeholder="Product / SKU" />} />
                <TextField size="small" type="number" label="Received" required sx={{ width: 100 }} inputProps={{ min: 1 }} value={line.received} onChange={(e) => setLine(i, { received: e.target.value })} />
                <TextField size="small" type="number" label="Rejected" sx={{ width: 100 }} inputProps={{ min: 0, max: line.received || 0 }} value={line.rejected} onChange={(e) => setLine(i, { rejected: e.target.value })}
                  helperText={`Accepted ${Math.max(Number(line.received) - Number(line.rejected), 0)}`} />
                <IconButton disabled={form.lines.length === 1} onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, x) => x !== i) }))}><IconTrash size={18} /></IconButton>
              </Stack>
            </FormField>
          ))}
          <FormField label="">
            <Button size="small" onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, newLine()] }))}>+ Add product</Button>
          </FormField>
        </FormSection>
      </FormDialog>
    </>
  );
}