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
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { registerWithOtpApi, sendOtpApi, verifyOtpApi } from "@/features/auth/api/auth.api";
import { getApiErrorMessage, setTokens } from "@/shared/api/client";
import ModernizeLogo from "@/shared/components/ModernizeLogo";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useCooldown } from "@/shared/rbac/rbacHelpers";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STEPS = ["Email", "Verify OTP", "Buyer Credentials"];

export default function RegisterPage() {
  const { isAuthenticated, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [activeStep, setActiveStep] = useState(0);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [form, setForm] = useState({
    full_name: "",
    username: "",
    phone: "",
    password: "",
    confirm_password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const { secondsLeft, isCoolingDown, startCooldown } = useCooldown(30);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSendOtp = async (e) => {
    e?.preventDefault();
    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    setError("");
    setInfo("");
    try {
      await sendOtpApi({ email: trimmedEmail, purpose: "register" });
      setInfo(`A 6-digit OTP has been sent to ${trimmedEmail}.`);
      startCooldown(30);
      setActiveStep(1);
    } catch (err) {
      const retryAfter = err?.response?.data?.retry_after;
      if (retryAfter) startCooldown(retryAfter);
      setError(getApiErrorMessage(err, "Failed to send OTP. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (otp.trim().length !== 6) {
      setError("Please enter the 6-digit OTP sent to your email.");
      return;
    }

    setSubmitting(true);
    setError("");
    setInfo("");
    try {
      await verifyOtpApi({
        email: email.trim(),
        purpose: "register",
        code: otp.trim(),
      });
      setInfo("Email verified! Complete your Buyer account details below.");
      setActiveStep(2);
    } catch (err) {
      setError(getApiErrorMessage(err, "Invalid or expired OTP."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (!form.full_name.trim()) {
      setError("Full name is required.");
      return;
    }
    if (!form.username.trim()) {
      setError("Username is required.");
      return;
    }
    if (form.password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (form.password !== form.confirm_password) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const data = await registerWithOtpApi({
        email: email.trim(),
        otp: otp.trim(),
        full_name: form.full_name.trim(),
        username: form.username.trim(),
        phone: form.phone.trim(),
        password: form.password,
        confirm_password: form.confirm_password,
      });
      setTokens({ access: data.access, refresh: data.refresh });
      await refreshProfile();
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Registration failed. Please check your details."));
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
          maxWidth: 500,
          borderRadius: 3,
          backgroundColor: "#ffffff",
        }}
      >
        <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
          <Box display="flex" justifyContent="center" mb={1}>
            <ModernizeLogo />
          </Box>
          <Typography variant="body2" color="text.secondary" textAlign="center" mb={2.5}>
            Staff Registration with Email OTP Verification
          </Typography>

          <Stepper activeStep={activeStep} alternativeLabel sx={{ mb: 3 }}>
            {STEPS.map((label) => (
              <Step key={label}>
                <StepLabel>{label}</StepLabel>
              </Step>
            ))}
          </Stepper>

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

          {activeStep === 0 ? (
            <Box component="form" onSubmit={handleSendOtp} noValidate>
              <Stack spacing={2}>
                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    Email Address
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="email"
                    placeholder="you@example.com"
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
                  {submitting ? "Sending OTP..." : "Send OTP"}
                </Button>
              </Stack>
            </Box>
          ) : null}

          {activeStep === 1 ? (
            <Box component="form" onSubmit={handleVerifyOtp} noValidate>
              <Stack spacing={2}>
                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    Enter 6-Digit OTP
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
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  fullWidth
                  disabled={submitting}
                >
                  {submitting ? "Verifying..." : "Verify OTP"}
                </Button>
                <Stack direction="row" justifyContent="space-between">
                  <Button
                    size="small"
                    onClick={() => {
                      setActiveStep(0);
                      setOtp("");
                      setError("");
                      setInfo("");
                    }}
                  >
                    Change Email
                  </Button>
                  <Button
                    size="small"
                    onClick={handleSendOtp}
                    disabled={submitting || isCoolingDown}
                  >
                    {isCoolingDown ? `Resend OTP (${secondsLeft}s)` : "Resend OTP"}
                  </Button>
                </Stack>
              </Stack>
            </Box>
          ) : null}

          {activeStep === 2 ? (
            <Box component="form" onSubmit={handleRegisterSubmit} noValidate>
              <Stack spacing={2}>
                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    Full Name
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="Your Full Name"
                    value={form.full_name}
                    onChange={handleChange("full_name")}
                    required
                  />
                </Box>

                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    Username
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="Choose a username"
                    value={form.username}
                    onChange={handleChange("username")}
                    required
                  />
                </Box>

                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    Phone Number
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="+91-9876543210"
                    value={form.phone}
                    onChange={handleChange("phone")}
                  />
                </Box>

                <Box>
                  <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                    Password
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type={showPassword ? "text" : "password"}
                    placeholder="Minimum 8 characters"
                    value={form.password}
                    onChange={handleChange("password")}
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
                    placeholder="Re-enter password"
                    value={form.confirm_password}
                    onChange={handleChange("confirm_password")}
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
                  {submitting ? "Creating Buyer Account..." : "Create Buyer Account"}
                </Button>
              </Stack>
            </Box>
          ) : null}

          <Stack direction="row" spacing={1} justifyContent="center" mt={3}>
            <Typography color="text.secondary" variant="h6" fontWeight={500}>
              Already have an account?
            </Typography>
            <Typography
              component={Link}
              to="/auth/login"
              fontWeight={500}
              sx={{ textDecoration: "none", color: "primary.main" }}
            >
              Sign In
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
