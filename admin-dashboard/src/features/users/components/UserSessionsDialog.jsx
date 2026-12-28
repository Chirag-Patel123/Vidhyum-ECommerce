import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { IconLogout } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { sessionsApi } from "@/features/users/api/sessions.api";

export default function UserSessionsDialog({ open, onClose, user, isSuperadmin, onRevoked }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState("");

  const loadSessions = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const res = await sessionsApi.getUserSessions(user.id);
      setData(res);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load session history."));
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (open && user?.id) {
      loadSessions();
    }
  }, [open, user?.id, loadSessions]);

  const handleRevokeAll = async () => {
    if (!user?.id) return;
    setRevoking(true);
    setError("");
    try {
      const res = await sessionsApi.revokeUserSessions(user.id);
      setData((prev) => (prev ? { ...prev, active_sessions: 0 } : prev));
      if (onRevoked) {
        onRevoked(`Revoked ${res.revoked_count} active session(s) for ${user.email}.`);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to revoke sessions."));
    } finally {
      setRevoking(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{ sx: { width: { xs: "100%", sm: 680 }, display: "flex", flexDirection: "column" } }}
    >
      <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", flexShrink: 0 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
          <Box>
            <Typography variant="h6" fontWeight={700}>
              Session History &amp; Force Logout
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {user?.full_name || user?.email} ({user?.email})
            </Typography>
          </Box>
          {data && (
            <Chip
              size="small"
              color={data.active_sessions > 0 ? "success" : "default"}
              label={`${data.active_sessions} Active Session(s)`}
            />
          )}
        </Stack>
      </Box>
      <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {loading ? (
          <Box display="flex" justifyContent="center" py={4}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>IP Address</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Browser / Device</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Login Time</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(data?.logins || []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} align="center">
                      <Typography variant="body2" color="text.secondary" py={3}>
                        No login events recorded for this user yet.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  data.logins.map((entry) => (
                    <TableRow key={entry.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {entry.ip_address}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 340 }}>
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
        )}
      </Box>
      <Stack direction="row" justifyContent="space-between" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default", flexShrink: 0 }}>
        <Button variant="outlined" onClick={onClose}>Close</Button>
        {isSuperadmin && (
          <Button
            color="error"
            variant="contained"
            startIcon={<IconLogout size={16} />}
            disabled={revoking || loading || !data?.active_sessions}
            onClick={handleRevokeAll}
          >
            {revoking ? "Revoking..." : "Revoke All Sessions"}
          </Button>
        )}
      </Stack>
    </Drawer>
  );
}
