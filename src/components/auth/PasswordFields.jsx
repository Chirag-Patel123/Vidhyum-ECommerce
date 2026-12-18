import { Label } from "@/components/ui/label";
import { FieldError } from "./AuthShell";
import { PasswordInput } from "./PasswordInput";

export function validatePasswords(password, confirm) {
  const e = {};
  if (!password) e.password = "Password is required.";
  else if (password.length < 8) e.password = "Use at least 8 characters.";
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password))
    e.password = "Include at least one letter and one number.";
  if (!confirm) e.confirmPassword = "Re-enter your password.";
  else if (password !== confirm) e.confirmPassword = "Passwords do not match.";
  return e;
}

export function PasswordFields({ password, setPassword, confirm, setConfirm, errors, show, label = "Password" }) {
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="password">{label}</Label>
        <PasswordInput
          id="password"
          showLeftIcon
          placeholder="••••••••"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {show && <FieldError>{errors.password}</FieldError>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Re-enter password</Label>
        <PasswordInput
          id="confirmPassword"
          showLeftIcon
          placeholder="••••••••"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        {show && <FieldError>{errors.confirmPassword}</FieldError>}
      </div>
    </>
  );
}
