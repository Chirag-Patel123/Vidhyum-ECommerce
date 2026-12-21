import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Fab,
  Grid2 as Grid,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import {
  IconArrowUpLeft,
  IconChartBar,
  IconPlus,
  IconRefresh,
  IconShieldCheck,
  IconUsers,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import Chart from "react-apexcharts";
import { Link } from "react-router-dom";
import { getApiErrorMessage } from "@/shared/api/client";
import { getDashboardStatsApi } from "@/features/dashboard/api/dashboard.api";
import SalesDashboardSection from "@/features/dashboard/components/SalesDashboardSection";
import CreateIssueModal from "@/features/frappe/components/CreateIssueModal";
import DashboardCard from "@/shared/components/DashboardCard";
import FileUploader from "@/features/frappe/components/FileUploader";
import FrappeIssuesDashboard from "@/features/frappe/components/FrappeIssuesDashboard";
import FrappeTodosDashboard from "@/features/frappe/components/FrappeTodosDashboard";
import SendNotification from "@/features/notifications/components/SendNotification";
import { useAuth } from "@/features/auth/context/AuthContext";
import { getRoleChipStyle } from "@/shared/rbac/rbacHelpers";

const TIMELINE_DOT_COLORS = ["#5D87FF", "#49BEFF", "#13DEB9", "#FFAE1F", "#FA896B"];

const ROLE_SCOPE_MAP = {
  superadmin: { scope: "Full Governance & All Modules", tier: "Critical", tierColor: "#5D87FF" },
  admin: { scope: "Users, Audit Logs & Operations", tier: "High", tierColor: "#49BEFF" },
  "warehouse-manager": { scope: "Warehouse Stock & Dispatch", tier: "Operations", tierColor: "#13DEB9" },
  "sku-manager": { scope: "Product SKUs & Variants", tier: "Catalog", tierColor: "#FFAE1F" },
  materials: { scope: "Raw Materials & Supply", tier: "Supply", tierColor: "#FA896B" },
  accountant: { scope: "Billing, Ledgers & Orders", tier: "Finance", tierColor: "#539BFF" },
  staff: { scope: "General Staff & Operations View", tier: "Staff", tierColor: "#49BEFF" },
  buyer: { scope: "Catalog View & Purchase Orders", tier: "Standard", tierColor: "#0F9D84" },
};

export default function DashboardPage() {
  const theme = useTheme();
  const { user, hasPermission } = useAuth();
  const canViewRolesOverview = hasPermission("roles.view");
  const canViewRecentActivity = hasPermission("audit.view");
  const canViewSales = hasPermission("orders.view");
  const [stats, setStats] = useState(null);
  const [chartMode, setChartMode] = useState("users");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [roleScopeFilter, setRoleScopeFilter] = useState("all");
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issuesRefreshTrigger, setIssuesRefreshTrigger] = useState(0);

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

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const totalUsers = stats?.total_users ?? 0;
  const activeUsers = stats?.active_users ?? 0;
  const inactiveUsers = stats?.inactive_users ?? 0;
  const activeRate = totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0;

  const filteredRoles = useMemo(() => {
    const allRoles = stats?.users_by_role || [];
    if (roleScopeFilter === "governance") {
      return allRoles.filter((r) => ["superadmin", "admin"].includes(r.slug));
    }
    if (roleScopeFilter === "operations") {
      return allRoles.filter((r) => !["superadmin", "admin"].includes(r.slug));
    }
    return allRoles;
  }, [stats, roleScopeFilter]);

  // 1. Modernize Bar Chart (SalesOverview equivalent)
  const barChartOptions = useMemo(
    () => ({
      chart: {
        type: "bar",
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        foreColor: "#adb0bb",
        toolbar: { show: true },
        height: 350,
      },
      colors: [theme.palette.primary.main, theme.palette.secondary.main],
      plotOptions: {
        bar: {
          horizontal: false,
          barHeight: "60%",
          columnWidth: "42%",
          borderRadius: [6],
          borderRadiusApplication: "end",
          borderRadiusWhenStacked: "all",
        },
      },
      stroke: {
        show: true,
        width: 5,
        lineCap: "butt",
        colors: ["transparent"],
      },
      dataLabels: { enabled: false },
      legend: { show: true, position: "top", horizontalAlign: "left" },
      grid: {
        borderColor: "rgba(0,0,0,0.08)",
        strokeDashArray: 3,
        xaxis: { lines: { show: false } },
      },
      yaxis: { tickAmount: 4, min: 0 },
      xaxis: {
        categories: filteredRoles.map((r) => r.name),
        axisBorder: { show: false },
      },
      tooltip: {
        theme: "dark",
        fillSeriesColor: false,
      },
    }),
    [filteredRoles, theme]
  );

  const barChartSeries = useMemo(
    () => [
      {
        name: "Assigned Users",
        data: filteredRoles.map((r) => r.count),
      },
      {
        name: "Role Share (%)",
        data: filteredRoles.map((r) =>
          totalUsers > 0 ? Math.round((r.count / totalUsers) * 100) : 0
        ),
      },
    ],
    [filteredRoles, totalUsers]
  );

  // 2. Modernize Donut Chart (YearlyBreakup equivalent)
  const donutOptions = useMemo(
    () => ({
      chart: {
        type: "donut",
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        foreColor: "#adb0bb",
        toolbar: { show: false },
        height: 155,
      },
      colors: [theme.palette.primary.main, "#ECF2FF", theme.palette.secondary.main],
      plotOptions: {
        pie: {
          startAngle: 0,
          endAngle: 360,
          donut: {
            size: "75%",
            background: "transparent",
          },
        },
      },
      tooltip: { theme: "dark", fillSeriesColor: false },
      stroke: { show: false },
      dataLabels: { enabled: false },
      legend: { show: false },
      labels: ["Active Accounts", "Inactive Accounts"],
    }),
    [theme]
  );

  const donutSeries = useMemo(
    () => (totalUsers > 0 ? [activeUsers, inactiveUsers] : [1, 0]),
    [activeUsers, inactiveUsers, totalUsers]
  );

  // 3. Modernize Sparkline Area Chart (MonthlyEarnings equivalent)
  const sparklineOptions = useMemo(
    () => ({
      chart: {
        type: "area",
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        foreColor: "#adb0bb",
        toolbar: { show: false },
        height: 60,
        sparkline: { enabled: true },
        group: "sparklines",
      },
      stroke: { curve: "smooth", width: 2 },
      fill: {
        colors: ["#E8F7FF"],
        type: "solid",
        opacity: 0.45,
      },
      markers: { size: 0 },
      tooltip: { theme: "dark", x: { show: false } },
    }),
    []
  );

  const sparklineSeries = useMemo(() => {
    const counts = (stats?.users_by_role || []).map((r) => r.count);
    return [
      {
        name: "Users",
        color: "#49BEFF",
        data: counts.length >= 2 ? counts : [1, 3, 2, 4, 3, 5, Math.max(1, totalUsers)],
      },
    ];
  }, [stats, totalUsers]);

  if (loading && !stats) {
    return (
      <Box sx={{ py: 10, display: "flex", justifyContent: "center" }}>
        <CircularProgress color="primary" />
      </Box>
    );
  }

  return (
    <Box>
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
        {!canViewRolesOverview && !canViewRecentActivity ? (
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

        {canViewSales && chartMode === "sales" ? (
          <SalesDashboardSection
            totalUsers={totalUsers}
            chartMode={chartMode}
            onChangeMode={setChartMode}
          />
        ) : (
          <>
            {canViewRolesOverview ? (
              <>
                {/* Row 1 Left: User & Role Overview Bar Chart (SalesOverview layout) */}
                <Grid size={{ xs: 12, lg: 8 }}>
              <DashboardCard
                title="User & Role Overview"
                subtitle={`Signed in as ${user?.full_name || "User"} (${user?.role?.name || "Buyer"})`}
                action={
                  <Select
                    size="small"
                    value={roleScopeFilter}
                    onChange={(e) => setRoleScopeFilter(e.target.value)}
                    sx={{ minWidth: 165 }}
                  >
                    <MenuItem value="all">All 7 User Types</MenuItem>
                    <MenuItem value="operations">Operations &amp; Buyer</MenuItem>
                    <MenuItem value="governance">Admin &amp; Superadmin</MenuItem>
                  </Select>
                }
              >
                <Chart
                  options={barChartOptions}
                  series={barChartSeries}
                  type="bar"
                  height="310px"
                />

                {canViewSales && (
                  <Box display="flex" justifyContent="center" mt={2}>
                    <ToggleButtonGroup
                      size="small"
                      exclusive
                      color="primary"
                      value={chartMode}
                      onChange={(_, next) => {
                        if (next) setChartMode(next);
                      }}
                    >
                      <ToggleButton value="users" sx={{ px: 2.5, textTransform: "none", fontWeight: 600 }}>
                        <IconUsers size={16} style={{ marginRight: 6 }} />
                        Users
                      </ToggleButton>
                      <ToggleButton value="sales" sx={{ px: 2.5, textTransform: "none", fontWeight: 600 }}>
                        <IconChartBar size={16} style={{ marginRight: 6 }} />
                        Sales
                      </ToggleButton>
                    </ToggleButtonGroup>
                  </Box>
                )}
              </DashboardCard>
            </Grid>

        {/* Row 1 Right: YearlyBreakup + MonthlyEarnings equivalent cards */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12 }}>
              <DashboardCard title="Account Status Breakup">
                <Grid container spacing={2} alignItems="center">
                  <Grid size={{ xs: 7 }}>
                    <Typography variant="h3" fontWeight={700}>
                      {totalUsers} Users
                    </Typography>
                    <Stack direction="row" spacing={1} mt={1} alignItems="center">
                      <Avatar sx={{ bgcolor: "#E6FFFA", width: 27, height: 27 }}>
                        <IconArrowUpLeft width={18} color="#39B69A" />
                      </Avatar>
                      <Typography variant="subtitle2" fontWeight={600}>
                        {activeRate}%
                      </Typography>
                      <Typography variant="subtitle2" color="text.secondary">
                        active rate
                      </Typography>
                    </Stack>
                    <Stack spacing={1.5} mt={3} direction="row">
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Avatar
                          sx={{ width: 9, height: 9, bgcolor: "primary.main", svg: { display: "none" } }}
                        />
                        <Typography variant="subtitle2" color="text.secondary">
                          Active ({activeUsers})
                        </Typography>
                      </Stack>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Avatar
                          sx={{ width: 9, height: 9, bgcolor: "#ECF2FF", svg: { display: "none" } }}
                        />
                        <Typography variant="subtitle2" color="text.secondary">
                          Inactive ({inactiveUsers})
                        </Typography>
                      </Stack>
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 5 }}>
                    <Chart
                      options={donutOptions}
                      series={donutSeries}
                      type="donut"
                      height="150px"
                    />
                  </Grid>
                </Grid>
              </DashboardCard>
            </Grid>

            <Grid size={{ xs: 12 }}>
              <DashboardCard
                title="RBAC Role Coverage"
                action={
                  <Fab color="secondary" size="medium" sx={{ color: "#ffffff", boxShadow: "none" }}>
                    <IconShieldCheck width={22} />
                  </Fab>
                }
                footer={
                  <Chart
                    options={sparklineOptions}
                    series={sparklineSeries}
                    type="area"
                    height="60px"
                  />
                }
              >
                <Typography variant="h3" fontWeight={700} mt="-12px">
                  {stats?.total_roles ?? 7} Active Roles
                </Typography>
                <Stack direction="row" spacing={1} my={1} alignItems="center">
                  <Avatar sx={{ bgcolor: "#E6FFFA", width: 27, height: 27 }}>
                    <IconArrowUpLeft width={18} color="#39B69A" />
                  </Avatar>
                  <Typography variant="subtitle2" fontWeight={600}>
                    {user?.permissions?.length ?? 0} perms
                  </Typography>
                  <Typography variant="subtitle2" color="text.secondary">
                    in your role ({user?.role?.name || "Buyer"})
                  </Typography>
                </Stack>
              </DashboardCard>
            </Grid>
          </Grid>
        </Grid>
          </>
        ) : null}

        {/* Row 2 Left: Recent Activity Timeline (RecentTransactions equivalent) */}
        {canViewRecentActivity ? (
          <Grid size={{ xs: 12, lg: canViewRolesOverview ? 4 : 12 }}>
          <DashboardCard
            title="Recent Activity"
            action={
              <Button size="small" startIcon={<IconRefresh size={15} />} onClick={fetchStats}>
                Refresh
              </Button>
            }
          >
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
                            bgcolor: "#ffffff",
                            mt: 0.4,
                            flexShrink: 0,
                          }}
                        />
                        {!isLast && (
                          <Box
                            sx={{
                              width: "2px",
                              flexGrow: 1,
                              bgcolor: "#E5EAEF",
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

        {/* Row 2 Right: User Types & Role Matrix Table (ProductPerformance equivalent) */}
        {canViewRolesOverview ? (
          <Grid size={{ xs: 12, lg: canViewRecentActivity ? 8 : 12 }}>
          <DashboardCard
            title="User Types & Role Directory"
            action={
              <Stack direction="row" spacing={1}>
                {hasPermission("users.view") && (
                  <Button component={Link} to="/users" variant="outlined" size="small">
                    Manage Users
                  </Button>
                )}
                {hasPermission("roles.view") && (
                  <Button component={Link} to="/roles" variant="contained" size="small">
                    Role Matrix
                  </Button>
                )}
              </Stack>
            }
          >
            <Box sx={{ overflow: "auto", width: { xs: "280px", sm: "auto" } }}>
              <TableContainer>
                <Table aria-label="role summary table" sx={{ whiteSpace: "nowrap" }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={600}>
                          Id
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={600}>
                          User Type
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={600}>
                          Operational Scope
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={600}>
                          Tier
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="subtitle2" fontWeight={600}>
                          Accounts
                        </Typography>
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(stats?.users_by_role || []).map((roleItem, index) => {
                      const chipStyle = getRoleChipStyle(roleItem.slug);
                      const meta = ROLE_SCOPE_MAP[roleItem.slug] || {
                        scope: "Custom RBAC Role",
                        tier: "Custom",
                        tierColor: "#5D87FF",
                      };

                      return (
                        <TableRow key={roleItem.id || roleItem.slug} hover>
                          <TableCell>
                            <Typography sx={{ fontSize: "14px", fontWeight: 500 }}>
                              {index + 1}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={roleItem.name}
                              size="small"
                              sx={{
                                bgcolor: chipStyle.bg,
                                color: chipStyle.color,
                                fontWeight: 600,
                              }}
                            />
                          </TableCell>
                          <TableCell>
                            <Typography color="text.secondary" variant="subtitle2" fontWeight={400}>
                              {meta.scope}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={meta.tier}
                              sx={{
                                px: "4px",
                                bgcolor: meta.tierColor,
                                color: "#ffffff",
                                fontSize: "11px",
                              }}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <Typography variant="h6" fontWeight={600}>
                              {roleItem.count}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          </DashboardCard>
        </Grid>
        ) : null}
          </>
        )}
        <Grid size={{ xs: 12, lg: 6 }}>
          <FrappeIssuesDashboard
            refreshTrigger={issuesRefreshTrigger}
            headerAction={
              <Button
                size="small"
                variant="contained"
                startIcon={<IconPlus size={16} />}
                onClick={() => setIssueModalOpen(true)}
              >
                New Issue
              </Button>
            }
          />
        </Grid>
        <Grid size={{ xs: 12, lg: 6 }}>
          <FrappeTodosDashboard />
        </Grid>
        {["admin", "superadmin"].includes(user?.role?.slug) ? (
          <>
            <Grid size={{ xs: 12, lg: 6 }}>
              <SendNotification />
            </Grid>
            <Grid size={{ xs: 12, lg: 6 }}>
              <FileUploader />
            </Grid>
          </>
        ) : null}
      </Grid>
      <CreateIssueModal
        open={issueModalOpen}
        onClose={() => setIssueModalOpen(false)}
        onCreated={() => setIssuesRefreshTrigger((prev) => prev + 1)}
      />
    </Box>
  );
}
