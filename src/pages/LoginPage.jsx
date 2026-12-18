import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { KeyRound, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell, FieldError } from "@/components/auth/AuthShell";
import { EmailOtpSteps } from "@/components/auth/EmailOtpSteps";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectFrom = location.state?.from;

  const [mode, setMode] = useState("otp"); // "otp" | "password"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState([]);
  const [smtpConfigured, setSmtpConfigured] = useState(undefined);

  const goAfterLogin = useCallback(
    () => {
      if (redirectFrom) return navigate(redirectFrom, { replace: true });
      navigate("/account", { replace: true });
    },
    [navigate, redirectFrom]
  );

  useEffect(() => {
    if (!loading && user) {
      goAfterLogin(user);
    }
  }, [loading, user, goAfterLogin]);

  useEffect(() => {
    api("/rbac/roles")
      .then((d) => setDemoAccounts(d.demoAccounts || []))
      .catch(() => {});
    api("/health")
      .then((h) => setSmtpConfigured(Boolean(h.smtpConfigured)))
      .catch(() => {});
  }, []);

  const handleOtpVerified = async (verificationToken) => {
    const data = await api("/auth/login-otp", {
      method: "POST",
      body: { verificationToken },
    });
    login(data);
    toast.success(`Signed in as ${data.user.name} (${data.user.roleLabel || data.user.role})`);
    goAfterLogin(data.user);
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setBusy(true);
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      login(data);
      toast.success(`Signed in as ${data.user.name} (${data.user.roleLabel || data.user.role})`);
      goAfterLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const selectRoleAccount = (acc) => {
    setEmail(acc.email);
    setError("");
    if (mode === "password") {
      setPassword(acc.isSeeded ? "Vidhyum@123" : "");
    }
  };

  return (
    <AuthShell
      title="Sign in to Vidhyum"
      subtitle={
        mode === "otp"
          ? "Enter your email to receive a 6-digit one-time passcode"
          : "Sign in with your email and password"
      }
      footer={
        <>
          New here?{" "}
          <Link to="/signup" state={{ from: redirectFrom }} className="text-accent hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        <button
          type="button"
          onClick={() => {
            setMode("otp");
            setError("");
          }}
          className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-sm font-medium transition-colors ${
            mode === "otp" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          Email OTP
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("password");
            setError("");
          }}
          className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-sm font-medium transition-colors ${
            mode === "password" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <KeyRound className="h-4 w-4" />
          Password
        </button>
      </div>

      {mode === "otp" ? (
        <EmailOtpSteps
          purpose="login"
          sendLabel="Send Login OTP"
          verifyLabel="Verify & Sign In"
          email={email}
          onEmailChange={setEmail}
          smtpConfigured={smtpConfigured}
          onVerified={handleOtpVerified}
        />
      ) : (
        <form className="space-y-4" onSubmit={handlePasswordSubmit}>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                className="pl-9"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              showLeftIcon
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="flex justify-end text-sm">
            <Link to="/forgot-password" className="text-accent hover:underline">
              Forgot password?
            </Link>
          </div>
          <FieldError>{error}</FieldError>
          <Button className="w-full" size="lg" type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign In"}
          </Button>
        </form>
      )}

      {demoAccounts.length > 0 && (
        <div className="mt-6 border-t pt-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Role Access Accounts (click to fill · OTP or Password <code className="font-mono">Vidhyum@123</code>):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {demoAccounts.map((acc) => (
              <button
                key={acc.role}
                type="button"
                onClick={() => selectRoleAccount(acc)}
                className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                  email.trim().toLowerCase() === acc.email
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-muted/50 hover:bg-muted"
                }`}
                title={acc.email}
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
}
