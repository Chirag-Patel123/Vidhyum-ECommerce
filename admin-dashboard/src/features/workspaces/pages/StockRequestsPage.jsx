import { useCallback, useEffect, useState } from "react";
import {
  Alert, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack,
  Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from "@mui/material";
import { useAuth } from "@/features/auth/context/AuthContext";
import { inventoryApi } from "@/features/workspaces/api/inventory.api";
import { stockRequestsApi as api } from "@/features/workspaces/api/stockRequests.api";

// Quantity boxes shown for each transfer action
const FIELDS = {
  dispatch: [["quantity", "Send"]],
  receive: [["good", "Good"], ["damaged", "Damaged"]],
  resolve: [["found", "Found"], ["write_off", "Write off"]],
};
const label = (text) => text.replace("_", " ");
const errorText = (e) => {
  const d = e?.response?.data;
  if (!d) return e.message;
  return d.detail || [d].flat().map((v) => (typeof v === "string" ? v : Object.values(v).join(" "))).join(" ");
};

export default function StockRequestsPage() {
  const { user, hasPermission } = useAuth();
  const canManage = hasPermission("inventory.manage");
  const canApprove = user?.role?.slug === "superadmin" || hasPermission("inventory.approve");
  const [tab, setTab] = useState("transfers");
  const [data, setData] = useState({ transfers: [], adjustments: [], warehouses: [], stock: [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null); // new request
  const [act, setAct] = useState(null); // dispatch / receive / resolve

  const load = useCallback(async () => {
    try {
      const [t, a, w, s] = await Promise.all([
        api.transfers(), api.adjustments(), inventoryApi.listWarehouses(), inventoryApi.listStockLevels(),
      ]);
      setData({
        transfers: t.transfers, adjustments: a.adjustments,
        warehouses: Array.isArray(w) ? w : w.warehouses || w.results || [], stock: s.stock_levels,
      });
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      await call();
      setForm(null);
      setAct(null);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const isTransfer = tab === "transfers";
  const whName = (id) => data.warehouses.find((w) => w.id === id)?.name || id;
  const sku = (id) => data.stock.find((s) => s.product_id === id)?.product_sku || `Product ${id}`;
  const fromId = form && (isTransfer ? form.source : form.warehouse);
  const options = data.stock.filter((s) => s.warehouse_id === fromId);
  const setLine = (i, patch) => setForm({ ...form, lines: form.lines.map((l, n) => (n === i ? { ...l, ...patch } : l)) });
  const qtyKey = isTransfer ? "quantity" : "actual_quantity";
  const openForm = () => {
    setError("");
    setForm({ source: "", destination: "", warehouse: "", reason: "", lines: [{ product_id: "", qty: "" }] });
  };
  const submit = () => {
    const lines = form.lines.map((l) => ({ product_id: l.product_id, [qtyKey]: l.qty }));
    const { source, destination, warehouse, reason } = form;
    run(() => (isTransfer
      ? api.createTransfer({ source, destination, reason, lines })
      : api.createAdjustment({ warehouse, reason, lines })));
  };
  const openAct = (row, action) => {
    setError("");
    const start = { dispatch: (l) => ({ quantity: l.requested }), receive: (l) => ({ good: l.dispatched, damaged: 0 }),
      resolve: () => ({ found: 0, write_off: 0 }) }[action];
    setAct({ row, action, lines: row.lines.map((l) => ({ ...l, input: start(l) })) });
  };

  const buttons = (row) => {
    const b = (text, onClick) => <Button key={text} size="small" disabled={busy} onClick={onClick}>{text}</Button>;
    const simple = (action) => b(label(action), () => {
      if (!window.confirm(`${label(action)} ${row.number}?`)) return;
      run(() => (isTransfer ? api.transferAction(row.id, action, {}) : api.adjustmentAction(row.id, action)));
    });
    const out = [];
    if (canApprove && row.status === (isTransfer ? "requested" : "pending")) out.push(simple("approve"), simple("reject"));
    if (isTransfer && canManage) {
      if (["requested", "approved"].includes(row.status)) out.push(simple("cancel"));
      if (row.status === "approved") out.push(b("dispatch", () => openAct(row, "dispatch")));
      if (row.status === "in_transit") out.push(b("receive", () => openAct(row, "receive")));
      if (row.status === "discrepancy" && canApprove) out.push(b("resolve", () => openAct(row, "resolve")));
    }
    return out;
  };

  const whSelect = (key, text) => (
    <TextField select fullWidth label={text} value={form[key]}
      onChange={(e) => setForm({ ...form, [key]: e.target.value, ...(key !== "destination" && { lines: [{ product_id: "", qty: "" }] }) })}>
      {data.warehouses.filter((w) => w.is_active).map((w) => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
    </TextField>
  );
  const num = (props) => <TextField type="number" size="small" inputProps={{ min: 0 }} sx={{ width: 110 }} {...props} />;

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" mb={2}>
        <Typography variant="h4">Transfers & Adjustments</Typography>
        {canManage && <Button variant="contained" onClick={openForm}>New {isTransfer ? "transfer" : "adjustment"}</Button>}
      </Stack>
      {error && !form && !act && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab value="transfers" label="Transfers" />
          <Tab value="adjustments" label="Adjustments" />
        </Tabs>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                {["Number", "Warehouse", "Items", "Reason", "Status", "Actions"].map((h) => <TableCell key={h}>{h}</TableCell>)}
              </TableRow>
            </TableHead>
            <TableBody>
              {data[tab].map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.number}</TableCell>
                  <TableCell>{isTransfer ? `${whName(row.source)} → ${whName(row.destination)}` : whName(row.warehouse)}</TableCell>
                  <TableCell>
                    {row.lines.map((l) => (
                      <div key={l.product_id}>
                        {sku(l.product_id)}: {isTransfer
                          ? `${l.requested} asked, ${l.dispatched} sent, ${l.good} good, ${l.damaged} damaged, ${l.missing} missing`
                          : `${l.system_quantity} → ${l.actual_quantity} (${l.difference > 0 ? "+" : ""}${l.difference})`}
                      </div>
                    ))}
                  </TableCell>
                  <TableCell>{row.reason}</TableCell>
                  <TableCell><Chip size="small" label={label(row.status)} /></TableCell>
                  <TableCell>{buttons(row)}</TableCell>
                </TableRow>
              ))}
              {!data[tab].length && <TableRow><TableCell colSpan={6}>No records yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      <Dialog open={!!form} onClose={() => setForm(null)} fullWidth maxWidth="sm">
        {form && (
          <>
            <DialogTitle>New {isTransfer ? "transfer" : "adjustment"}</DialogTitle>
            <DialogContent>
              <Stack spacing={2} pt={1}>
                {error && <Alert severity="error">{error}</Alert>}
                {isTransfer ? <>{whSelect("source", "From")}{whSelect("destination", "To")}</> : whSelect("warehouse", "Warehouse")}
                <TextField label="Reason" required={!isTransfer} value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })} />
                {form.lines.map((line, i) => (
                  <Stack key={i} direction="row" spacing={1}>
                    <TextField select size="small" fullWidth label="Product" value={line.product_id}
                      onChange={(e) => setLine(i, { product_id: e.target.value })}>
                      {options.map((s) => (
                        <MenuItem key={s.id} value={s.product_id}>
                          {s.product_sku} (stock {s.quantity}, free {s.available_quantity})
                        </MenuItem>
                      ))}
                    </TextField>
                    {num({ label: isTransfer ? "Quantity" : "Actual qty", value: line.qty, onChange: (e) => setLine(i, { qty: e.target.value }) })}
                  </Stack>
                ))}
                <Button onClick={() => setForm({ ...form, lines: [...form.lines, { product_id: "", qty: "" }] })}>Add product</Button>
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setForm(null)}>Cancel</Button>
              <Button variant="contained" onClick={submit}
                disabled={busy || form.lines.some((l) => !l.product_id || l.qty === "")}>Create</Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <Dialog open={!!act} onClose={() => setAct(null)} fullWidth maxWidth="sm">
        {act && (
          <>
            <DialogTitle sx={{ textTransform: "capitalize" }}>{act.action} {act.row.number}</DialogTitle>
            <DialogContent>
              <Stack spacing={2} pt={1}>
                {error && <Alert severity="error">{error}</Alert>}
                {act.lines.map((line, i) => (
                  <Stack key={line.product_id} direction="row" spacing={1} alignItems="center">
                    <Typography flex={1}>
                      {sku(line.product_id)} ({act.action === "dispatch" ? `approved ${line.requested}`
                        : act.action === "receive" ? `sent ${line.dispatched}` : `missing ${line.missing}`})
                    </Typography>
                    {FIELDS[act.action].map(([key, text]) => (
                      <Box key={key}>
                        {num({ label: text, value: line.input[key], onChange: (e) => setAct({ ...act,
                          lines: act.lines.map((l, n) => (n === i ? { ...l, input: { ...l.input, [key]: e.target.value } } : l)) }) })}
                      </Box>
                    ))}
                  </Stack>
                ))}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setAct(null)}>Cancel</Button>
              <Button variant="contained" disabled={busy} onClick={() => run(() => api.transferAction(act.row.id, act.action,
                { lines: act.lines.map((l) => ({ product_id: l.product_id, ...l.input })) }))}>Save</Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Box>
  );
}