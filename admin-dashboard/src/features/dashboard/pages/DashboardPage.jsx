import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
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
  Typography,
} from "@mui/material";
import {
  IconArrowRight,
  IconArrowUp,
  IconArrowDown,
  IconBuildingStore,
  IconCalendar,
  IconCategory,
  IconChartBar,
  IconCurrencyRupee,
  IconFileDescription,
  IconPackage,
  IconChartPie,
  IconRefresh,
  IconShoppingCart,
  IconStar,
  IconTrophy,
  IconUsers,
  IconWallet,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import Chart from "react-apexcharts";
import { Link } from "react-router-dom";
import { useAuth } from "@/features/auth/context/AuthContext";
import { ordersApi } from "@/features/orders/api/orders.api";
import { getApiErrorMessage } from "@/shared/api/client";
import { getRoleChipStyle } from "@/shared/rbac/rbacHelpers";

const BRAND_COLORS = ["#6C4CF1", "#2E9EF6", "#16C784", "#F59E0B"];
const CATEGORY_COLORS = ["#6C4CF1", "#2E9EF6", "#16C784", "#F59E0B", "#A78BFA"];
const ORDER_STATUS_COLORS = {
  Delivered: "#16C784",
  Shipped: "#2E9EF6",
  Processing: "#F59E0B",
  Pending: "#8B5CF6",
  Cancelled: "#CBD5E1",
};
const PAYMENT_COLORS = {
  Paid: "#16C784",
  Pending: "#2E9EF6",
  "PO / COD": "#F59E0B",
  Failed: "#EF4444",
};

function formatINRShort(value) {
  const num = Number(value || 0);
  if (Math.abs(num) >= 10000000) return `₹${(num / 10000000).toFixed(2)} Cr`;
  if (Math.abs(num) >= 100000) return `₹${(num / 100000).toFixed(2)} L`;
  return `₹${Math.round(num).toLocaleString("en-IN")}`;
}

function formatLakhLabel(value) {
  const num = Number(value || 0);
  if (num >= 100000) return `${(num / 100000).toFixed(1)} L`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(Math.round(num));
}

function StatCard({ label, value, change, icon, iconBg, iconColor, showTrend = true }) {
  const isUp = Number(change || 0) >= 0;
  return (
    <Card
      elevation={0}
      sx={{
        p: 2.25,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Box
          sx={{
            width: 42,
            height: 42,
            borderRadius: "50%",
            bgcolor: iconBg,
            color: iconColor,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" noWrap>
            {label}
          </Typography>
          <Typography variant="h4" fontWeight={800} sx={{ lineHeight: 1.2, mt: 0.25 }} noWrap>
            {value}
          </Typography>
        </Box>
      </Stack>
      {showTrend ? (
        <Stack direction="row" spacing={0.5} alignItems="center" mt={1.5}>
          {isUp ? (
            <IconArrowUp size={13} color="#16C784" stroke={2.5} />
          ) : (
            <IconArrowDown size={13} color="#EF4444" stroke={2.5} />
          )}
          <Typography
            variant="caption"
            fontWeight={700}
            sx={{ color: isUp ? "#0FA36B" : "#DC2626" }}
          >
            {Math.abs(Number(change || 0))}%
          </Typography>
          <Typography variant="caption" color="text.secondary">
            vs previous period
          </Typography>
        </Stack>
      ) : null}
    </Card>
  );
}

function PanelHeader({ icon, title, action }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2} spacing={1}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
        <Box sx={{ color: "primary.main", display: "flex", flexShrink: 0 }}>{icon}</Box>
        <Typography variant="subtitle1" fontWeight={700} noWrap>
          {title}
        </Typography>
      </Stack>
      {action}
    </Stack>
  );
}

function DonutWithLegend({ items, colors, centerPrimary, centerSecondary, valueKey = "percent" }) {
  const hasData = items.some((i) => Number(i[valueKey] || 0) > 0);
  const series = hasData ? items.map((i) => Number(i[valueKey] || 0)) : [1];
  const chartColors = hasData ? colors : ["#E8EBF4"];

  const options = useMemo(
    () => ({
      chart: { type: "donut", fontFamily: "'Plus Jakarta Sans', sans-serif", sparkline: { enabled: false } },
      colors: chartColors,
      labels: hasData ? items.map((i) => i.name) : ["No data"],
      stroke: { width: 2, colors: ["#FFFFFF"] },
      dataLabels: { enabled: false },
      legend: { show: false },
      plotOptions: {
        pie: {
          donut: {
            size: "68%",
          },
        },
      },
      tooltip: {
        enabled: hasData,
        theme: "dark",
        y: { formatter: (val) => `${val}%` },
      },
    }),
    [chartColors, hasData, items]
  );

  return (
    <Grid container spacing={2} alignItems="center">
      <Grid size={{ xs: 6 }}>
        <Box sx={{ position: "relative", display: "flex", justifyContent: "center", alignItems: "center" }}>
          <Chart options={options} series={series} type="donut" height={175} width="100%" />
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
            }}
          >
            <Typography variant="subtitle1" fontWeight={800} lineHeight={1.1}>
              {centerPrimary}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {centerSecondary}
            </Typography>
          </Box>
        </Box>
      </Grid>
      <Grid size={{ xs: 6 }}>
        <Stack spacing={1.1}>
          {items.map((item, idx) => (
            <Stack key={item.name} direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                <Box
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    bgcolor: colors[idx % colors.length],
                    flexShrink: 0,
                  }}
                />
                <Typography variant="body2" color="text.primary" noWrap>
                  {item.name}
                </Typography>
              </Stack>
              <Typography variant="body2" fontWeight={700} color="text.secondary">
                {item.percent}%
              </Typography>
            </Stack>
          ))}
        </Stack>
      </Grid>
    </Grid>
  );
}

export default function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const canViewDashboardData =
    hasPermission("orders.view") ||
    hasPermission("roles.view") ||
    hasPermission("finance.view") ||
    ["superadmin", "admin"].includes(user?.role?.slug);

  const [days, setDays] = useState("90");
  const [granularity, setGranularity] = useState("month");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchDashboard = useCallback(async () => {
    if (!canViewDashboardData) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await ordersApi.getBusinessDashboard(days, granularity);
      setData(res);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load business dashboard metrics."));
    } finally {
      setLoading(false);
    }
  }, [days, granularity, canViewDashboardData]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const kpis = data?.kpis || {};
  const trend = data?.revenue_trend || [];
  const brandSales = data?.brand_sales || [];
  const categorySales = data?.category_sales || [];
  const topProducts = data?.top_products || [];
  const orderStatus = data?.order_status || [];
  const paymentAnalytics = data?.payment_analytics || [];
  const quotePerf = data?.quotation_performance || {};

  const revenueChartOptions = useMemo(
    () => ({
      chart: {
        type: "bar",
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        toolbar: { show: false },
      },
      colors: ["#6C4CF1"],
      plotOptions: {
        bar: {
          borderRadius: 8,
          borderRadiusApplication: "end",
          columnWidth: trend.length <= 4 ? "36%" : "48%",
          dataLabels: { position: "top" },
        },
      },
      dataLabels: {
        enabled: true,
        offsetY: -20,
        formatter: (val) => (val > 0 ? formatLakhLabel(val) : ""),
        style: { fontSize: "12px", fontWeight: 700, colors: ["#1E2235"] },
      },
      grid: { borderColor: "#EEF0F6", strokeDashArray: 4, xaxis: { lines: { show: false } } },
      xaxis: {
        categories: trend.length ? trend.map((t) => t.label) : ["No orders"],
        axisBorder: { show: false },
        axisTicks: { show: false },
      },
      yaxis: {
        labels: { formatter: (val) => formatLakhLabel(val) },
      },
      tooltip: {
        theme: "dark",
        y: { formatter: (val) => `₹${Number(val || 0).toLocaleString("en-IN")}` },
      },
    }),
    [trend]
  );

  const revenueChartSeries = useMemo(
    () => [{ name: "Revenue", data: trend.length ? trend.map((t) => t.revenue) : [0] }],
    [trend]
  );

  const categoryChartOptions = useMemo(
    () => ({
      chart: {
        type: "bar",
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        toolbar: { show: false },
      },
      colors: CATEGORY_COLORS,
      plotOptions: {
        bar: {
          distributed: true,
          borderRadius: 8,
          borderRadiusApplication: "end",
          columnWidth: categorySales.length <= 5 ? "46%" : "56%",
          dataLabels: { position: "top" },
        },
      },
      legend: { show: false },
      dataLabels: {
        enabled: true,
        offsetY: -20,
        formatter: (val) => (val > 0 ? formatLakhLabel(val) : ""),
        style: { fontSize: "12px", fontWeight: 700, colors: ["#1E2235"] },
      },
      grid: { borderColor: "#EEF0F6", strokeDashArray: 4, xaxis: { lines: { show: false } } },
      xaxis: {
        categories: categorySales.length ? categorySales.map((c) => c.name) : ["No sales"],
        axisBorder: { show: false },
        axisTicks: { show: false },
      },
      yaxis: {
        labels: { formatter: (val) => formatLakhLabel(val) },
      },
      tooltip: {
        theme: "dark",
        y: { formatter: (val) => `₹${Number(val || 0).toLocaleString("en-IN")}` },
      },
    }),
    [categorySales]
  );

  const categoryChartSeries = useMemo(
    () => [{ name: "Sales", data: categorySales.length ? categorySales.map((c) => c.revenue) : [0] }],
    [categorySales]
  );

  if (!canViewDashboardData) {
    const roleChip = getRoleChipStyle(user?.role?.slug);
    return (
      <Card sx={{ p: 3.5 }}>
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={2}>
          <Box>
            <Typography variant="h4" fontWeight={700}>
              Welcome, {user?.full_name || "User"}
            </Typography>
            <Typography variant="body2" color="text.secondary" mt={0.5}>
              {user?.email || ""}
            </Typography>
          </Box>
          <Chip
            label={user?.role?.name || "User"}
            sx={{ bgcolor: roleChip.bg, color: roleChip.color, fontWeight: 700, alignSelf: "flex-start" }}
          />
        </Stack>
      </Card>
    );
  }

  return (
    <Box>
      {/* Header */}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "flex-start", sm: "center" }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h4" fontWeight={800}>
            Business Dashboard
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Overview of your business performance
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.25} alignItems="center">
          <Select
            size="small"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            startAdornment={<IconCalendar size={16} style={{ marginRight: 6, opacity: 0.65 }} />}
            sx={{ minWidth: 165, bgcolor: "background.paper" }}
          >
            <MenuItem value="30">Last 30 Days</MenuItem>
            <MenuItem value="90">Last 3 Months</MenuItem>
            <MenuItem value="180">Last 6 Months</MenuItem>
            <MenuItem value="365">Last 12 Months</MenuItem>
            <MenuItem value="all">All Time</MenuItem>
          </Select>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconRefresh size={16} />}
            onClick={fetchDashboard}
            disabled={loading}
            sx={{ height: 38, bgcolor: "background.paper" }}
          >
            Refresh
          </Button>
        </Stack>
      </Stack>

      {error ? (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          action={
            <Button color="inherit" size="small" onClick={fetchDashboard}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}

      {loading && !data ? (
        <Box sx={{ py: 12, display: "flex", justifyContent: "center" }}>
          <CircularProgress color="primary" />
        </Box>
      ) : (
        <Stack spacing={2.5}>
          {/* Row 1: 6 KPI Cards */}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
              <StatCard
                label="Total Revenue"
                value={formatINRShort(kpis.total_revenue)}
                change={kpis.revenue_change}
                icon={<IconCurrencyRupee size={21} />}
                iconBg="#E6FAF2"
                iconColor="#0FA36B"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
              <StatCard
                label="Total Orders"
                value={Number(kpis.total_orders || 0).toLocaleString("en-IN")}
                change={kpis.orders_change}
                icon={<IconShoppingCart size={20} />}
                iconBg="#E6F4FE"
                iconColor="#2E9EF6"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
              <StatCard
                label="Total Customers"
                value={Number(kpis.total_customers || 0).toLocaleString("en-IN")}
                change={kpis.customers_change}
                icon={<IconUsers size={20} />}
                iconBg="#F1EEFE"
                iconColor="#6C4CF1"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
              <StatCard
                label="Units Sold"
                value={Number(kpis.units_sold || 0).toLocaleString("en-IN")}
                change={kpis.units_change}
                icon={<IconPackage size={20} />}
                iconBg="#E0F7FA"
                iconColor="#0891B2"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
              <StatCard
                label="Average Order Value"
                value={formatINRShort(kpis.average_order_value)}
                showTrend={false}
                icon={<IconStar size={20} />}
                iconBg="#FEF3C7"
                iconColor="#D97706"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
              <StatCard
                label="Quotations"
                value={Number(kpis.total_quotations || 0).toLocaleString("en-IN")}
                change={kpis.quotations_change}
                icon={<IconFileDescription size={20} />}
                iconBg="#F3E8FF"
                iconColor="#7C3AED"
              />
            </Grid>
          </Grid>

          {/* Row 2: Revenue Trend + Brand-wise Sales */}
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, lg: 7 }}>
              <Card sx={{ p: 3, height: "100%" }}>
                <PanelHeader
                  icon={<IconChartBar size={20} />}
                  title="Revenue Trend"
                  action={
                    <Stack direction="row" spacing={0.5} sx={{ bgcolor: "background.default", p: 0.5, borderRadius: 2 }}>
                      {[
                        { key: "month", label: "Month" },
                        { key: "quarter", label: "Quarter" },
                        { key: "year", label: "Year" },
                      ].map((opt) => (
                        <Button
                          key={opt.key}
                          size="small"
                          onClick={() => setGranularity(opt.key)}
                          variant={granularity === opt.key ? "contained" : "text"}
                          sx={{
                            minWidth: 68,
                            py: 0.4,
                            fontSize: "0.75rem",
                            color: granularity === opt.key ? "#FFFFFF" : "text.secondary",
                            borderRadius: 1.5,
                          }}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </Stack>
                  }
                />
                <Chart options={revenueChartOptions} series={revenueChartSeries} type="bar" height={245} />
              </Card>
            </Grid>

            <Grid size={{ xs: 12, lg: 5 }}>
              <Card sx={{ p: 3, height: "100%" }}>
                <PanelHeader icon={<IconBuildingStore size={20} />} title="Brand-wise Sales" />
                {brandSales.length === 0 ? (
                  <Box py={7} textAlign="center">
                    <Typography variant="body2" color="text.secondary">
                      No brand sales recorded in this period.
                    </Typography>
                  </Box>
                ) : (
                  <DonutWithLegend
                    items={brandSales}
                    colors={BRAND_COLORS}
                    centerPrimary={formatINRShort(kpis.total_revenue)}
                    centerSecondary="Total"
                  />
                )}
              </Card>
            </Grid>
          </Grid>

          {/* Row 3: Category-wise Sales + Top Selling Products */}
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, lg: 7 }}>
              <Card sx={{ p: 3, height: "100%" }}>
                <PanelHeader icon={<IconCategory size={20} />} title="Category-wise Sales" />
                <Chart options={categoryChartOptions} series={categoryChartSeries} type="bar" height={245} />
              </Card>
            </Grid>

            <Grid size={{ xs: 12, lg: 5 }}>
              <Card sx={{ p: 3, height: "100%" }}>
                <PanelHeader
                  icon={<IconTrophy size={20} />}
                  title="Top Selling Products"
                  action={
                    <Button
                      component={Link}
                      to="/skus"
                      size="small"
                      endIcon={<IconArrowRight size={14} />}
                      sx={{ fontSize: "0.78rem" }}
                    >
                      View All
                    </Button>
                  }
                />
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Product / SKU</TableCell>
                        <TableCell align="right">Units Sold</TableCell>
                        <TableCell align="right">Revenue</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {topProducts.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3} align="center" sx={{ py: 5 }}>
                            <Typography variant="body2" color="text.secondary">
                              No product sales in this period yet.
                            </Typography>
                          </TableCell>
                        </TableRow>
                      ) : (
                        topProducts.map((p) => (
                          <TableRow key={p.sku} hover>
                            <TableCell>
                              <Typography variant="body2" fontWeight={600} noWrap sx={{ maxWidth: 210 }}>
                                {p.name}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {p.sku}
                              </Typography>
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 600 }}>
                              {p.units_sold}
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                              {formatINRShort(p.revenue)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Card>
            </Grid>
          </Grid>

          {/* Row 4: Order Status + Payment Analytics + Quotation Performance */}
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, lg: 4 }}>
              <Card sx={{ p: 3, height: "100%" }}>
                <PanelHeader
                  icon={<IconChartPie size={20} />}
                  title="Order Status Breakdown"
                  action={
                    <Button
                      component={Link}
                      to="/orders"
                      size="small"
                      endIcon={<IconArrowRight size={14} />}
                      sx={{ fontSize: "0.75rem" }}
                    >
                      View Details
                    </Button>
                  }
                />
                <DonutWithLegend
                  items={orderStatus}
                  colors={orderStatus.map((o) => ORDER_STATUS_COLORS[o.name] || "#CBD5E1")}
                  centerPrimary={String(data?.order_status_total || 0)}
                  centerSecondary="Orders"
                />
              </Card>
            </Grid>

            <Grid size={{ xs: 12, lg: 4 }}>
              <Card sx={{ p: 3, height: "100%" }}>
                <PanelHeader
                  icon={<IconWallet size={20} />}
                  title="Payment Analytics"
                  action={
                    <Button
                      component={Link}
                      to="/finance"
                      size="small"
                      endIcon={<IconArrowRight size={14} />}
                      sx={{ fontSize: "0.75rem" }}
                    >
                      View Details
                    </Button>
                  }
                />
                <DonutWithLegend
                  items={paymentAnalytics}
                  colors={paymentAnalytics.map((p) => PAYMENT_COLORS[p.name] || "#CBD5E1")}
                  centerPrimary={formatINRShort(data?.payment_total)}
                  centerSecondary="Total"
                />
              </Card>
            </Grid>

            <Grid size={{ xs: 12, lg: 4 }}>
              <Card sx={{ p: 3, height: "100%" }}>
                <PanelHeader
                  icon={<IconFileDescription size={20} />}
                  title="Quotation Performance"
                  action={
                    <Button
                      component={Link}
                      to="/quotes"
                      size="small"
                      endIcon={<IconArrowRight size={14} />}
                      sx={{ fontSize: "0.75rem" }}
                    >
                      View Details
                    </Button>
                  }
                />
                <Grid container spacing={1.5} mt={0.5}>
                  {[
                    { label: "Total Quotations", value: quotePerf.total ?? 0 },
                    { label: "Quoted Value", value: formatINRShort(quotePerf.quoted_value) },
                    { label: "Approved", value: quotePerf.approved ?? 0 },
                    { label: "Conversion Rate", value: `${quotePerf.conversion_rate ?? 0}%` },
                  ].map((tile) => (
                    <Grid size={{ xs: 6 }} key={tile.label}>
                      <Box
                        sx={{
                          p: 2,
                          borderRadius: 2.5,
                          bgcolor: "background.default",
                          border: 1,
                          borderColor: "divider",
                          textAlign: "center",
                        }}
                      >
                        <Typography variant="h4" fontWeight={800}>
                          {tile.value}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" fontWeight={500}>
                          {tile.label}
                        </Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              </Card>
            </Grid>
          </Grid>
        </Stack>
      )}
    </Box>
  );
}
