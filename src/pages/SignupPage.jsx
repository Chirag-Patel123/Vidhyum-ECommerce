import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { User, Phone, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell, FieldError } from "@/components/auth/AuthShell";
import { EmailOtpSteps } from "@/components/auth/EmailOtpSteps";
import { PasswordFields, validatePasswords } from "@/components/auth/PasswordFields";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

export default function SignupPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const initialEmail = searchParams.get("email") || "";
  const redirectFrom = location.state?.from;
  const [verified, setVerified] = useState(null); // { token, email }
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  const errors = useMemo(() => {
    const e = validatePasswords(password, confirm);
    if (!name.trim()) e.name = "Name is required.";
    if (!/^\+?\d{10,15}$/.test(phone.replace(/[\s-]/g, ""))) e.phone = "Enter a valid phone number (10–15 digits).";
    return e;
  }, [name, phone, password, confirm]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError("");
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const data = await api("/auth/register", {
        method: "POST",
        body: {
          verificationToken: verified.token,
          name: name.trim(),
          phone,
          password,
          confirmPassword: confirm,
        },
      });
      login(data);
      navigate(redirectFrom || (data.user.role === "super_admin" ? "/admin/staff" : "/account"));
    } catch (err) {
      setServerError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={verified ? "Add your details" : "Create your account"}
      subtitle={verified ? undefined : "Verify your email with a one-time code"}
      footer={<>Already have an account? <Link to="/login" className="text-accent hover:underline">Sign in</Link></>}
    >
      {!verified ? (
        <EmailOtpSteps
          purpose="register"
          initialEmail={initialEmail}
          onVerified={(token, email) => setVerified({ token, email })}
        />
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <p className="flex items-center justify-center gap-2 text-sm text-green-600">
            <CheckCircle2 className="h-4 w-4" /> {verified.email} verified
          </p>

          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="name" placeholder="Your name" className="pl-9" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            {submitted && <FieldError>{errors.name}</FieldError>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone">Phone number</Label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="phone" type="tel" placeholder="+91 98765 43210" className="pl-9" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            {submitted && <FieldError>{errors.phone}</FieldError>}
          </div>

          <PasswordFields password={password} setPassword={setPassword} confirm={confirm} setConfirm={setConfirm} errors={errors} show={submitted} />

          <FieldError>{serverError}</FieldError>
          <Button className="w-full" size="lg" type="submit" disabled={busy}>
            {busy ? "Creating…" : "Create Account"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
