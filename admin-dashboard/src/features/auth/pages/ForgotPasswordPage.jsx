import { Visibility, VisibilityOff } from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { resetPasswordWithOtpApi, sendOtpApi } from "@/features/auth/api/auth.api";
import { getApiErrorMessage } from "@/shared/api/client";
import ModernizeLogo from "@/shared/components/ModernizeLogo";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useCooldown } from "@/shared/rbac/rbacHelpers";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const { secondsLeft, isCoolingDown, startCooldown } = useCooldown(30);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSendOtp = async (e) => {
    e?.preventDefault();
    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("Please enter a valid registered email address.");
      return;
    }

    setSubmitting(true);
    setError("");
    setInfo("");
    try {
      await sendOtpApi({ email: trimmedEmail, purpose: "forgot_password" });
      setInfo(`Password reset OTP sent to ${trimmedEmail}.`);
      startCooldown(30);
      setStep(1);
    } catch (err) {
      const retryAfter = err?.response?.data?.retry_after;
      if (retryAfter) startCooldown(retryAfter);
      setError(getApiErrorMessage(err, "Could not send reset OTP."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (otp.trim().length !== 6) {
      setError("Please enter the 6-digit OTP.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await resetPasswordWithOtpApi({
        email: email.trim(),
        otp: otp.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      navigate("/auth/login", { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to reset password."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        p: 2,
      }}
    >
      <Card
        elevation={9}
        sx={{
          width: "100%",
          maxWidth: 480,
          borderRadius: 3,
          backgroundColor: "#ffffff",
        }}
      >
        <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
          <Box display="flex" justifyContent="center" mb={1}>
            <ModernizeLogo />
          </Box>
          <Typography variant="body2" color="text.secondary" textAlign="center" mb={3}>
            Reset your password via Email OTP
          </Typography>

          {error ? (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          ) : null}

          {info ? (
            <Alert severity="info" sx={{ mb: 2 }}>
              {info}
            </Alert>
          ) : null}

          {step === 0 ? (
            <Box component="form" onSubmit={handleSendOtp} noValidate>
              <Stack spacing={2}>
                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    Registered Email Address
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="email"
                    placeholder="you@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </Box>
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  fullWidth
                  disabled={submitting}
                >
                  {submitting ? "Sending OTP..." : "Send Reset OTP"}
                </Button>
              </Stack>
            </Box>
          ) : (
            <Box component="form" onSubmit={handleResetPassword} noValidate>
              <Stack spacing={2}>
                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    6-Digit OTP
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="123456"
                    inputProps={{ maxLength: 6 }}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    required
                  />
                </Box>

                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    New Password
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type={showPassword ? "text" : "password"}
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            onClick={() => setShowPassword((prev) => !prev)}
                            edge="end"
                            size="small"
                          >
                            {showPassword ? (
                              <VisibilityOff fontSize="small" />
                            ) : (
                              <Visibility fontSize="small" />
                            )}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                  />
                </Box>

                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    Confirm Password
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type={showPassword ? "text" : "password"}
                    placeholder="Re-enter new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </Box>

                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  fullWidth
                  disabled={submitting}
                >
                  {submitting ? "Resetting..." : "Confirm OTP & Reset Password"}
                </Button>

                <Button
                  size="small"
                  onClick={handleSendOtp}
                  disabled={submitting || isCoolingDown}
                >
                  {isCoolingDown ? `Resend OTP (${secondsLeft}s)` : "Resend OTP"}
                </Button>
              </Stack>
            </Box>
          )}

          <Stack direction="row" spacing={1} justifyContent="center" mt={3}>
            <Typography
              component={Link}
              to="/auth/login"
              fontWeight={500}
              sx={{ textDecoration: "none", color: "primary.main" }}
            >
              Back to Sign In
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
