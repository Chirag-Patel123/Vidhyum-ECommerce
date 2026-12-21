import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  Grid2 as Grid,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { IconLock, IconRefresh, IconShieldCheck, IconUserEdit } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { changePasswordApi, updateMeApi } from "@/features/auth/api/auth.api";
import { getApiErrorMessage } from "@/shared/api/client";
import { pullFrappeProfileApi, syncFrappeProfileApi } from "@/features/frappe/api/frappe.api";
import { sessionsApi } from "@/features/users/api/sessions.api";
import DashboardCard from "@/shared/components/DashboardCard";
import { useAuth } from "@/features/auth/context/AuthContext";

function getInitials(name) {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfilePage() {
  const { user, refreshProfile } = useAuth();

  const [profileForm, setProfileForm] = useState({
    full_name: "",
    username: "",
    phone: "",
    gender: "",
    birth_date: "",
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSyncing, setProfileSyncing] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState({ type: "", message: "" });

  const [passwordForm, setPasswordForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState({ type: "", message: "" });
  const [sessionInfo, setSessionInfo] = useState(null);

  useEffect(() => {
    sessionsApi
      .getMySessions()
      .then((res) => setSessionInfo(res))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) {
      setProfileForm({
        full_name: user.full_name || "",
        username: user.username || "",
        phone: user.phone || "",
        gender: user.gender || "",
        birth_date: user.birth_date || "",
      });
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    pullFrappeProfileApi()
      .then((res) => {
        if (active && res?.updated) {
          refreshProfile();
        }
      })
      .catch(() => {
        // Silently ignore if user does not exist in Frappe
      });
    return () => {
      active = false;
    };
  }, [refreshProfile]);

  const handlePullFromFrappe = async () => {
    setProfileSyncing(true);
    setProfileFeedback({ type: "", message: "" });
    try {
      const res = await pullFrappeProfileApi();
      await refreshProfile();
      setProfileFeedback({
        type: "success",
        message: res?.updated
          ? "Profile updated from Frappe."
          : "Profile is already up to date with Frappe.",
      });
    } catch (err) {
      setProfileFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to pull profile from Frappe."),
      });
    } finally {
      setProfileSyncing(false);
    }
  };

  const handleProfileChange = (field) => (e) => {
    setProfileForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handlePasswordChange = (field) => (e) => {
    setPasswordForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!profileForm.full_name.trim()) {
      setProfileFeedback({ type: "error", message: "Full name cannot be blank." });
      return;
    }
    if (!profileForm.username.trim()) {
      setProfileFeedback({ type: "error", message: "Username is required." });
      return;
    }

    setProfileSaving(true);
    setProfileFeedback({ type: "", message: "" });
    try {
      const trimmedName = profileForm.full_name.trim();
      const trimmedUsername = profileForm.username.trim();
      const trimmedPhone = profileForm.phone.trim();
      const trimmedGender = profileForm.gender.trim();
      const birthDate = profileForm.birth_date || null;

      await updateMeApi({
        full_name: trimmedName,
        username: trimmedUsername,
        phone: trimmedPhone,
        gender: trimmedGender,
        birth_date: birthDate,
      });
      await refreshProfile();

      const parts = trimmedName.split(/\s+/).filter(Boolean);
      const firstName = parts[0] || "";
      const middleName = parts.length > 2 ? parts.slice(1, -1).join(" ") : "";
      const lastName = parts.length > 1 ? parts[parts.length - 1] : "";

      try {
        await syncFrappeProfileApi({
          first_name: firstName,
          middle_name: middleName,
          last_name: lastName,
          username: trimmedUsername,
          phone: trimmedPhone,
          gender: trimmedGender,
          birth_date: birthDate,
        });
        setProfileFeedback({
          type: "success",
          message: "Profile updated and synced with Frappe.",
        });
      } catch (frappeErr) {
        setProfileFeedback({
          type: "warning",
          message: `Profile saved locally, but Frappe sync failed: ${getApiErrorMessage(
            frappeErr,
            "User not found in Frappe."
          )}`,
        });
      }
    } catch (err) {
      setProfileFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to update profile."),
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (!passwordForm.current_password) {
      setPasswordFeedback({ type: "error", message: "Current password is required." });
      return;
    }
    if (passwordForm.new_password.length < 8) {
      setPasswordFeedback({
        type: "error",
        message: "New password must be at least 8 characters long.",
      });
      return;
    }
    if (passwordForm.new_password !== passwordForm.confirm_password) {
      setPasswordFeedback({ type: "error", message: "New passwords do not match." });
      return;
    }

    setPasswordSaving(true);
    setPasswordFeedback({ type: "", message: "" });
    try {
      await changePasswordApi(passwordForm);
      setPasswordForm({
        current_password: "",
        new_password: "",
        confirm_password: "",
      });
      setPasswordFeedback({ type: "success", message: "Password changed successfully." });
    } catch (err) {
      setPasswordFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to change password."),
      });
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" fontWeight={700}>
          My Profile
        </Typography>
        <Typography variant="body1" color="text.secondary" mt={0.5}>
          Manage your personal details, password, and inspect your assigned RBAC permissions.
        </Typography>
      </Box>

      <Grid container spacing={3}>
        {/* Account Overview & RBAC Permissions */}
        <Grid size={{ xs: 12, md: 5 }}>
          <DashboardCard title="Account & Access" subtitle="Read-only RBAC role and permissions">
            <Stack spacing={2.5}>
              <Stack direction="row" spacing={2} alignItems="center">
                <Avatar
                  src={user?.avatar_url || undefined}
                  alt={user?.full_name || "User"}
                  sx={{
                    width: 64,
                    height: 64,
                    bgcolor: "primary.main",
                    fontSize: "1.25rem",
                    fontWeight: 700,
                  }}
                >
                  {getInitials(user?.full_name)}
                </Avatar>
                <Box minWidth={0}>
                  <Typography variant="h5" fontWeight={700} noWrap>
                    {user?.full_name}
                  </Typography>
                  <Typography variant="body1" color="text.secondary" noWrap>
                    {user?.email}
                  </Typography>
                  <Stack direction="row" spacing={1} mt={1}>
                    <Chip
                      label={user?.is_active ? "Active" : "Inactive"}
                      size="small"
                      sx={{
                        bgcolor: user?.is_active ? "success.light" : "error.light",
                        color: user?.is_active ? "success.dark" : "error.dark",
                      }}
                    />
                    <Chip
                      icon={<IconShieldCheck size={14} />}
                      label={user?.role?.name || "User"}
                      size="small"
                      sx={{
                        bgcolor: "primary.light",
                        color: "primary.main",
                      }}
                    />
                  </Stack>
                </Box>
              </Stack>

              <Divider />

              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={0.5}>
                  Assigned Role
                </Typography>
                <Typography variant="body1" color="text.secondary">
                  {user?.role?.name || "User"}{" "}
                  {user?.role?.slug ? `(${user.role.slug})` : ""}
                </Typography>
              </Box>

              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  Effective Permissions ({user?.permissions?.length || 0})
                </Typography>
                {user?.permissions?.length ? (
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    {user.permissions.map((perm) => (
                      <Chip
                        key={perm}
                        label={perm}
                        size="small"
                        sx={{
                          bgcolor: "secondary.light",
                          color: "secondary.dark",
                          fontSize: "12px",
                        }}
                      />
                    ))}
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    No permissions assigned.
                  </Typography>
                )}
              </Box>
            </Stack>
          </DashboardCard>
        </Grid>

        {/* Edit Profile & Change Password */}
        <Grid size={{ xs: 12, md: 7 }}>
          <Stack spacing={3}>
            <DashboardCard
              title="Edit Profile"
              subtitle="Update your name, contact phone, and department"
              action={<IconUserEdit size={20} color="#5D87FF" />}
            >
              {profileFeedback.message ? (
                <Alert severity={profileFeedback.type} sx={{ mb: 2 }}>
                  {profileFeedback.message}
                </Alert>
              ) : null}

              <Box component="form" onSubmit={handleProfileSubmit} noValidate>
                <Stack spacing={2}>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                      Full Name
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      value={profileForm.full_name}
                      onChange={handleProfileChange("full_name")}
                      required
                    />
                  </Box>

                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                        Username
                      </Typography>
                      <TextField
                        fullWidth
                        required
                        size="small"
                        placeholder="Enter username"
                        value={profileForm.username}
                        onChange={handleProfileChange("username")}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                        Phone
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        placeholder="+1-555-0100"
                        value={profileForm.phone}
                        onChange={handleProfileChange("phone")}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                        Gender
                      </Typography>
                      <TextField
                        fullWidth
                        select
                        size="small"
                        value={profileForm.gender}
                        onChange={handleProfileChange("gender")}
                      >
                        <MenuItem value="">Not specified</MenuItem>
                        <MenuItem value="Male">Male</MenuItem>
                        <MenuItem value="Female">Female</MenuItem>
                        <MenuItem value="Other">Other</MenuItem>
                        <MenuItem value="Prefer not to say">Prefer not to say</MenuItem>
                      </TextField>
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                        Date of Birth
                      </Typography>
                      <TextField
                        fullWidth
                        type="date"
                        size="small"
                        InputLabelProps={{ shrink: true }}
                        value={profileForm.birth_date}
                        onChange={handleProfileChange("birth_date")}
                      />
                    </Grid>
                  </Grid>

                  <Box display="flex" justifyContent="flex-end" gap={1.5} flexWrap="wrap">
                    <Button
                      variant="outlined"
                      startIcon={<IconRefresh size={16} />}
                      onClick={handlePullFromFrappe}
                      disabled={profileSaving || profileSyncing}
                    >
                      {profileSyncing ? "Syncing..." : "Sync from Frappe"}
                    </Button>
                    <Button
                      type="submit"
                      variant="contained"
                      disabled={profileSaving || profileSyncing}
                    >
                      {profileSaving ? "Saving..." : "Save Changes"}
                    </Button>
                  </Box>
                </Stack>
              </Box>
            </DashboardCard>

            <DashboardCard
              title="Change Password"
              subtitle="Use at least 8 characters for your new password"
              action={<IconLock size={20} color="#5D87FF" />}
            >
              {passwordFeedback.message ? (
                <Alert severity={passwordFeedback.type} sx={{ mb: 2 }}>
                  {passwordFeedback.message}
                </Alert>
              ) : null}

              <Box component="form" onSubmit={handlePasswordSubmit} noValidate>
                <Stack spacing={2}>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                      Current Password
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      type="password"
                      value={passwordForm.current_password}
                      onChange={handlePasswordChange("current_password")}
                      autoComplete="current-password"
                      required
                    />
                  </Box>

                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                        New Password
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="password"
                        value={passwordForm.new_password}
                        onChange={handlePasswordChange("new_password")}
                        autoComplete="new-password"
                        required
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Typography variant="subtitle2" fontWeight={600} mb={0.75}>
                        Confirm New Password
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="password"
                        value={passwordForm.confirm_password}
                        onChange={handlePasswordChange("confirm_password")}
                        autoComplete="new-password"
                        required
                      />
                    </Grid>
                  </Grid>

                  <Box display="flex" justifyContent="flex-end">
                    <Button type="submit" variant="contained" disabled={passwordSaving}>
                      {passwordSaving ? "Updating..." : "Update Password"}
                    </Button>
                  </Box>
                </Stack>
              </Box>
            </DashboardCard>

            <DashboardCard
              title="Login History & Active Sessions"
              subtitle={`${sessionInfo?.active_sessions ?? 0} active refresh token session(s)`}
              action={
                <Chip
                  size="small"
                  color="success"
                  variant="outlined"
                  label={`${sessionInfo?.active_sessions ?? 0} Active`}
                />
              }
            >
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>IP Address</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Browser / Device</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Time</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(sessionInfo?.logins || []).length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} align="center">
                          <Typography variant="body2" color="text.secondary" py={2}>
                            No login history recorded yet.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      sessionInfo.logins.slice(0, 8).map((entry) => (
                        <TableRow key={entry.id} hover>
                          <TableCell>
                            <Typography variant="caption" fontWeight={600}>
                              {entry.ip_address}
                            </Typography>
                          </TableCell>
                          <TableCell sx={{ maxWidth: 260 }}>
                            <Typography variant="caption" color="text.secondary" noWrap display="block">
                              {entry.user_agent}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="caption" color="text.secondary">
                              {new Date(entry.created_at).toLocaleString()}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </DashboardCard>
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  );
}
