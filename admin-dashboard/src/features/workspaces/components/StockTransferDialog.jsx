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

const STATUS_META = {
  requested: { label: "Requested", color: "default" },
  approved: { label: "Approved", color: "info" },
  in_transit: { label: "In Transit", color: "warning" },
  received: { label: "Discrepancy", color: "error" },
  completed: { label: "Completed", color: "success" },
  cancelled: { label: "Cancelled", color: "default" },
};

const newLine = () => ({ product: null, requested_qty: "", remarks: "" });
const newForm = () => ({
  transfer_date: new Date().toLocaleDateString("en-CA"),
  source_warehouse: "",
  destination_warehouse: "",
  reason: "",
  remarks: "",
  lines: [newLine()],
});

export default function StockTransferDialog({ open, onClose, canManage, onStockChanged }) {
  const [transfers, setTransfers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [stockLevels, setStockLevels] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Workflow popups
  const [deleting, setDeleting] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [approving, setApproving] = useState(null);
  const [dispatching, setDispatching] = useState(null);
  const [dispatchQtys, setDispatchQtys] = useState({});
  const [receiving, setReceiving] = useState(null);
  const [receiveRows, setReceiveRows] = useState([]);
  const [resolving, setResolving] = useState(null);
  const [resolutionNote, setResolutionNote] = useState("");

  const load = useCallback(async () => {
    try {
      const [list, whs, prods, levelsRes] = await Promise.all([
        inventoryApi.listTransfers(),
        inventoryApi.listWarehouses(),
        inventoryApi.listProducts(),
        inventoryApi.listStockLevels(),
      ]);
      setTransfers(list || []);
      setWarehouses((whs || []).filter((w) => w.is_active));
      setProducts((prods || []).filter((p) => p.supply_method !== "made_to_order"));
      setStockLevels(levelsRes?.stock_levels || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load stock transfers."));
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

  const sourceProducts = useMemo(() => {
    if (!form?.source_warehouse) return [];
    const whId = Number(form.source_warehouse);
    return products.filter((p) => (availableMap[`${p.id}-${whId}`] ?? 0) > 0);
  }, [products, form?.source_warehouse, availableMap]);

  const getAvailable = (productId, warehouseId) => {
    if (!productId || !warehouseId) return null;
    return availableMap[`${productId}-${Number(warehouseId)}`] ?? 0;
  };

  const inTransitSummary = useMemo(() => {
    const active = transfers.filter((t) => t.status === "in_transit");
    const units = active.reduce(
      (sum, t) => sum + (t.lines || []).reduce((s, l) => s + Number(l.dispatched_qty || 0), 0),
      0
    );
    return { count: active.length, units };
  }, [transfers]);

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

  const submitForm = (e) => {
    e.preventDefault();
    if (!form.source_warehouse || !form.destination_warehouse) {
      return setError("Select both source and destination warehouses.");
    }
    if (String(form.source_warehouse) === String(form.destination_warehouse)) {
      return setError("Source and destination warehouses must be different.");
    }
    if (form.lines.some((l) => !l.product || Number(l.requested_qty) < 1)) {
      return setError("Choose a product and enter a quantity of at least 1 in every row.");
    }
    for (const l of form.lines) {
      const avail = getAvailable(l.product, form.source_warehouse);
      if (avail !== null && Number(l.requested_qty) > avail) {
        return setError(`Transfer quantity exceeds available stock (${avail}) in source warehouse.`);
      }
    }
    return run(async () => {
      await inventoryApi.saveTransfer({
        ...form,
        lines: form.lines.map((l) => ({
          product: l.product,
          requested_qty: Number(l.requested_qty),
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
      transfer_date: row.transfer_date,
      source_warehouse: row.source_warehouse,
      destination_warehouse: row.destination_warehouse,
      reason: row.reason || "",
      remarks: row.remarks || "",
      lines: (row.lines || []).map((l) => ({
        product: l.product,
        requested_qty: l.requested_qty,
        remarks: l.remarks || "",
      })),
    });
  };

  const openDispatch = (row) => {
    setError("");
    const map = {};
    for (const l of row.lines || []) {
      map[l.product] = l.requested_qty;
    }
    setDispatchQtys(map);
    setDispatching(row);
  };

  const openReceive = (row) => {
    setError("");
    setReceiveRows(
      (row.lines || []).map((l) => ({
        product: l.product,
        sku: l.sku,
        product_name: l.product_name,
        dispatched_qty: l.dispatched_qty,
        good_qty: l.dispatched_qty,
        damaged_qty: 0,
        missing_qty: 0,
      }))
    );
    setReceiving(row);
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg">
        <DialogTitle sx={{ fontWeight: 700 }}>Stock Transfers</DialogTitle>
        <DialogContent dividers>
          <Alert severity="info" sx={{ mb: 2 }}>
            Move multiple SKUs in a single transfer request through <strong>Requested → Approved → In Transit → Received → Completed</strong>.{" "}
            {inTransitSummary.count > 0 && (
              <strong>
                Currently {inTransitSummary.units} unit(s) in transit across {inTransitSummary.count} transfer(s).
              </strong>
            )}
          </Alert>
          {error && !form && !dispatching && !receiving && !resolving && (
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
              New Transfer
            </Button>
          )}

          <Box sx={{ width: "100%", overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 760 }}>
              <TableHead>
                <TableRow>
                  {["Number", "Date", "Route", "Items", "Status", ""].map((h) => (
                    <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                      {h}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {transfers.map((row) => {
                  const meta = STATUS_META[row.status] || { label: row.status, color: "default" };
                  const totalReq = (row.lines || []).reduce((s, l) => s + Number(l.requested_qty || 0), 0);
                  return (
                    <TableRow key={row.id} hover>
                      <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>{row.number}</TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{row.transfer_date}</TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {row.source_warehouse_code} → {row.destination_warehouse_code}
                      </TableCell>
                      <TableCell>
                        {row.lines?.length || 0} SKU(s) · {totalReq} pcs
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={meta.label} color={meta.color} />
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        {canManage && (
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                            {row.status === "requested" && (
                              <>
                                <Button size="small" onClick={() => openEdit(row)}>Edit</Button>
                                <Button size="small" variant="outlined" onClick={() => setApproving(row)}>Approve</Button>
                                <Button size="small" color="inherit" onClick={() => setCancelling(row)}>Cancel</Button>
                                <Button size="small" color="error" onClick={() => setDeleting(row)}>Delete</Button>
                              </>
                            )}
                            {row.status === "approved" && (
                              <>
                                <Button size="small" variant="contained" onClick={() => openDispatch(row)}>Dispatch</Button>
                                <Button size="small" color="inherit" onClick={() => setCancelling(row)}>Cancel</Button>
                              </>
                            )}
                            {row.status === "in_transit" && (
                              <Button size="small" variant="contained" onClick={() => openReceive(row)}>Receive</Button>
                            )}
                            {row.status === "received" && (
                              <Button
                                size="small"
                                variant="outlined"
                                color="warning"
                                onClick={() => {
                                  setError("");
                                  setResolutionNote("");
                                  setResolving(row);
                                }}
                              >
                                Resolve
                              </Button>
                            )}
                          </Stack>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!transfers.length && (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ py: 3 }}>
                      <Typography variant="body2" color="text.secondary">
                        No stock transfers yet.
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

      {/* New / Edit Transfer Form */}
      <FormDialog
        open={Boolean(form)}
        title={form?.number || "New Stock Transfer"}
        error={error}
        saving={saving}
        onClose={() => setForm(null)}
        onSubmit={submitForm}
      >
        <FormSection title="Transfer Details">
          <FormField label="Date" required>
            <TextField {...field("transfer_date")} type="date" required />
          </FormField>
          <FormField label="Source Warehouse" required>
            <TextField
              {...field("source_warehouse")}
              select
              required
              onChange={(e) => {
                const nextWh = e.target.value;
                setForm((f) => {
                  const nextWhId = Number(nextWh);
                  const nextLines = f.lines.map((l) => {
                    if (!l.product) return l;
                    const avail = availableMap[`${l.product}-${nextWhId}`] ?? 0;
                    return avail > 0 ? l : { ...l, product: null, requested_qty: "" };
                  });
                  return {
                    ...f,
                    source_warehouse: nextWh,
                    destination_warehouse:
                      String(f.destination_warehouse) === String(nextWh) ? "" : f.destination_warehouse,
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
          </FormField>
          <FormField label="Destination Warehouse" required>
            <TextField {...field("destination_warehouse")} select required>
              {warehouses
                .filter((w) => String(w.id) !== String(form?.source_warehouse))
                .map((w) => (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name}
                  </MenuItem>
                ))}
            </TextField>
          </FormField>
          <FormField label="Reason">
            <TextField {...field("reason")} placeholder="e.g. Stock replenishment, partner transfer" />
          </FormField>
          <FormField label="Remarks">
            <TextField {...field("remarks")} />
          </FormField>
        </FormSection>

        <FormSection title="Transfer Items (Multiple SKUs)">
          {form?.lines.map((line, i) => {
            const avail = getAvailable(line.product, form.source_warehouse);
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
                    disabled={!form.source_warehouse}
                    options={sourceProducts}
                    noOptionsText={
                      form.source_warehouse
                        ? "No products with available stock in this warehouse"
                        : "Select a source warehouse first"
                    }
                    getOptionLabel={(p) =>
                      `${p.sku} - ${p.name} (Avail: ${availableMap[`${p.id}-${Number(form.source_warehouse)}`] ?? 0})`
                    }
                    value={sourceProducts.find((p) => p.id === line.product) || null}
                    onChange={(_, p) => setLine(i, { product: p?.id || null })}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        placeholder={
                          form.source_warehouse ? "Product / SKU" : "Select a source warehouse first"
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
                      value={line.requested_qty}
                      onChange={(e) => setLine(i, { requested_qty: e.target.value })}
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
              + Add SKU
            </Button>
          </FormField>
        </FormSection>
      </FormDialog>

      {/* Approve Confirmation */}
      <Dialog open={Boolean(approving)} onClose={() => setApproving(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Approve {approving?.number}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Approving confirms stock availability. Physical stock will decrease only when dispatched.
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
              run(() => inventoryApi.approveTransfer(id));
            }}
          >
            Approve
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dispatch Dialog */}
      <Dialog open={Boolean(dispatching)} onClose={() => setDispatching(null)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 700 }}>Dispatch {dispatching?.number}</DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Typography variant="body2" color="text.secondary" mb={2}>
            Source warehouse physical stock ({dispatching?.source_warehouse_code}) will decrease and move to{" "}
            <strong>In Transit</strong>.
          </Typography>
          <Stack spacing={1.5}>
            {dispatching?.lines?.map((l) => (
              <Stack
                key={l.product}
                direction={{ xs: "column", sm: "row" }}
                spacing={1}
                alignItems={{ xs: "stretch", sm: "center" }}
                justifyContent="space-between"
              >
                <Box>
                  <Typography variant="body2" fontWeight={600}>{l.sku}</Typography>
                  <Typography variant="caption" color="text.secondary">{l.product_name}</Typography>
                </Box>
                <TextField
                  size="small"
                  type="number"
                  label="Dispatch Qty"
                  sx={{ width: { xs: "100%", sm: 130 } }}
                  inputProps={{ min: 1 }}
                  value={dispatchQtys[l.product] ?? l.requested_qty}
                  onChange={(e) =>
                    setDispatchQtys((prev) => ({ ...prev, [l.product]: e.target.value }))
                  }
                />
              </Stack>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDispatching(null)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            disabled={saving}
            onClick={() => {
              const id = dispatching.id;
              const payload = { ...dispatchQtys };
              run(async () => {
                await inventoryApi.dispatchTransfer(id, payload);
                setDispatching(null);
              }, true);
            }}
          >
            Confirm Dispatch
          </Button>
        </DialogActions>
      </Dialog>

      {/* Receive Dialog */}
      <Dialog open={Boolean(receiving)} onClose={() => setReceiving(null)} fullWidth maxWidth="md">
        <DialogTitle sx={{ fontWeight: 700 }}>Receive {receiving?.number}</DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Typography variant="body2" color="text.secondary" mb={2}>
            Record Good, Damaged, and Missing quantities at{" "}
            <strong>{receiving?.destination_warehouse_name}</strong>. Sum must equal Dispatched quantity.
          </Typography>
          <Box sx={{ width: "100%", overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 560 }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>SKU</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>Dispatched</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Good</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Damaged</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Missing</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {receiveRows.map((row, idx) => (
                  <TableRow key={row.product}>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{row.sku}</Typography>
                      <Typography variant="caption" color="text.secondary">{row.product_name}</Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{row.dispatched_qty}</TableCell>
                    {["good_qty", "damaged_qty", "missing_qty"].map((key) => (
                      <TableCell key={key}>
                        <TextField
                          size="small"
                          type="number"
                          sx={{ width: 90 }}
                          inputProps={{ min: 0, max: row.dispatched_qty }}
                          value={row[key]}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value || 0));
                            setReceiveRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r))
                            );
                          }}
                        />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReceiving(null)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            disabled={saving}
            onClick={() => {
              for (const r of receiveRows) {
                if (Number(r.good_qty) + Number(r.damaged_qty) + Number(r.missing_qty) !== Number(r.dispatched_qty)) {
                  return setError(
                    `${r.sku}: Good + Damaged + Missing must equal Dispatched (${r.dispatched_qty}).`
                  );
                }
              }
              const id = receiving.id;
              run(async () => {
                await inventoryApi.receiveTransfer(id, receiveRows);
                setReceiving(null);
              }, true);
            }}
          >
            Confirm Receipt
          </Button>
        </DialogActions>
      </Dialog>

      {/* Resolve Discrepancy Dialog */}
      <Dialog open={Boolean(resolving)} onClose={() => setResolving(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Resolve {resolving?.number}</DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Stack spacing={1} mb={2}>
            {resolving?.lines
              ?.filter((l) => l.damaged_qty > 0 || l.missing_qty > 0)
              .map((l) => (
                <Typography key={l.product} variant="body2">
                  <strong>{l.sku}</strong>: Good {l.good_qty}, Damaged {l.damaged_qty}, Missing {l.missing_qty}
                </Typography>
              ))}
          </Stack>
          <TextField
            label="Resolution Note"
            required
            fullWidth
            multiline
            minRows={2}
            size="small"
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="Explain how the discrepancy was resolved or approved"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setResolving(null)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            disabled={saving || !resolutionNote.trim()}
            onClick={() => {
              const id = resolving.id;
              run(async () => {
                await inventoryApi.resolveTransfer(id, resolutionNote.trim());
                setResolving(null);
              });
            }}
          >
            Close Transfer
          </Button>
        </DialogActions>
      </Dialog>

      {/* Cancel Confirmation */}
      <Dialog open={Boolean(cancelling)} onClose={() => setCancelling(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Cancel {cancelling?.number}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to cancel this transfer request? No stock has been moved yet.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelling(null)} disabled={saving}>Back</Button>
          <Button
            variant="contained"
            color="warning"
            disabled={saving}
            onClick={() => {
              const { id } = cancelling;
              setCancelling(null);
              run(() => inventoryApi.cancelTransfer(id));
            }}
          >
            Cancel Transfer
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Delete {deleting?.number}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to delete this transfer request? This action cannot be undone.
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
              run(() => inventoryApi.deleteTransfer(id));
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
