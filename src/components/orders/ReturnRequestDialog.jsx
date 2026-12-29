import { useRef, useState } from "react";
import { Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";

const REQUEST_TYPES = [
  { value: "return_refund", label: "Return & Refund" },
  { value: "replacement", label: "Replacement" },
  { value: "exchange", label: "Exchange" },
];

const REASONS = [
  { value: "damaged", label: "Damaged in transit" },
  { value: "defective", label: "Defective / Not working" },
  { value: "wrong_item", label: "Wrong item received" },
  { value: "missing_parts", label: "Missing parts / accessories" },
  { value: "not_as_described", label: "Not as described" },
  { value: "other", label: "Other" },
];

export function ReturnRequestDialog({ open, onOpenChange, order, onSubmitted }) {
  const [requestType, setRequestType] = useState("return_refund");
  const [reason, setReason] = useState("damaged");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState(() => {
    const init = {};
    (order?.items || []).forEach((it) => {
      init[it.id] = { checked: true, qty: 1, condition: "damaged" };
    });
    return init;
  });
  const [evidence, setEvidence] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [upiId, setUpiId] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef(null);

  if (!order) return null;

  const isCod = order.paymentMethod === "cod";

  const handleUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api("/returns/upload", { method: "POST", body: fd, auth: true });
      setEvidence((prev) => [...prev, { url: res.url, name: res.fileName || file.name }]);
      toast.success("Evidence uploaded.");
    } catch (err) {
      toast.error(err.message || "Upload failed.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const chosenItems = (order.items || [])
      .filter((it) => selected[it.id]?.checked && Number(selected[it.id]?.qty) >= 1)
      .map((it) => ({
        orderItemId: it.id,
        sku: it.sku,
        quantity: Number(selected[it.id]?.qty || 1),
        condition: selected[it.id]?.condition || "damaged",
      }));

    if (chosenItems.length === 0) {
      toast.error("Select at least one item to return or replace.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api("/returns", {
        method: "POST",
        auth: true,
        body: {
          orderId: order.id,
          requestType,
          reason,
          description: description.trim(),
          evidenceUrls: evidence.map((ev) => ev.url),
          payoutDetails: isCod && requestType === "return_refund" ? { upiId: upiId.trim(), bankAccount: bankAccount.trim() } : {},
          items: chosenItems,
        },
      });
      toast.success(res.message || "Return request submitted!");
      onSubmitted?.(res.returnRequest);
      onOpenChange(false);
    } catch (err) {
      toast.error(err.message || "Could not submit return request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Return / Replacement Request</DialogTitle>
          <DialogDescription>
            Order <span className="font-mono font-semibold text-foreground">{order.id}</span>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Request Type</Label>
              <select
                value={requestType}
                onChange={(e) => setRequestType(e.target.value)}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                {REQUEST_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Reason</Label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                {REASONS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Select Items</Label>
            <div className="space-y-2 rounded-lg border p-2.5">
              {(order.items || []).map((it) => {
                const state = selected[it.id] || { checked: false, qty: 1, condition: "damaged" };
                return (
                  <div key={it.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 p-2 text-xs">
                    <label className="flex min-w-0 flex-1 items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={state.checked}
                        onChange={(e) =>
                          setSelected((prev) => ({
                            ...prev,
                            [it.id]: { ...state, checked: e.target.checked },
                          }))
                        }
                      />
                      <span className="truncate font-medium">{it.name}</span>
                      <span className="shrink-0 text-muted-foreground">(ordered {it.quantity})</span>
                    </label>
                    {state.checked && (
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={1}
                          max={it.quantity}
                          value={state.qty}
                          onChange={(e) =>
                            setSelected((prev) => ({
                              ...prev,
                              [it.id]: { ...state, qty: Math.min(it.quantity, Math.max(1, Number(e.target.value) || 1)) },
                            }))
                          }
                          className="h-7 w-16 text-xs"
                        />
                        <select
                          value={state.condition}
                          onChange={(e) =>
                            setSelected((prev) => ({
                              ...prev,
                              [it.id]: { ...state, condition: e.target.value },
                            }))
                          }
                          className="h-7 rounded border bg-background px-1.5 text-[11px]"
                        >
                          <option value="damaged">Damaged</option>
                          <option value="defective">Defective</option>
                          <option value="opened">Opened</option>
                          <option value="unopened">Unopened</option>
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <Label>Describe the Issue</Label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what happened (packaging damage, wrong SKU, fault, etc.)"
            />
          </div>

          <div className="space-y-2">
            <Label>Photo / Video Evidence (Optional)</Label>
            <input
              ref={fileRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.mp4,.webm,.pdf"
              className="sr-only"
              onChange={(e) => handleUpload(e.target.files?.[0])}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                {uploading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-1.5 h-3.5 w-3.5" />}
                Upload Photo / Video
              </Button>
              {evidence.map((ev, idx) => (
                <span key={ev.url} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs">
                  <span className="max-w-[140px] truncate">{ev.name}</span>
                  <button
                    type="button"
                    onClick={() => setEvidence((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {isCod && requestType === "return_refund" && (
            <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">UPI ID (for COD refund)</Label>
                <Input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@upi" className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Bank Account & IFSC (optional)</Label>
                <Input value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} placeholder="A/C · IFSC" className="h-8 text-xs" />
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || uploading}>
              {submitting ? "Submitting…" : "Submit Request"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
