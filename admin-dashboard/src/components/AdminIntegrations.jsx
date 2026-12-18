import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

const inputCls =
  "h-10 w-full rounded-lg border border-[#DFE5EF] bg-white px-3 text-sm text-[#2A3547] outline-none transition focus:border-[#5D87FF] focus:ring-2 focus:ring-[#5D87FF]/20";

/* ---------------- SMTP Configuration Panel ---------------- */
export function SmtpSettingsPanel({ onMutate }) {
  const { user } = useAuth();
  const [form, setForm] = useState({ host: "smtp.gmail.com", port: "465", user: "", pass: "", mailFrom: "" });
  const [status, setStatus] = useState({ configured: false, verified: false, passConfigured: false });
  const [testEmail, setTestEmail] = useState(user?.email || "");
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await api("/admin/smtp", { auth: true });
      setForm({
        host: d.host || "smtp.gmail.com",
        port: String(d.port || 465),
        user: d.user || "",
        pass: "",
        mailFrom: d.mailFrom || "",
      });
      setStatus({ configured: d.configured, verified: d.verified, passConfigured: d.passConfigured });
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setActionError("");
    try {
      const res = await api("/admin/smtp", {
        method: "PUT",
        auth: true,
        body: { ...form, port: Number(form.port) },
      });
      toast.success(res.message);
      load();
      onMutate?.();
    } catch (err) {
      setActionError(err.message);
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setActionError("");
    try {
      const res = await api("/admin/smtp/test", { method: "POST", auth: true, body: { to: testEmail } });
      toast.success(res.message);
      load();
    } catch (err) {
      setActionError(err.message);
      toast.error(err.message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#2A3547]">SMTP Email Delivery Settings</h2>
            <p className="text-xs text-[#5A6A85]">Shared email delivery config for OTP authentication across both frontends.</p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              status.verified || status.configured ? "bg-[#E6FFFA] text-[#13DEB9]" : "bg-[#F5F7FA] text-[#5A6A85]"
            }`}
          >
            {status.verified ? "SMTP Verified & Active" : status.configured ? "SMTP Configured" : "Dev Mode"}
          </span>
        </div>

        {actionError && (
          <p className="mb-4 rounded-lg border border-[#FA896B]/40 bg-[#FDEDE8] p-3 text-xs text-[#D95338]">
            {actionError}
          </p>
        )}

        <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold">SMTP Host</label>
            <input className={inputCls} value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">SMTP Port</label>
            <select className={inputCls} value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })}>
              <option value="465">465 (SSL / TLS)</option>
              <option value="587">587 (STARTTLS)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">SMTP Username / Gmail Address</label>
            <input className={inputCls} value={form.user} onChange={(e) => setForm({ ...form, user: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">
              App Password{status.passConfigured ? " · saved (leave blank to keep)" : ""}
            </label>
            <div className="relative">
              <input
                type={showPass ? "text" : "password"}
                className={`${inputCls} pr-10`}
                placeholder={status.passConfigured ? "••••••••••••••••" : "16-char Gmail App Password"}
                value={form.pass}
                onChange={(e) => setForm({ ...form, pass: e.target.value })}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6A85]"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold">From Header (Optional)</label>
            <input className={inputCls} value={form.mailFrom} onChange={(e) => setForm({ ...form, mailFrom: e.target.value })} />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#5D87FF] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4570EA]"
            >
              {saving ? "Verifying & Saving…" : "Save & Verify SMTP"}
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card">
        <h3 className="mb-1 text-sm font-semibold text-[#2A3547]">Send Test Email</h3>
        <p className="mb-3 text-xs text-[#5A6A85]">Verify inbox delivery using the saved SMTP credentials.</p>
        <div className="flex flex-wrap gap-2">
          <input
            type="email"
            className={`${inputCls} max-w-sm`}
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="recipient@example.com"
          />
          <button
            type="button"
            onClick={sendTest}
            disabled={testing || !status.configured}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#5D87FF] px-4 text-xs font-semibold text-[#5D87FF] hover:bg-[#ECF2FF] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" /> {testing ? "Sending…" : "Send Test Email"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Payment Gateway Panel ---------------- */
export function PaymentGatewayPanel({ onMutate }) {
  const [form, setForm] = useState({
    razorpayKeyId: "",
    razorpayKeySecret: "",
    merchantUpiId: "",
    merchantName: "Vidhyum Industrial Electricals",
  });
  const [status, setStatus] = useState({ razorpayConfigured: false, razorpayMode: "unconfigured", razorpaySecretConfigured: false });
  const [showSecret, setShowSecret] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api("/admin/payment-gateway", { auth: true });
      setForm({
        razorpayKeyId: d.razorpayKeyId || "",
        razorpayKeySecret: "",
        merchantUpiId: d.merchantUpiId || "",
        merchantName: d.merchantName || "Vidhyum Industrial Electricals",
      });
      setStatus({
        razorpayConfigured: d.razorpayConfigured,
        razorpayMode: d.razorpayMode,
        razorpaySecretConfigured: d.razorpaySecretConfigured,
      });
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api("/admin/payment-gateway", { method: "PUT", auth: true, body: form });
      toast.success(res.message);
      load();
      onMutate?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#2A3547]">Payment Gateway Configuration</h2>
          <p className="text-xs text-[#5A6A85]">
            Configure Razorpay API credentials and Merchant UPI ID for buyer checkout (:5173).
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            status.razorpayConfigured ? "bg-[#E6FFFA] text-[#13DEB9]" : "bg-[#F5F7FA] text-[#5A6A85]"
          }`}
        >
          {status.razorpayConfigured ? `Razorpay (${status.razorpayMode.toUpperCase()})` : "Razorpay Not Set"}
        </span>
      </div>

      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold">Razorpay Key ID</label>
          <input
            className={inputCls}
            placeholder="rzp_test_..."
            value={form.razorpayKeyId}
            onChange={(e) => setForm({ ...form, razorpayKeyId: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">
            Razorpay Key Secret{status.razorpaySecretConfigured ? " · saved" : ""}
          </label>
          <div className="relative">
            <input
              type={showSecret ? "text" : "password"}
              className={`${inputCls} pr-10`}
              placeholder={status.razorpaySecretConfigured ? "••••••••••••••••" : "Enter Key Secret"}
              value={form.razorpayKeySecret}
              onChange={(e) => setForm({ ...form, razorpayKeySecret: e.target.value })}
            />
            <button
              type="button"
              onClick={() => setShowSecret((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6A85]"
            >
              {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Merchant UPI ID (Optional)</label>
          <input
            className={inputCls}
            placeholder="vidhyum@okicici"
            value={form.merchantUpiId}
            onChange={(e) => setForm({ ...form, merchantUpiId: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Merchant Display Name</label>
          <input className={inputCls} value={form.merchantName} onChange={(e) => setForm({ ...form, merchantName: e.target.value })} />
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#5D87FF] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4570EA]"
          >
            {saving ? "Verifying Gateway…" : "Save Payment Gateway"}
          </button>
        </div>
      </form>
    </div>
  );
}
