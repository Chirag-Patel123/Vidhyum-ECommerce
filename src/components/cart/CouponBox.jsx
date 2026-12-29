import { useEffect, useState } from "react";
import { Check, Loader2, Tag, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

export function CouponBox({ subtotal, appliedCoupon, onApply, onRemove }) {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [available, setAvailable] = useState([]);
  const [showAvailable, setShowAvailable] = useState(false);

  useEffect(() => {
    api("/coupons/active")
      .then((res) => setAvailable(res.coupons || []))
      .catch(() => setAvailable([]));
  }, []);

  const applyCode = async (rawCode) => {
    const clean = String(rawCode || code).trim().toUpperCase();
    if (!clean) {
      setError("Enter a coupon code.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await api("/coupons/validate", {
        method: "POST",
        body: { code: clean, subtotal },
      });
      onApply({
        code: res.code,
        description: res.description,
        discountType: res.discountType,
        discountValue: res.discountValue,
        discountAmount: res.discountAmount,
        minOrderAmount: res.minOrderAmount,
        maxDiscountAmount: res.maxDiscountAmount,
      });
      setCode("");
      setShowAvailable(false);
      toast.success(res.message || `Coupon ${res.code} applied!`);
    } catch (err) {
      setError(err.message || "Invalid coupon code.");
    } finally {
      setLoading(false);
    }
  };

  if (appliedCoupon) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-sm">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Check className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-mono text-xs font-bold text-emerald-800">{appliedCoupon.code}</p>
            <p className="truncate text-[11px] text-emerald-700">
              {appliedCoupon.discountType === "percent"
                ? `${appliedCoupon.discountValue}% off applied`
                : `₹${Number(appliedCoupon.discountValue).toLocaleString("en-IN")} off applied`}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRemove}
          className="h-7 shrink-0 px-2 text-xs text-emerald-800 hover:bg-emerald-100 hover:text-destructive"
        >
          <X className="mr-1 h-3.5 w-3.5" /> Remove
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor="coupon-input" className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <Tag className="h-3.5 w-3.5" /> Promo / Coupon Code
        </label>
        {available.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAvailable((v) => !v)}
            className="text-xs font-medium text-primary hover:underline"
          >
            {showAvailable ? "Hide offers" : `View offers (${available.length})`}
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <Input
          id="coupon-input"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            if (error) setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              applyCode(code);
            }
          }}
          placeholder="Enter code (e.g. XMAS15)"
          className="h-9 font-mono text-xs uppercase"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 shrink-0 px-3"
          disabled={loading}
          onClick={() => applyCode(code)}
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Apply"}
        </Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}

      {showAvailable && available.length > 0 && (
        <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border bg-muted/30 p-2">
          {available.map((c) => {
            const eligible = subtotal >= (c.minOrderAmount || 0);
            return (
              <div
                key={c.code}
                className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-foreground">{c.code}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {c.description ||
                      (c.discountType === "percent"
                        ? `${c.discountValue}% off`
                        : `₹${c.discountValue.toLocaleString("en-IN")} off`)}
                  </p>
                  {!eligible && (
                    <p className="text-[10px] text-amber-600">
                      Min order ₹{c.minOrderAmount.toLocaleString("en-IN")}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={eligible ? "default" : "outline"}
                  className="h-7 shrink-0 px-2.5 text-[11px]"
                  disabled={loading || !eligible}
                  onClick={() => applyCode(c.code)}
                >
                  Apply
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
