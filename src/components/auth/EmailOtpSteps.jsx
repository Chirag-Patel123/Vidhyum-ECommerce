import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Mail, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { OtpInput } from "./OtpInput";
import { FieldError } from "./AuthShell";

/**
 * Step 1: enter email -> OTP is emailed.
 * Step 2: enter OTP -> onVerified(verificationToken, email).
 * purpose: "login" | "register" | "reset"
 */
export function EmailOtpSteps({
  purpose,
  onVerified,
  sendLabel = "Send OTP",
  verifyLabel = "Verify OTP",
  initialEmail = "",
  email: controlledEmail,
  onEmailChange,
  smtpConfigured,
}) {
  const [step, setStep] = useState("email");
  const [internalEmail, setInternalEmail] = useState(initialEmail);
  const email = controlledEmail !== undefined ? controlledEmail : internalEmail;
  const setEmail = (val) => {
    if (onEmailChange) onEmailChange(val);
    else setInternalEmail(val);
  };

  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [notFoundEmail, setNotFoundEmail] = useState("");
  const [info, setInfo] = useState("");
  const [devOtp, setDevOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const sendOtp = async (e) => {
    e?.preventDefault();
    setError("");
    setNotFoundEmail("");
    setInfo("");
    setDevOtp("");
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return setError("Enter a valid email.");
    setBusy(true);
    try {
      const data = await api("/auth/send-otp", {
        method: "POST",
        body: { email: trimmed, purpose },
      });
      setStep("otp");
      setOtp("");
      setCooldown(30);
      setInfo(data.message || `We sent a 6-digit code to ${trimmed}.`);
      if (data.devOtp) setDevOtp(data.devOtp);
    } catch (err) {
      setError(err.message);
      if (err.data?.code === "ACCOUNT_NOT_FOUND") {
        setNotFoundEmail(trimmed);
      }
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setError("");
    if (otp.length !== 6) return setError("Enter the 6-digit code.");
    setBusy(true);
    try {
      const { verificationToken } = await api("/auth/verify-otp", {
        method: "POST",
        body: { email: email.trim(), otp, purpose },
      });
      await onVerified(verificationToken, email.trim().toLowerCase());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (step === "email") {
    return (
      <form className="space-y-4" onSubmit={sendOtp}>
        <div className="space-y-2">
          <Label htmlFor="otp-email">Email</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="otp-email"
              type="email"
              placeholder="you@example.com"
              className="pl-9"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
            />
          </div>
          <FieldError>{error}</FieldError>
          {notFoundEmail && (
            <p className="text-xs text-muted-foreground">
              New to Vidhyum?{" "}
              <Link
                to={`/signup?email=${encodeURIComponent(notFoundEmail)}`}
                className="font-medium text-accent hover:underline"
              >
                Create an account with {notFoundEmail}
              </Link>
            </p>
          )}
        </div>
        {smtpConfigured === false && (
          <p className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
            <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            <span>
              SMTP email is not configured yet (set it in <b>My Account → Email / SMTP</b> or <code className="font-mono">server/.env</code>), so codes will be shown in dev mode instead of sent to your inbox.
            </span>
          </p>
        )}
        <Button className="w-full" size="lg" type="submit" disabled={busy}>
          {busy ? "Sending…" : sendLabel}
        </Button>
      </form>
    );
  }

  return (
    <form className="space-y-4" onSubmit={verify}>
      {info && <p className="text-center text-sm text-muted-foreground">{info}</p>}
      {devOtp && (
        <div className="rounded-md border border-dashed bg-muted/60 px-3 py-2 text-center text-xs text-muted-foreground">
          Dev mode (SMTP not configured): your code is{" "}
          <span className="font-mono font-bold text-foreground">{devOtp}</span>
        </div>
      )}
      <OtpInput value={otp} onChange={setOtp} disabled={busy} />
      <div className="text-center">
        <FieldError>{error}</FieldError>
      </div>
      <Button className="w-full" size="lg" type="submit" disabled={busy}>
        {busy ? "Verifying…" : verifyLabel}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          className="text-accent hover:underline"
          onClick={() => {
            setStep("email");
            setError("");
            setDevOtp("");
          }}
        >
          Change email
        </button>
        <button
          type="button"
          className="text-accent hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
          disabled={cooldown > 0 || busy}
          onClick={sendOtp}
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
        </button>
      </div>
    </form>
  );
}
