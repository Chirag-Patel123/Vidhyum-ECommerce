import {
  Avatar,
  Box,
  Button,
  Chip,
  Fab,
  Grid2 as Grid,
  IconButton,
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
  IconCurrencyRupee,
  IconRefresh,
  IconUsers,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import Chart from "react-apexcharts";
import { Link } from "react-router-dom";
import { ordersApi } from "@/features/orders/api/orders.api";
import DashboardCard from "@/shared/components/DashboardCard";

const DOT_COLORS = ["#5D87FF", "#49BEFF", "#13DEB9", "#FFAE1F", "#FA896B"];

const formatLabel = (val) =>
  String(val || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

function formatRupeeShort(val) {
  const num = Number(val || 0);
  if (num >= 1000) return `₹${(num / 1000).toFixed(num % 1000 === 0 ? 0 : 1)}k`;
  return `₹${Math.round(num)}`;
}

export default function SalesDashboardSection({ totalUsers = 0, chartMode, onChangeMode }) {
  const theme = useTheme();
  const [days, setDays] = useState(8);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ordersApi.getSalesAnalytics(days);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const dailySeries = data?.daily_series || [];
  const totalRevenue = Number(data?.total_revenue || 0);
  const verifiedRevenue = Number(data?.verified_revenue || 0);
  const pendingRevenue = Number(data?.pending_revenue || 0);
  const verifiedPercent = Number(data?.verified_percent || 0);
  const monthlyEarnings = Number(data?.monthly_earnings || 0);
  const monthlyChange = Number(data?.monthly_change_percent || 0);
  const totalOrders = Number(data?.total_orders || 0);
  const recentTransactions = data?.recent_transactions || [];
  const recentOrders = data?.recent_orders || [];

  const barOptions = useMemo(
    () => ({
      chart: {
        type: "bar",
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        foreColor: "#adb0bb",
        toolbar: { show: false },
      },
      colors: [theme.palette.primary.main, "#49BEFF"],
      plotOptions: {
        bar: {
          horizontal: false,
          columnWidth: "42%",
          borderRadius: [6],
          borderRadiusApplication: "end",
        },
      },
      dataLabels: { enabled: false },
      legend: { show: true, position: "top", horizontalAlign: "left" },
      grid: {
        borderColor: "rgba(0,0,0,0.08)",
        strokeDashArray: 3,
      },
      xaxis: {
        categories: dailySeries.map((d) => d.label),
        axisBorder: { show: false },
      },
      yaxis: {
        min: 0,
        labels: { formatter: formatRupeeShort },
      },
      tooltip: {
        theme: "dark",
        y: { formatter: (val) => `₹${Number(val || 0).toLocaleString("en-IN")}` },
      },
    }),
    [dailySeries, theme]
  );

  const barSeries = useMemo(
    () => [
      { name: "Order Volume", data: dailySeries.map((d) => d.order_volume) },
      { name: "Verified / Confirmed", data: dailySeries.map((d) => d.verified_amount) },
    ],
    [dailySeries]
  );

  const donutOptions = useMemo(
    () => ({
      chart: {
        type: "donut",
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        foreColor: "#adb0bb",
      },
      colors: [theme.palette.primary.main, "#ECF2FF"],
      plotOptions: {
        pie: {
          donut: { size: "75%", background: "transparent" },
        },
      },
      dataLabels: { enabled: false },
      legend: { show: false },
      stroke: { show: false },
      tooltip: {
        theme: "dark",
        y: { formatter: (val) => `₹${Number(val || 0).toLocaleString("en-IN")}` },
      },
    }),
    [theme]
  );

  const donutSeries =
    verifiedRevenue > 0 || pendingRevenue > 0
      ? [verifiedRevenue, pendingRevenue]
      : [1, 10];

  const sparklineOptions = useMemo(
    () => ({
      chart: {
        type: "area",
        sparkline: { enabled: true },
        fontFamily: "'Plus Jakarta Sans', sans-serif",
      },
      stroke: { curve: "smooth", width: 2 },
      colors: ["#49BEFF"],
      fill: { colors: ["#EBF7FF"], type: "solid", opacity: 0.45 },
      tooltip: {
        theme: "dark",
        y: { formatter: (val) => `₹${Number(val || 0).toLocaleString("en-IN")}` },
      },
    }),
    []
  );

  const sparklineSeries = useMemo(
    () => [
      {
        name: "Daily Sales",
        data: dailySeries.length ? dailySeries.map((d) => d.order_volume) : [0, 0, 0, 0, 0],
      },
    ],
    [dailySeries]
  );

  return (
    <>
      {/* Row 1 Left: Sales Overview */}
      <Grid size={{ xs: 12, lg: 8 }}>
        <DashboardCard
          title="Sales Overview"
          subtitle={`Live order pipeline from shared database (${totalOrders} total orders · ${totalUsers} users)`}
          action={
            <Stack direction="row" spacing={1} alignItems="center">
              <Select
                size="small"
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                sx={{ minWidth: 135 }}
              >
                <MenuItem value={8}>Last 8 Days</MenuItem>
                <MenuItem value={14}>Last 14 Days</MenuItem>
                <MenuItem value={30}>Last 30 Days</MenuItem>
              </Select>
              <IconButton
                size="small"
                aria-label="Refresh sales"
                onClick={loadAnalytics}
                disabled={loading}
                sx={{ border: "1px solid #E5EAEF", borderRadius: "7px" }}
              >
                <IconRefresh size={17} />
              </IconButton>
            </Stack>
          }
        >
          <Chart options={barOptions} series={barSeries} type="bar" height="310px" />

          <Box display="flex" justifyContent="center" mt={2}>
            <ToggleButtonGroup
              size="small"
              exclusive
              color="primary"
              value={chartMode}
              onChange={(_, next) => {
                if (next) onChangeMode(next);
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
        </DashboardCard>
      </Grid>

      {/* Row 1 Right: Revenue Breakup + Monthly Earnings */}
      <Grid size={{ xs: 12, lg: 4 }}>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12 }}>
            <DashboardCard title="Revenue Breakup">
              <Grid container spacing={2} alignItems="center">
                <Grid size={{ xs: 7 }}>
                  <Typography variant="h3" fontWeight={700}>
                    ₹{totalRevenue.toLocaleString("en-IN")}
                  </Typography>
                  <Stack direction="row" spacing={1} mt={1} alignItems="center">
                    <Avatar sx={{ bgcolor: "#E6FFFA", width: 27, height: 27 }}>
                      <IconArrowUpLeft width={18} color="#39B69A" />
                    </Avatar>
                    <Typography variant="subtitle2" fontWeight={600}>
                      {verifiedPercent}%
                    </Typography>
                    <Typography variant="subtitle2" color="text.secondary">
                      verified / confirmed
                    </Typography>
                  </Stack>
                  <Stack spacing={1.5} mt={3} direction="row" flexWrap="wrap">
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Avatar sx={{ width: 9, height: 9, bgcolor: "primary.main", svg: { display: "none" } }} />
                      <Typography variant="caption" color="text.secondary">
                        Verified (₹{verifiedRevenue.toLocaleString("en-IN")})
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Avatar sx={{ width: 9, height: 9, bgcolor: "#ECF2FF", svg: { display: "none" } }} />
                      <Typography variant="caption" color="text.secondary">
                        Pending (₹{pendingRevenue.toLocaleString("en-IN")})
                      </Typography>
                    </Stack>
                  </Stack>
                </Grid>
                <Grid size={{ xs: 5 }}>
                  <Chart options={donutOptions} series={donutSeries} type="donut" height="145px" />
                </Grid>
              </Grid>
            </DashboardCard>
          </Grid>

          <Grid size={{ xs: 12 }}>
            <DashboardCard
              title="Monthly Earnings"
              action={
                <Fab color="secondary" size="medium" sx={{ color: "#ffffff", boxShadow: "none" }}>
                  <IconCurrencyRupee width={22} />
                </Fab>
              }
              footer={
                <Chart options={sparklineOptions} series={sparklineSeries} type="area" height="60px" />
              }
            >
              <Typography variant="h3" fontWeight={700} mt="-10px">
                ₹{monthlyEarnings.toLocaleString("en-IN")}
              </Typography>
              <Stack direction="row" spacing={1} my={1} alignItems="center">
                <Avatar sx={{ bgcolor: "#E6FFFA", width: 27, height: 27 }}>
                  <IconArrowUpLeft width={18} color="#39B69A" />
                </Avatar>
                <Typography variant="subtitle2" fontWeight={600}>
                  {monthlyChange >= 0 ? `+${monthlyChange}%` : `${monthlyChange}%`}
                </Typography>
                <Typography variant="subtitle2" color="text.secondary">
                  vs last month
                </Typography>
              </Stack>
            </DashboardCard>
          </Grid>
        </Grid>
      </Grid>

      {/* Row 2 Left: Recent Transactions */}
      <Grid size={{ xs: 12, lg: 4 }}>
        <DashboardCard
          title="Recent Transactions"
          action={
            <Button component={Link} to="/finance" size="small" sx={{ textTransform: "none", fontWeight: 600 }}>
              Verify Queue
            </Button>
          }
        >
          {recentTransactions.length === 0 ? (
            <Typography variant="body2" color="text.secondary" py={4} textAlign="center">
              No customer orders yet. Place a test order from Buyers View to populate live activity.
            </Typography>
          ) : (
            <Stack spacing={2}>
              {recentTransactions.slice(0, 6).map((tx, idx) => {
                const dotColor = DOT_COLORS[idx % DOT_COLORS.length];
                const isLast = idx === Math.min(5, recentTransactions.length - 1);
                const timeStr = new Date(tx.created_at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <Stack key={tx.id} direction="row" spacing={1.5} alignItems="stretch">
                    <Typography variant="caption" color="text.secondary" sx={{ width: 54, flexShrink: 0, pt: 0.25 }}>
                      {timeStr}
                    </Typography>
                    <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                      <Box
                        sx={{
                          width: 11,
                          height: 11,
                          borderRadius: "50%",
                          border: `2.5px solid ${dotColor}`,
                          bgcolor: "#ffffff",
                          mt: 0.4,
                          flexShrink: 0,
                        }}
                      />
                      {!isLast && (
                        <Box sx={{ width: "2px", flexGrow: 1, bgcolor: "#E5EAEF", minHeight: 22, mt: 0.5 }} />
                      )}
                    </Box>
                    <Box sx={{ pb: isLast ? 0 : 0.75, minWidth: 0 }}>
                      <Typography variant="subtitle2" fontWeight={600} lineHeight={1.3} noWrap>
                        ₹{Number(tx.amount).toLocaleString("en-IN")} · {formatLabel(tx.method)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block" noWrap>
                        {tx.order_number} · {formatLabel(tx.status)}
                      </Typography>
                    </Box>
                  </Stack>
                );
              })}
            </Stack>
          )}
        </DashboardCard>
      </Grid>

      {/* Row 2 Right: Product Performance & Recent Orders */}
      <Grid size={{ xs: 12, lg: 8 }}>
        <DashboardCard
          title="Product Performance & Recent Orders"
          subtitle="Synced in real time across Buyers Storefront & Admin Console"
          action={
            <Button component={Link} to="/orders" variant="contained" size="small" sx={{ textTransform: "none" }}>
              Manage Orders
            </Button>
          }
        >
          {recentOrders.length === 0 ? (
            <Typography variant="body2" color="text.secondary" py={4} textAlign="center">
              Orders placed by buyers will appear here automatically.
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Order #</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Customer</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Items</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Total</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Payment</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {recentOrders.map((o) => (
                    <TableRow key={o.id} hover>
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={700}>{o.order_number}</Typography>
                      </TableCell>
                      <TableCell>{o.customer_name}</TableCell>
                      <TableCell align="right">{o.item_count}</TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={700}>
                          ₹{Number(o.total).toLocaleString("en-IN")}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={formatLabel(o.payment_status)}
                          color={o.payment_status === "paid" ? "success" : "warning"}
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={formatLabel(o.status)} color="primary" variant="outlined" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DashboardCard>
      </Grid>
    </>
  );
}
