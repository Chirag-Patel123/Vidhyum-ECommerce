import { useEffect, useState } from "react";
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api, BUYER_APP_URL } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

export function SuperadminLogin() {
  const { login, authError, setAuthError } = useAuth();
  const [mode, setMode] = useState("password"); // "password" | "otp"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // OTP flow state
  const [otpStep, setOtpStep] = useState("email"); // "email" | "verify"
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [smtpConfigured, setSmtpConfigured] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/health")
      .then((h) => setSmtpConfigured(Boolean(h.smtpConfigured)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");
    if (!email.trim() || !password) {
      return setAuthError("Enter your Superadmin email and password.");
    }
    setBusy(true);
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      if (login(data)) {
        toast.success(`Welcome back, ${data.user.name}`);
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const sendOtp = async (e) => {
    e?.preventDefault();
    setAuthError("");
    if (!email.trim()) return setAuthError("Enter your Superadmin email.");
    setBusy(true);
    try {
      const res = await api("/auth/send-otp", {
        method: "POST",
        body: { email: email.trim(), purpose: "login" },
      });
      setDevOtp(res.devOtp || "");
      setOtp("");
      setOtpStep("verify");
      setCooldown(30);
      toast.success(res.devOtp ? "Dev OTP generated." : `OTP sent to ${email.trim()}`);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e) => {
    e.preventDefault();
    setAuthError("");
    if (otp.trim().length < 6) return setAuthError("Enter the 6-digit verification code.");
    setBusy(true);
    try {
      const v = await api("/auth/verify-otp", {
        method: "POST",
        body: { email: email.trim(), otp: otp.trim(), purpose: "login" },
      });
      const data = await api("/auth/login-otp", {
        method: "POST",
        body: { verificationToken: v.verificationToken },
      });
      if (login(data)) {
        toast.success(`Welcome back, ${data.user.name}`);
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F5F7FA] px-4 py-10">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#5D87FF]/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-[#49BEFF]/15 blur-3xl" />

      <div className="relative w-full max-w-[440px] rounded-2xl border border-[#E5EAEF] bg-white p-8 shadow-card">
        {/* Brand */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#ECF2FF] text-[#5D87FF]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xl font-bold tracking-tight text-[#2A3547]">Vidhyum Admin</span>
            <span className="rounded-full bg-[#ECF2FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#5D87FF]">
              Superadmin
            </span>
          </div>
          <p className="mt-1.5 text-sm text-[#5A6A85]">
            Sign in with your Superadmin credentials to unlock the console.
          </p>
        </div>

        {/* Auth mode switcher */}
        <div className="mb-6 grid grid-cols-2 rounded-lg bg-[#F5F7FA] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("password");
              setAuthError("");
            }}
            className={`rounded-md py-2 text-xs font-semibold transition-all ${
              mode === "password" ? "bg-white text-[#5D87FF] shadow-sm" : "text-[#5A6A85] hover:text-[#2A3547]"
            }`}
          >
            Email & Password
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("otp");
              setAuthError("");
            }}
            className={`rounded-md py-2 text-xs font-semibold transition-all ${
              mode === "otp" ? "bg-white text-[#5D87FF] shadow-sm" : "text-[#5A6A85] hover:text-[#2A3547]"
            }`}
          >
            Email OTP
          </button>
        </div>

        {mode === "password" ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#2A3547]">Superadmin Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6A85]" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="superadmin@company.com"
                  className="h-11 w-full rounded-lg border border-[#DFE5EF] bg-white pl-10 pr-3 text-sm text-[#2A3547] outline-none transition focus:border-[#5D87FF] focus:ring-2 focus:ring-[#5D87FF]/20"
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#2A3547]">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6A85]" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="h-11 w-full rounded-lg border border-[#DFE5EF] bg-white pl-10 pr-10 text-sm text-[#2A3547] outline-none transition focus:border-[#5D87FF] focus:ring-2 focus:ring-[#5D87FF]/20"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6A85] hover:text-[#2A3547]"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {authError && (
              <div className="rounded-lg border border-[#FA896B]/40 bg-[#FDEDE8] px-3 py-2.5 text-xs font-medium text-[#D95338]">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#5D87FF] text-sm font-semibold text-white transition hover:bg-[#4570EA] disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {busy ? "Verifying Credentials…" : "Sign In to Superadmin Console"}
            </button>
          </form>
        ) : otpStep === "email" ? (
          <form onSubmit={sendOtp} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#2A3547]">Superadmin Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6A85]" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="superadmin@company.com"
                  className="h-11 w-full rounded-lg border border-[#DFE5EF] bg-white pl-10 pr-3 text-sm text-[#2A3547] outline-none transition focus:border-[#5D87FF] focus:ring-2 focus:ring-[#5D87FF]/20"
                  required
                />
              </div>
            </div>

            {!smtpConfigured && (
              <p className="rounded-lg bg-[#FEF5E5] px-3 py-2 text-[11px] text-[#9A6700]">
                SMTP is in dev mode: OTP code will be displayed on the next step.
              </p>
            )}

            {authError && (
              <div className="rounded-lg border border-[#FA896B]/40 bg-[#FDEDE8] px-3 py-2.5 text-xs font-medium text-[#D95338]">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#5D87FF] text-sm font-semibold text-white transition hover:bg-[#4570EA] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {busy ? "Sending OTP…" : "Send Superadmin OTP"}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyOtp} className="space-y-4">
            <div className="rounded-lg bg-[#ECF2FF] px-3 py-2 text-xs text-[#2A3547]">
              Code sent to <span className="font-semibold">{email}</span>
              <button
                type="button"
                onClick={() => setOtpStep("email")}
                className="ml-2 font-semibold text-[#5D87FF] hover:underline"
              >
                Change
              </button>
            </div>

            {devOtp && (
              <div className="rounded-lg border border-dashed border-[#5D87FF]/40 bg-[#F5F7FA] px-3 py-2 text-center text-xs">
                Dev OTP: <span className="font-mono font-bold text-[#5D87FF]">{devOtp}</span>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#2A3547]">6-Digit Verification Code</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="••••••"
                className="h-12 w-full rounded-lg border border-[#DFE5EF] bg-white text-center font-mono text-lg font-bold tracking-[0.5em] text-[#2A3547] outline-none focus:border-[#5D87FF] focus:ring-2 focus:ring-[#5D87FF]/20"
                required
              />
            </div>

            {authError && (
              <div className="rounded-lg border border-[#FA896B]/40 bg-[#FDEDE8] px-3 py-2.5 text-xs font-medium text-[#D95338]">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#5D87FF] text-sm font-semibold text-white transition hover:bg-[#4570EA] disabled:opacity-60"
            >
              {busy ? "Verifying…" : "Verify & Open Console"}
            </button>

            <div className="text-center text-xs text-[#5A6A85]">
              {cooldown > 0 ? (
                <span>Resend OTP in {cooldown}s</span>
              ) : (
                <button type="button" onClick={sendOtp} className="font-semibold text-[#5D87FF] hover:underline">
                  Resend verification code
                </button>
              )}
            </div>
          </form>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-[#E5EAEF] pt-4 text-xs text-[#5A6A85]">
          <a href={BUYER_APP_URL} className="inline-flex items-center gap-1.5 font-medium text-[#5D87FF] hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Buyer Storefront
          </a>
          <span>Shared API · :5000</span>
        </div>
      </div>
    </div>
  );
}
