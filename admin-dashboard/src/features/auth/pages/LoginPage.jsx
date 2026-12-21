import { Visibility, VisibilityOff } from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { getApiErrorMessage } from "@/shared/api/client";
import ModernizeLogo from "@/shared/components/ModernizeLogo";
import { useAuth } from "@/features/auth/context/AuthContext";

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await login(email.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Invalid email or password."));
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
          p: { xs: 2, sm: 3.5 },
          zIndex: 1,
        }}
      >
        <CardContent sx={{ p: 0 }}>
          <Box display="flex" alignItems="center" justifyContent="center" mb={1.5}>
            <ModernizeLogo to="/auth/login" />
          </Box>

          <Typography variant="subtitle1" textAlign="center" color="text.secondary" mb={3}>
            Your RBAC &amp; Operations Portal
          </Typography>

          {error ? (
            <Alert severity="error" sx={{ mb: 2.5 }}>
              {error}
            </Alert>
          ) : null}

          <Box component="form" onSubmit={handleSubmit} noValidate>
            <Stack spacing={2.25}>
              <Box>
                <Typography
                  variant="subtitle1"
                  fontWeight={600}
                  component="label"
                  htmlFor="login-email"
                  mb="5px"
                  display="block"
                >
                  Email Address
                </Typography>
                <TextField
                  id="login-email"
                  fullWidth
                  type="email"
                  variant="outlined"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </Box>

              <Box>
                <Typography
                  variant="subtitle1"
                  fontWeight={600}
                  component="label"
                  htmlFor="login-password"
                  mb="5px"
                  display="block"
                >
                  Password
                </Typography>
                <TextField
                  id="login-password"
                  fullWidth
                  variant="outlined"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          onClick={() => setShowPassword((prev) => !prev)}
                          edge="end"
                          size="small"
                        >
                          {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
              </Box>

              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={rememberDevice}
                      onChange={(e) => setRememberDevice(e.target.checked)}
                      color="primary"
                    />
                  }
                  label="Remember this Device"
                />
                <Typography
                  component={Link}
                  to="/auth/forgot-password"
                  variant="body2"
                  fontWeight={600}
                  sx={{ textDecoration: "none", color: "primary.main" }}
                >
                  Forgot Password?
                </Typography>
              </Stack>

              <Button
                type="submit"
                variant="contained"
                color="primary"
                size="large"
                fullWidth
                disabled={submitting}
                sx={{ py: 1.25 }}
              >
                {submitting ? "Signing in..." : "Sign In"}
              </Button>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1} justifyContent="center" mt={3}>
            <Typography color="text.secondary" variant="h6" fontWeight={500}>
              New to Vidhyum?
            </Typography>
            <Typography
              component={Link}
              to="/auth/register"
              fontWeight={500}
              sx={{ textDecoration: "none", color: "primary.main" }}
            >
              Create an account
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
