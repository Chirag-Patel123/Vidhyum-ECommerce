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

const TYPES = {
  increase: "Increase Stock",
  decrease: "Decrease Stock",
  good_to_damaged: "Good to Damaged",
  damaged_to_good: "Damaged to Good",
};

const STATUS_META = {
  draft: { label: "Draft", color: "default" },
  pending_approval: { label: "Pending Approval", color: "warning" },
  approved: { label: "Approved", color: "success" },
  rejected: { label: "Rejected", color: "error" },
};

const newLine = () => ({ product: null, actual_qty: "", condition_qty: "", remarks: "" });
const newForm = () => ({
  adjustment_date: new Date().toLocaleDateString("en-CA"),
  warehouse: "",
  adjustment_type: "decrease",
  reason: "",
  remarks: "",
  lines: [newLine()],
});

export default function StockAdjustmentDialog({ open, onClose, canManage, onStockChanged }) {
  const [adjustments, setAdjustments] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [stockLevels, setStockLevels] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(null);
  const [approving, setApproving] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [rejectNote, setRejectNote] = useState("");

  const load = useCallback(async () => {
    try {
      const [list, whs, prods, levelsRes] = await Promise.all([
        inventoryApi.listAdjustments(),
        inventoryApi.listWarehouses(),
        inventoryApi.listProducts(),
        inventoryApi.listStockLevels(),
      ]);
      setAdjustments(list || []);
      setWarehouses((whs || []).filter((w) => w.is_active));
      setProducts((prods || []).filter((p) => p.supply_method !== "made_to_order"));
      setStockLevels(levelsRes?.stock_levels || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load stock adjustments."));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError("");
    load();
  }, [open, load]);

  const stockMap = useMemo(() => {
    const map = {};
    for (const sl of stockLevels) {
      map[`${sl.product_id}-${sl.warehouse_id}`] = sl;
    }
    return map;
  }, [stockLevels]);

  const warehouseProducts = useMemo(() => {
    if (!form?.warehouse) return [];
    const whId = Number(form.warehouse);
    return products.filter((p) => Boolean(stockMap[`${p.id}-${whId}`]));
  }, [products, form?.warehouse, stockMap]);

  const getSl = (productId, warehouseId) => {
    if (!productId || !warehouseId) return null;
    return stockMap[`${productId}-${Number(warehouseId)}`] || null;
  };

  const run = async (work, refreshStock = false) => {
    setSaving(true);
    setError("");
    try {
      await work();
      await load();
      if (refreshStock) onStockChanged?.();
    } catch (err) {
      setError(getApiErrorMessage(err, "Action failed."));
    } finally {
      setSaving(false);
    }
  };

  const isCondition = (type) => type === "good_to_damaged" || type === "damaged_to_good";

  const submitForm = (e) => {
    e.preventDefault();
    if (!form.warehouse) return setError("Select a warehouse.");
    if (!form.reason.trim()) return setError("Adjustment reason is mandatory.");
    if (form.lines.some((l) => !l.product)) return setError("Select a product in every row.");
    const cond = isCondition(form.adjustment_type);
    return run(async () => {
      await inventoryApi.saveAdjustment({
        ...form,
        lines: form.lines.map((l) => ({
          product: l.product,
          actual_qty: cond ? 0 : Number(l.actual_qty || 0),
          condition_qty: cond ? Number(l.condition_qty || 0) : 0,
          remarks: l.remarks || "",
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

  const openEdit = (row) => {
    setError("");
    setForm({
      id: row.id,
      number: row.number,
      adjustment_date: row.adjustment_date,
      warehouse: row.warehouse,
      adjustment_type: row.adjustment_type,
      reason: row.reason || "",
      remarks: row.remarks || "",
      lines: (row.lines || []).map((l) => ({
        product: l.product,
        actual_qty: l.actual_qty,
        condition_qty: l.condition_qty,
        remarks: l.remarks || "",
      })),
    });
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg">
        <DialogTitle sx={{ fontWeight: 700 }}>Stock Adjustments</DialogTitle>
        <DialogContent dividers>
          <Alert severity="info" sx={{ mb: 2 }}>
            Correct physical count discrepancies or convert stock between <strong>Good</strong> and{" "}
            <strong>Damaged</strong>. Inventory updates only after approval; approved/rejected entries are
            permanently preserved.
          </Alert>
          {error && !form && !rejecting && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          {canManage && (
            <Button
              variant="contained"
              size="small"
              sx={{ mb: 1.5 }}
              onClick={() => {
                setError("");
                setForm(newForm());
              }}
            >
              New Adjustment
            </Button>
          )}

          <Box sx={{ width: "100%", overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 780 }}>
              <TableHead>
                <TableRow>
                  {["Number", "Date", "Warehouse", "Type", "Reason", "Items", "Status", ""].map((h) => (
                    <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                      {h}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {adjustments.map((row) => {
                  const meta = STATUS_META[row.status] || { label: row.status, color: "default" };
                  return (
                    <TableRow key={row.id} hover>
                      <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>{row.number}</TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{row.adjustment_date}</TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{row.warehouse_code}</TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{TYPES[row.adjustment_type] || row.adjustment_type}</TableCell>
                      <TableCell>{row.reason}</TableCell>
                      <TableCell>{row.lines?.length || 0} SKU(s)</TableCell>
                      <TableCell>
                        <Chip size="small" label={meta.label} color={meta.color} />
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        {canManage && (
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                            {row.status === "draft" && (
                              <>
                                <Button size="small" onClick={() => openEdit(row)}>Edit</Button>
                                <Button size="small" variant="outlined" onClick={() => run(() => inventoryApi.submitAdjustment(row.id))}>Submit</Button>
                                <Button size="small" color="error" onClick={() => setDeleting(row)}>Delete</Button>
                              </>
                            )}
                            {row.status === "pending_approval" && (
                              <>
                                <Button size="small" variant="contained" onClick={() => setApproving(row)}>Approve</Button>
                                <Button
                                  size="small"
                                  color="error"
                                  onClick={() => {
                                    setError("");
                                    setRejectNote("");
                                    setRejecting(row);
                                  }}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                          </Stack>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!adjustments.length && (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 3 }}>
                      <Typography variant="body2" color="text.secondary">
                        No stock adjustments yet.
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

      <FormDialog
        open={Boolean(form)}
        title={form?.number || "New Stock Adjustment"}
        error={error}
        saving={saving}
        onClose={() => setForm(null)}
        onSubmit={submitForm}
      >
        <FormSection title="Adjustment Details">
          <FormField label="Date" required>
            <TextField {...field("adjustment_date")} type="date" required />
          </FormField>
          <FormField label="Warehouse" required>
            <TextField
              {...field("warehouse")}
              select
              required
              onChange={(e) => {
                const nextWh = e.target.value;
                setForm((f) => ({
                  ...f,
                  warehouse: nextWh,
                  lines: f.lines.map((l) => ({
                    ...l,
                    product: l.product && stockMap[`${l.product}-${Number(nextWh)}`] ? l.product : null,
                  })),
                }));
              }}
            >
              {warehouses.map((w) => (
                <MenuItem key={w.id} value={w.id}>
                  {w.name}
                </MenuItem>
              ))}
            </TextField>
          </FormField>
          <FormField label="Adjustment Type" required>
            <TextField {...field("adjustment_type")} select required>
              {Object.entries(TYPES).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          </FormField>
          <FormField label="Reason" required>
            <TextField {...field("reason")} required placeholder="e.g. Physical counting difference, damaged on inspection" />
          </FormField>
          <FormField label="Remarks">
            <TextField {...field("remarks")} />
          </FormField>
        </FormSection>

        <FormSection title="Products">
          {form?.lines.map((line, i) => {
            const sl = getSl(line.product, form.warehouse);
            const cond = isCondition(form.adjustment_type);
            const diff = !cond && sl && line.actual_qty !== "" ? Number(line.actual_qty) - sl.quantity : null;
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
                    noOptionsText={form.warehouse ? "No stocked products in this warehouse" : "Select a warehouse first"}
                    getOptionLabel={(p) => {
                      const s = stockMap[`${p.id}-${Number(form.warehouse)}`];
                      return `${p.sku} - ${p.name} (Sys: ${s?.quantity ?? 0}, Dmg: ${s?.damaged_quantity ?? 0})`;
                    }}
                    value={warehouseProducts.find((p) => p.id === line.product) || null}
                    onChange={(_, p) => setLine(i, { product: p?.id || null })}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        placeholder={form.warehouse ? "Product / SKU" : "Select a warehouse first"}
                      />
                    )}
                  />
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    {cond ? (
                      <TextField
                        size="small"
                        type="number"
                        label="Qty"
                        required
                        sx={{ width: { xs: "100%", sm: 130 } }}
                        inputProps={{ min: 1 }}
                        value={line.condition_qty}
                        onChange={(e) => setLine(i, { condition_qty: e.target.value })}
                        helperText={
                          sl
                            ? form.adjustment_type === "damaged_to_good"
                              ? `Dmg: ${sl.damaged_quantity}`
                              : `Avail: ${sl.available_quantity}`
                            : ""
                        }
                      />
                    ) : (
                      <TextField
                        size="small"
                        type="number"
                        label="Actual Qty"
                        required
                        sx={{ width: { xs: "100%", sm: 130 } }}
                        inputProps={{ min: 0 }}
                        value={line.actual_qty}
                        onChange={(e) => setLine(i, { actual_qty: e.target.value })}
                        helperText={
                          sl
                            ? `Sys: ${sl.quantity}${diff !== null ? ` (${diff >= 0 ? "+" : ""}${diff})` : ""}`
                            : ""
                        }
                      />
                    )}
                    <IconButton
                      disabled={form.lines.length === 1}
                      sx={{ mt: 0.25 }}
                      onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, x) => x !== i) }))}
                    >
                      <IconTrash size={18} />
                    </IconButton>
                  </Stack>
                </Stack>
              </FormField>
            );
          })}
          <FormField label="">
            <Button size="small" onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, newLine()] }))}>
              + Add SKU
            </Button>
          </FormField>
        </FormSection>
      </FormDialog>

      {/* Approve */}
      <Dialog open={Boolean(approving)} onClose={() => setApproving(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Approve {approving?.number}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Stock will be updated immediately and recorded in Stock Movement History. Approved adjustments
            cannot be edited or deleted.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setApproving(null)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            disabled={saving}
            onClick={() => {
              const { id } = approving;
              setApproving(null);
              run(() => inventoryApi.approveAdjustment(id), true);
            }}
          >
            Approve
          </Button>
        </DialogActions>
      </Dialog>

      {/* Reject */}
      <Dialog open={Boolean(rejecting)} onClose={() => setRejecting(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Reject {rejecting?.number}?</DialogTitle>
        <DialogContent dividers>
          <TextField
            label="Rejection Note (optional)"
            fullWidth
            size="small"
            multiline
            minRows={2}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejecting(null)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            disabled={saving}
            onClick={() => {
              const { id } = rejecting;
              setRejecting(null);
              run(() => inventoryApi.rejectAdjustment(id, rejectNote));
            }}
          >
            Reject
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete */}
      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Delete {deleting?.number}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to delete this draft adjustment? This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(null)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            disabled={saving}
            onClick={() => {
              const { id } = deleting;
              setDeleting(null);
              run(() => inventoryApi.deleteAdjustment(id));
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
