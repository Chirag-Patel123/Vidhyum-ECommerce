import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Switch, Table, TableBody, TableCell, TableHead, TableRow, TextField } from "@mui/material";
import { getApiErrorMessage } from "@/shared/api/client";
import { FormDialog, FormField, FormSection } from "@/shared/components/FormLayout";
import { inventoryApi } from "../api/inventory.api";

const EMPTY = { name: "", code: "", warehouse_type: "own", address: "", is_active: true };

/** Warehouse list popup, plus the add / edit form. */
export default function WarehousesCard({ canManage, listOpen, onCloseList, addOpen, onCloseAdd, onSaved }) {
  const [warehouses, setWarehouses] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setWarehouses(await inventoryApi.listWarehouses());
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load warehouses."));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const field = (name) => ({
    value: form?.[name] ?? "",
    onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })),
    fullWidth: true,
    size: "small",
  });

  useEffect(() => {
    if (!addOpen) return;
    setError("");
    setForm(EMPTY);
  }, [addOpen]);

  const closeForm = () => {
    setForm(null);
    onCloseAdd();
  };

  const open = (next) => {
    setError("");
    setForm(next);
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await inventoryApi.saveWarehouse(form);
      closeForm();
      await load();
      onSaved();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save the warehouse."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open={listOpen} onClose={onCloseList} fullWidth maxWidth="md">
        <DialogTitle sx={{ fontWeight: 700 }}>Warehouses</DialogTitle>
        <DialogContent dividers>
      {error && !form && <Alert severity="error">{error}</Alert>}
      <Table size="small">
        <TableHead>
          <TableRow>
            {["Name", "Code", "Type", "Status", ""].map((h) => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {warehouses.map((w) => (
            <TableRow key={w.id} hover>
              <TableCell>{w.name}</TableCell>
              <TableCell>{w.code}</TableCell>
              <TableCell>{w.warehouse_type === "partner" ? "Partner" : "SCAD"}</TableCell>
              <TableCell><Chip size="small" label={w.is_active ? "Active" : "Inactive"} color={w.is_active ? "success" : "default"} /></TableCell>
              <TableCell align="right">{canManage && <Button size="small" onClick={() => open(w)}>Edit</Button>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCloseList}>Close</Button>
        </DialogActions>
      </Dialog>

      <FormDialog open={Boolean(form)} title={form?.id ? "Edit Warehouse" : "Add Warehouse"} error={error} saving={saving} onClose={closeForm} onSubmit={submit}>
        <FormSection title="Warehouse">
          <FormField label="Name" required><TextField {...field("name")} required placeholder="SCAD Main Warehouse" /></FormField>
          <FormField label="Code" required><TextField {...field("code")} required disabled={Boolean(form?.id)} placeholder="e.g. PUNE1" /></FormField>
          <FormField label="Type" required>
            <TextField {...field("warehouse_type")} select>
              <MenuItem value="own">SCAD Warehouse</MenuItem>
              <MenuItem value="partner">Partner Warehouse</MenuItem>
            </TextField>
          </FormField>
          <FormField label="Address"><TextField {...field("address")} multiline minRows={2} /></FormField>
          <FormField label="Active">
            <Switch checked={Boolean(form?.is_active)} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} />
          </FormField>
        </FormSection>
      </FormDialog>
    </>
  );
}