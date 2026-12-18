import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AuthShell, FieldError } from "@/components/auth/AuthShell";
import { EmailOtpSteps } from "@/components/auth/EmailOtpSteps";
import { PasswordFields, validatePasswords } from "@/components/auth/PasswordFields";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [verified, setVerified] = useState(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  const errors = useMemo(() => validatePasswords(password, confirm), [password, confirm]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError("");
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      await api("/auth/reset-password", {
        method: "POST",
        body: { verificationToken: verified.token, password, confirmPassword: confirm },
      });
      toast.success("Password updated. Please sign in.");
      navigate("/login");
    } catch (err) {
      setServerError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={verified ? "Set a new password" : "Forgot password?"}
      subtitle={verified ? undefined : "Enter your registered email and we'll send a one-time code"}
      footer={<Link to="/login" className="text-accent hover:underline">Back to sign in</Link>}
    >
      {!verified ? (
        <EmailOtpSteps purpose="reset" sendLabel="Send reset OTP" onVerified={(token, email) => setVerified({ token, email })} />
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <p className="flex items-center justify-center gap-2 text-sm text-green-600">
            <CheckCircle2 className="h-4 w-4" /> {verified.email} verified
          </p>
          <PasswordFields label="New password" password={password} setPassword={setPassword} confirm={confirm} setConfirm={setConfirm} errors={errors} show={submitted} />
          <FieldError>{serverError}</FieldError>
          <Button className="w-full" size="lg" type="submit" disabled={busy}>{busy ? "Saving…" : "Reset Password"}</Button>
        </form>
      )}
    </AuthShell>
  );
}
