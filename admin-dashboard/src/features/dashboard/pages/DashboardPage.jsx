import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid2 as Grid,
  Stack,
  Typography,
} from "@mui/material";
import {
  IconActivity,
  IconRefresh,
  IconUserCheck,
  IconUserOff,
  IconUsers,
} from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { getDashboardStatsApi } from "@/features/dashboard/api/dashboard.api";
import SalesDashboardSection from "@/features/dashboard/components/SalesDashboardSection";
import { getApiErrorMessage } from "@/shared/api/client";
import DashboardCard from "@/shared/components/DashboardCard";
import KpiCard from "@/shared/components/KpiCard";
import { getRoleChipStyle } from "@/shared/rbac/rbacHelpers";

const TIMELINE_DOT_COLORS = ["#5D87FF", "#49BEFF", "#13DEB9", "#FFAE1F", "#FA896B"];

export default function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const canViewRolesOverview = hasPermission("roles.view");
  const canViewRecentActivity = hasPermission("audit.view");
  const canViewSales = hasPermission("orders.view");
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getDashboardStatsApi();
      setStats(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load dashboard metrics."));
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRefreshAll = useCallback(() => {
    fetchStats();
    setRefreshTrigger((prev) => prev + 1);
  }, [fetchStats]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const totalUsers = stats?.total_users ?? 0;
  const activeUsers = stats?.active_users ?? 0;
  const inactiveUsers = stats?.inactive_users ?? 0;
  const activeRate = totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0;

  if (loading && !stats) {
    return (
      <Box sx={{ py: 10, display: "flex", justifyContent: "center" }}>
        <CircularProgress color="primary" />
      </Box>
    );
  }

  return (
    <Box>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "flex-start", sm: "center" }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h4" fontWeight={700}>
            Dashboard
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Live overview of sales, accounts, and recent activity.
          </Typography>
        </Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<IconRefresh size={16} />}
          onClick={handleRefreshAll}
          disabled={loading}
        >
          Refresh
        </Button>
      </Stack>

      {error ? (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          action={
            <Button
              color="inherit"
              size="small"
              startIcon={<IconRefresh size={16} />}
              onClick={fetchStats}
            >
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}

      <Grid container spacing={3}>
        {!canViewRolesOverview && !canViewRecentActivity && !canViewSales ? (
          <Grid size={{ xs: 12 }}>
            <DashboardCard
              title={`Welcome, ${user?.full_name || "User"}`}
              subtitle={user?.email || ""}
              action={
                <Chip
                  size="small"
                  label={user?.role?.name || "Buyer"}
                  sx={{
                    fontWeight: 600,
                    bgcolor: getRoleChipStyle(user?.role?.slug).bg,
                    color: getRoleChipStyle(user?.role?.slug).color,
                  }}
                />
              }
            >
              <Stack direction={{ xs: "column", sm: "row" }} spacing={3} alignItems={{ sm: "center" }}>
                <Box>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Role
                  </Typography>
                  <Typography variant="subtitle2" fontWeight={600}>
                    {user?.role?.name || "Buyer"}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Department
                  </Typography>
                  <Typography variant="subtitle2" fontWeight={600}>
                    {user?.department || "General"}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Status
                  </Typography>
                  <Typography variant="subtitle2" fontWeight={600} color="success.main">
                    {user?.is_active !== false ? "Active" : "Inactive"}
                  </Typography>
                </Box>
              </Stack>
            </DashboardCard>
          </Grid>
        ) : null}

        {/* Core User / Account KPI Cards */}
        {canViewRolesOverview ? (
          <>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <KpiCard
                label="Total Users"
                value={totalUsers}
                icon={<IconUsers size={22} color="#1D4ED8" />}
                iconBg="#EFF6FF"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <KpiCard
                label="Active Users"
                value={activeUsers}
                color="success.main"
                icon={<IconUserCheck size={22} color="#047857" />}
                iconBg="#ECFDF5"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <KpiCard
                label="Active Rate"
                value={`${activeRate}%`}
                color="primary.main"
                icon={<IconActivity size={22} color="#0369A1" />}
                iconBg="#E0F2FE"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <KpiCard
                label="Inactive Users"
                value={inactiveUsers}
                color="text.secondary"
                icon={<IconUserOff size={22} color="#64748B" />}
                iconBg="#F1F5F9"
              />
            </Grid>
          </>
        ) : null}

        {/* Live Sales Overview */}
        {canViewSales ? (
          <SalesDashboardSection totalUsers={totalUsers} refreshTrigger={refreshTrigger} />
        ) : null}

        {/* Recent Activity Timeline */}
        {canViewRecentActivity ? (
          <Grid size={{ xs: 12 }}>
            <DashboardCard title="Recent Activity">
              {stats?.recent_activity?.length ? (
                <Stack spacing={2}>
                  {stats.recent_activity.slice(0, 6).map((event, idx) => {
                    const dotColor = TIMELINE_DOT_COLORS[idx % TIMELINE_DOT_COLORS.length];
                    const isLast = idx === Math.min(5, stats.recent_activity.length - 1);
                    const timeStr = new Date(event.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    });

                    return (
                      <Stack key={event.id} direction="row" spacing={1.75} alignItems="stretch">
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ width: 56, flexShrink: 0, pt: 0.25, fontWeight: 500 }}
                        >
                          {timeStr}
                        </Typography>

                        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                          <Box
                            sx={{
                              width: 12,
                              height: 12,
                              borderRadius: "50%",
                              border: `2.5px solid ${dotColor}`,
                              bgcolor: "background.paper",
                              mt: 0.4,
                              flexShrink: 0,
                            }}
                          />
                          {!isLast && (
                            <Box
                              sx={{
                                width: "2px",
                                flexGrow: 1,
                                bgcolor: "divider",
                                minHeight: 24,
                                mt: 0.5,
                              }}
                            />
                          )}
                        </Box>

                        <Box sx={{ pb: isLast ? 0 : 1 }}>
                          <Typography variant="subtitle2" fontWeight={600} lineHeight={1.3}>
                            {event.action.replace(/_/g, " ")}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {event.actor?.email || "System"} · {event.target_label || event.target_type}
                          </Typography>
                        </Box>
                      </Stack>
                    );
                  })}
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No recent activity recorded yet.
                </Typography>
              )}
            </DashboardCard>
          </Grid>
        ) : null}
      </Grid>
    </Box>
  );
}
