import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { assignStaffWithOtpApi, sendOtpApi } from "@/features/auth/api/auth.api";
import { getApiErrorMessage } from "@/shared/api/client";
import usersApi from "@/features/users/api/users.api";
import { unwrapListResponse, useCooldown } from "@/shared/rbac/rbacHelpers";

function formatUserOption(user) {
  if (!user) return "";
  const handle = user.username ? ` (@${user.username})` : "";
  const roleLabel = user.role?.name ? ` - ${user.role.name}` : "";
  return `${user.full_name || user.email}${handle}${roleLabel}`;
}

export default function AssignStaffDialog({
  open,
  onClose,
  onAssigned,
  roles = [],
  isSuperadmin = false,
  currentUserId = null,
}) {
  const assignableRoles = useMemo(
    () => (isSuperadmin ? roles : roles.filter((role) => role.slug !== "superadmin")),
    [roles, isSuperadmin]
  );

  const [usersList, setUsersList] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [manualMode, setManualMode] = useState(false);

  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const { secondsLeft, isCoolingDown, startCooldown } = useCooldown(30);

  useEffect(() => {
    if (!open) return;
    setSelectedUser(null);
    setManualMode(false);
    setEmail("");
    const defaultRole = assignableRoles.find((r) => r.slug === "staff") || assignableRoles[0];
    setRoleId(defaultRole?.id ?? "");
    setOtp("");
    setOtpSent(false);
    setError("");
    setInfo("");

    let active = true;
    setLoadingUsers(true);
    usersApi
      .list({ page_size: 100 })
      .then((data) => {
        if (!active) return;
        const { items } = unwrapListResponse(data);
        setUsersList(
          items.filter((u) => {
            const slug = u.role?.slug;
            if (slug === "superadmin") return false;
            if (!isSuperadmin && slug === "admin") return false;
            return true;
          })
        );
      })
      .catch(() => {
        if (active) setUsersList([]);
      })
      .finally(() => {
        if (active) setLoadingUsers(false);
      });

    return () => {
      active = false;
    };
  }, [open, assignableRoles, isSuperadmin, currentUserId]);

  const handleClose = () => {
    if (submitting) return;
    onClose();
  };

  const handleUserSelect = (_event, userOption) => {
    setSelectedUser(userOption);
    setEmail(userOption?.email || "");
    setError("");
  };

  const handleSendOtp = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError(
        manualMode
          ? "Staff email is required."
          : "Please select a user by name or username."
      );
      return;
    }
    if (!roleId) {
      setError("Please select a Staff role.");
      return;
    }

    setSubmitting(true);
    setError("");
    setInfo("");
    try {
      await sendOtpApi({ email: trimmedEmail, purpose: "staff_assign" });
      setOtpSent(true);
      startCooldown(30);
      setInfo(`Verification OTP sent to ${trimmedEmail}. Ask the user for the code to confirm.`);
    } catch (err) {
      const retryAfter = err?.response?.data?.retry_after;
      if (retryAfter) startCooldown(retryAfter);
      setError(getApiErrorMessage(err, "Failed to send verification OTP."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignSubmit = async (event) => {
    event.preventDefault();
    if (otp.trim().length !== 6) {
      setError("Please enter the 6-digit OTP sent to the staff member's email.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const result = await assignStaffWithOtpApi({
        email: email.trim(),
        otp: otp.trim(),
        role_id: roleId,
      });
      onAssigned?.(result.message || "Staff role assigned successfully.");
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to verify OTP and assign staff role."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={handleClose}
      PaperProps={{ component: "form", onSubmit: handleAssignSubmit, sx: { width: { xs: "100%", sm: 480 }, display: "flex", flexDirection: "column" } }}
    >
      <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem", flexShrink: 0 }}>
        Assign Staff Role (Email OTP Verification)
      </Box>
      <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
        <Stack spacing={2}>
            {error ? <Alert severity="error">{error}</Alert> : null}
            {info ? <Alert severity="info">{info}</Alert> : null}

            {!manualMode ? (
              <Box>
                <Autocomplete
                  options={usersList}
                  loading={loadingUsers}
                  value={selectedUser}
                  onChange={handleUserSelect}
                  disabled={otpSent}
                  getOptionLabel={formatUserOption}
                  filterOptions={(options, { inputValue }) => {
                    const q = inputValue.trim().toLowerCase();
                    if (!q) return options;
                    return options.filter(
                      (u) =>
                        (u.full_name || "").toLowerCase().includes(q) ||
                        (u.username || "").toLowerCase().includes(q) ||
                        (u.email || "").toLowerCase().includes(q)
                    );
                  }}
                  isOptionEqualToValue={(option, value) => option.id === value?.id}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      size="small"
                      label="Select User (Name or Username)"
                      placeholder="Search by name or username..."
                    />
                  )}
                />
                {selectedUser ? (
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: "block" }}>
                    OTP will be sent to: <strong>{selectedUser.email}</strong>
                  </Typography>
                ) : null}
              </Box>
            ) : (
              <TextField
                fullWidth
                required
                type="email"
                size="small"
                label="New Staff Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={otpSent}
              />
            )}

            {!otpSent ? (
              <Button
                size="small"
                onClick={() => {
                  setManualMode((prev) => !prev);
                  setSelectedUser(null);
                  setEmail("");
                  setError("");
                }}
                sx={{ alignSelf: "flex-start" }}
              >
                {manualMode ? "Select existing user by name instead" : "User not listed? Enter new email"}
              </Button>
            ) : null}

            <TextField
              fullWidth
              select
              required
              size="small"
              label="Role"
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
            >
              {assignableRoles.map((role) => (
                <MenuItem key={role.id} value={role.id}>
                  {role.name}
                </MenuItem>
              ))}
            </TextField>

            {!otpSent ? (
              <Button
                variant="outlined"
                onClick={handleSendOtp}
                disabled={submitting}
                startIcon={submitting ? <CircularProgress size={16} /> : null}
              >
                {submitting ? "Sending OTP..." : "Send OTP to User's Email"}
              </Button>
            ) : (
              <>
                <TextField
                  fullWidth
                  required
                  size="small"
                  label="6-Digit OTP"
                  inputProps={{ maxLength: 6 }}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                />
                <Button
                  size="small"
                  onClick={handleSendOtp}
                  disabled={submitting || isCoolingDown}
                  sx={{ alignSelf: "flex-start" }}
                >
                  {isCoolingDown ? `Resend OTP (${secondsLeft}s)` : "Resend OTP"}
                </Button>
              </>
            )}
        </Stack>
      </Box>
      <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default", flexShrink: 0 }}>
        <Button variant="outlined" onClick={handleClose} disabled={submitting}>
          Cancel
        </Button>
        {otpSent ? (
          <Button
            type="submit"
            variant="contained"
            disabled={submitting}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
          >
            {submitting ? "Assigning..." : "Confirm OTP & Assign Role"}
          </Button>
        ) : null}
      </Stack>
    </Drawer>
  );
}
