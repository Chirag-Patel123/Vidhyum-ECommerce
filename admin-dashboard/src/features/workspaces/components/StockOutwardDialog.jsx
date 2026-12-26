import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { IconTrash } from "@tabler/icons-react";
import { getApiErrorMessage } from "@/shared/api/client";
import { FormDialog, FormField, FormSection } from "@/shared/components/FormLayout";
import { inventoryApi } from "../api/inventory.api";

const MANUAL_TYPES = {
  manufacturing: "Manufacturing Issue",
  transfer: "Warehouse Transfer",
  supplier_return: "Supplier Return",
  write_off: "Stock Write-off",
};

const ALL_TYPES = {
  customer_order: "Customer Order (Auto)",
  ...MANUAL_TYPES,
};

const newLine = () => ({ product: null, quantity: "" });
const newForm = () => ({
  outward_date: new Date().toLocaleDateString("en-CA"),
  outward_type: "manufacturing",
  warehouse: "",
  destination_warehouse: "",
  reference: "",
  remarks: "",
  lines: [newLine()],
});

export default function StockOutwardDialog({ open, onClose, canManage, onStockChanged }) {
  const [outwards, setOutwards] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [stockLevels, setStockLevels] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [list, whs, prods, levelsRes] = await Promise.all([
        inventoryApi.listOutwards(),
        inventoryApi.listWarehouses(),
        inventoryApi.listProducts(),
        inventoryApi.listStockLevels(),
      ]);
      setOutwards(list || []);
      setWarehouses((whs || []).filter((w) => w.is_active));
      setProducts((prods || []).filter((p) => p.supply_method !== "made_to_order"));
      setStockLevels(levelsRes?.stock_levels || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load stock outward entries."));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError("");
    load();
  }, [open, load]);

  const availableMap = useMemo(() => {
    const map = {};
    for (const sl of stockLevels) {
      map[`${sl.product_id}-${sl.warehouse_id}`] = sl.available_quantity;
    }
    return map;
  }, [stockLevels]);

  const warehouseProducts = useMemo(() => {
    if (!form?.warehouse) return [];
    const whId = Number(form.warehouse);
    return products.filter((p) => (availableMap[`${p.id}-${whId}`] ?? 0) > 0);
  }, [products, form?.warehouse, availableMap]);

  const getAvailable = (productId, warehouseId) => {
    if (!productId || !warehouseId) return null;
    return availableMap[`${productId}-${warehouseId}`] ?? 0;
  };

  const run = async (work) => {
    setSaving(true);
    setError("");
    try {
      await work();
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save outward entry."));
    } finally {
      setSaving(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (form.lines.some((l) => !l.product || Number(l.quantity) < 1)) {
      return setError("Choose a product and enter a quantity of at least 1 in every row.");
    }
    for (const l of form.lines) {
      const avail = getAvailable(l.product, form.warehouse);
      if (avail !== null && Number(l.quantity) > avail) {
        return setError(`Quantity exceeds available stock (${avail}) for the selected warehouse.`);
      }
    }
    return run(async () => {
      await inventoryApi.saveOutward({
        ...form,
        destination_warehouse: form.destination_warehouse || null,
        lines: form.lines.map((l) => ({
          product: l.product,
          quantity: Number(l.quantity),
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
    <TextField
      {...field(name)}
      select
      required
      onChange={(e) => {
        const nextVal = e.target.value;
        setForm((f) => {
          if (name !== "warehouse") {
            return { ...f, [name]: nextVal };
          }
          const nextWhId = Number(nextVal);
          const nextLines = f.lines.map((l) => {
            if (!l.product) return l;
            const avail = availableMap[`${l.product}-${nextWhId}`] ?? 0;
            return avail > 0 ? l : { ...l, product: null, quantity: "" };
          });
          return {
            ...f,
            warehouse: nextVal,
            destination_warehouse:
              String(f.destination_warehouse) === String(nextVal) ? "" : f.destination_warehouse,
            lines: nextLines,
          };
        });
      }}
    >
      {warehouses.map((w) => (
        <MenuItem key={w.id} value={w.id}>
          {w.name}
        </MenuItem>
      ))}
    </TextField>
  );

  const edit = (row) => {
    setError("");
    setForm({
      ...row,
      destination_warehouse: row.destination_warehouse || "",
    });
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
        <DialogTitle sx={{ fontWeight: 700 }}>Stock Outward</DialogTitle>
        <DialogContent dividers>
          <Alert severity="info" sx={{ mb: 2 }}>
            <strong>Customer Order</strong> outward entries are generated automatically when an order is
            dispatched (reserved stock is released and physical stock decreases). Use <strong>New Outward</strong>{" "}
            for Manufacturing Issue, Warehouse Transfer, Supplier Return, or Stock Write-off.
          </Alert>
          {error && !form && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          {canManage && (
            <Button variant="contained" size="small" sx={{ mb: 1.5 }} onClick={() => edit(newForm())}>
              New Outward
            </Button>
          )}
          <Box sx={{ width: "100%", overflowX: "auto" }}>
          <Table size="small" sx={{ minWidth: 640 }}>
            <TableHead>
              <TableRow>
                {["Number", "Date", "Type", "Warehouse", "Reference", "Status", ""].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {outwards.map((row) => (
                <TableRow key={row.id} hover>
                  <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>{row.number}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{row.outward_date}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      variant="outlined"
                      label={ALL_TYPES[row.outward_type] || row.outward_type}
                      color={row.outward_type === "customer_order" ? "primary" : "default"}
                    />
                  </TableCell>
                  <TableCell>
                    {row.warehouse_name}
                    {row.destination_warehouse_name ? ` → ${row.destination_warehouse_name}` : ""}
                  </TableCell>
                  <TableCell>{row.order_number || row.reference || "—"}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={row.status === "draft" ? "Draft" : "Confirmed"}
                      color={row.status === "draft" ? "warning" : "success"}
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                    {row.status === "draft" && canManage && (
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                        <Button size="small" onClick={() => edit(row)}>
                          Edit
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          disabled={saving}
                          onClick={() => setDeleting(row)}
                        >
                          Delete
                        </Button>
                        <Button size="small" variant="outlined" onClick={() => setConfirming(row)}>
                          Confirm
                        </Button>
                      </Stack>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {!outwards.length && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 3 }}>
                    <Typography variant="body2" color="text.secondary">
                      No outward entries yet.
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(confirming)} onClose={() => setConfirming(null)}>
        <DialogTitle>Confirm {confirming?.number}?</DialogTitle>
        <DialogContent>
          {confirming?.lines?.map((l) => (
            <div key={l.product}>
              {l.sku}: -{l.quantity} unit(s)
            </div>
          ))}
          <Typography variant="body2" color="text.secondary" mt={1}>
            Physical stock will decrease and this outward entry cannot be edited afterwards.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={saving}
            onClick={() => {
              const { id } = confirming;
              setConfirming(null);
              run(async () => {
                await inventoryApi.confirmOutward(id);
                onStockChanged?.();
              });
            }}
          >
            Confirm
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Delete {deleting?.number}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to delete this draft outward entry? This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(null)} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={saving}
            onClick={() => {
              const { id } = deleting;
              setDeleting(null);
              run(() => inventoryApi.deleteOutward(id));
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      <FormDialog
        open={Boolean(form)}
        title={form?.number || "New Stock Outward"}
        error={error}
        saving={saving}
        onClose={() => setForm(null)}
        onSubmit={submit}
      >
        <FormSection title="Outward Details">
          <FormField label="Date" required>
            <TextField {...field("outward_date")} type="date" required />
          </FormField>
          <FormField label="Outward Type" required>
            <TextField {...field("outward_type")} select>
              {Object.entries(MANUAL_TYPES).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          </FormField>
          <FormField label="From Warehouse" required>
            {warehouseSelect("warehouse")}
          </FormField>
          {form?.outward_type === "transfer" && (
            <FormField label="To Warehouse" required>
              {warehouseSelect("destination_warehouse")}
            </FormField>
          )}
          <FormField label="Reference">
            <TextField {...field("reference")} placeholder="Production order / transfer / return ref" />
          </FormField>
          <FormField label="Remarks">
            <TextField {...field("remarks")} />
          </FormField>
        </FormSection>
        <FormSection title="Products">
          {form?.lines.map((line, i) => {
            const avail = getAvailable(line.product, form.warehouse);
            return (
              <FormField key={i} label={`Item ${i + 1}`}>
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1}
                  alignItems={{ xs: "stretch", sm: "flex-start" }}
                >
                  <Autocomplete
                    size="small"
                    sx={{ flex: 1, minWidth: 0 }}
                    disabled={!form.warehouse}
                    options={warehouseProducts}
                    noOptionsText={
                      form.warehouse
                        ? "No products with available stock in this warehouse"
                        : "Select a warehouse first"
                    }
                    getOptionLabel={(p) =>
                      `${p.sku} - ${p.name} (Avail: ${availableMap[`${p.id}-${Number(form.warehouse)}`] ?? 0})`
                    }
                    value={warehouseProducts.find((p) => p.id === line.product) || null}
                    onChange={(_, p) => setLine(i, { product: p?.id || null })}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        placeholder={
                          form.warehouse ? "Product / SKU" : "Select a warehouse first"
                        }
                      />
                    )}
                  />
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    <TextField
                      size="small"
                      type="number"
                      label="Qty"
                      required
                      sx={{ width: { xs: "100%", sm: 120 } }}
                      inputProps={{ min: 1, ...(avail !== null ? { max: Math.max(0, avail) } : {}) }}
                      value={line.quantity}
                      onChange={(e) => setLine(i, { quantity: e.target.value })}
                      helperText={avail !== null ? `Avail: ${avail}` : ""}
                    />
                    <IconButton
                      disabled={form.lines.length === 1}
                      sx={{ mt: 0.25 }}
                      onClick={() =>
                        setForm((f) => ({ ...f, lines: f.lines.filter((_, x) => x !== i) }))
                      }
                    >
                      <IconTrash size={18} />
                    </IconButton>
                  </Stack>
                </Stack>
              </FormField>
            );
          })}
          <FormField label="">
            <Button
              size="small"
              onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, newLine()] }))}
            >
              + Add product
            </Button>
          </FormField>
        </FormSection>
      </FormDialog>
    </>
  );
}
