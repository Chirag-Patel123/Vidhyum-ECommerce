import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, IndianRupee, Pencil, RefreshCw, Star } from "lucide-react";

const inr = (v) => `₹${Math.round(Number(v || 0)).toLocaleString("en-IN")}`;

const TONE_CLASSES = {
  blue: { ring: "border-[#5D87FF]", pill: "bg-[#5D87FF] text-white" },
  cyan: { ring: "border-[#49BEFF]", pill: "bg-[#49BEFF] text-white" },
  teal: { ring: "border-[#13DEB9]", pill: "bg-[#13DEB9] text-white" },
  amber: { ring: "border-[#FFAE1F]", pill: "bg-[#FFAE1F] text-white" },
  coral: { ring: "border-[#FA896B]", pill: "bg-[#FA896B] text-white" },
};

function SalesBarChart({ series }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const maxVal = Math.max(1000, ...series.map((d) => Math.max(d.revenue, d.confirmed)));
  const ticks = [maxVal, maxVal * 0.75, maxVal * 0.5, maxVal * 0.25, 0];

  const fmtTick = (val) => {
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
    if (val >= 1000) return `₹${Math.round(val / 1000)}k`;
    return `₹${Math.round(val)}`;
  };

  return (
    <div className="relative pt-2">
      {/* Legend */}
      <div className="mb-4 flex items-center gap-5 text-xs text-[#5A6A85]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#5D87FF]" /> Order Volume
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#49BEFF]" /> Verified / Confirmed
        </span>
      </div>

      <div className="relative flex h-[270px] items-stretch gap-3">
        {/* Y-Axis */}
        <div className="flex flex-col justify-between pb-7 text-right text-[11px] font-medium text-[#5A6A85]">
          {ticks.map((t, i) => (
            <span key={i}>{fmtTick(t)}</span>
          ))}
        </div>

        {/* Plot Area */}
        <div className="relative flex-1">
          {/* Dashed horizontal gridlines */}
          <div className="pointer-events-none absolute inset-0 bottom-7 flex flex-col justify-between">
            {ticks.map((_, i) => (
              <div key={i} className="w-full border-t border-dashed border-[#E5EAEF]" />
            ))}
          </div>

          {/* Bars */}
          <div className="relative z-10 flex h-full items-end justify-between gap-2 pb-7">
            {series.map((item, idx) => {
              const revPct = Math.max(item.revenue > 0 ? 6 : 2, (item.revenue / maxVal) * 100);
              const confPct = Math.max(item.confirmed > 0 ? 6 : 2, (item.confirmed / maxVal) * 100);
              const active = hoveredIdx === idx;
              return (
                <div
                  key={item.label}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="group relative flex h-full flex-1 flex-col items-center justify-end"
                >
                  {active && (
                    <div className="pointer-events-none absolute -top-2 z-20 whitespace-nowrap rounded-lg border border-[#E5EAEF] bg-white px-2.5 py-1.5 text-[11px] shadow-md">
                      <p className="font-semibold text-[#2A3547]">
                        {item.label} · {item.count} order{item.count === 1 ? "" : "s"}
                      </p>
                      <p className="text-[#5D87FF]">Total: {inr(item.revenue)}</p>
                      <p className="text-[#49BEFF]">Confirmed: {inr(item.confirmed)}</p>
                    </div>
                  )}

                  <div className="flex h-full w-full items-end justify-center gap-1.5 px-1">
                    <div
                      style={{ height: `${revPct}%` }}
                      className="w-2.5 rounded-t-full bg-[#5D87FF]/90 transition-all duration-300 group-hover:bg-[#5D87FF] sm:w-3"
                    />
                    <div
                      style={{ height: `${confPct}%` }}
                      className="w-2.5 rounded-t-full bg-[#49BEFF]/90 transition-all duration-300 group-hover:bg-[#49BEFF] sm:w-3"
                    />
                  </div>
                  <span className="absolute -bottom-6 text-[11px] font-medium text-[#5A6A85]">{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function YearlyDonut({ paidSharePct }) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(4, Math.min(100, Number(paidSharePct || 0)));
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <svg width="96" height="96" viewBox="0 0 96 96" className="-rotate-90">
      <circle cx="48" cy="48" r={radius} fill="none" stroke="#ECF2FF" strokeWidth="14" />
      <circle
        cx="48"
        cy="48"
        r={radius}
        fill="none"
        stroke="#5D87FF"
        strokeWidth="14"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
      />
    </svg>
  );
}

function SparklineArea({ values }) {
  const pts = values.length >= 2 ? values : [0, ...values, 0];
  const max = Math.max(100, ...pts);
  const w = 300;
  const h = 64;
  const stepX = w / Math.max(1, pts.length - 1);

  const coords = pts.map((v, idx) => ({
    x: idx * stepX,
    y: h - 10 - (v / max) * (h - 20),
  }));

  const lineD = coords.reduce((acc, p, idx) => {
    if (idx === 0) return `M ${p.x} ${p.y}`;
    const prev = coords[idx - 1];
    const cx = (prev.x + p.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
  }, "");

  const areaD = `${lineD} L ${w} ${h} L 0 ${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-[64px] w-full">
      <defs>
        <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#49BEFF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#49BEFF" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <path d={areaD} fill="url(#sparkFill)" />
      <path d={lineD} fill="none" stroke="#49BEFF" strokeWidth="2.5" />
    </svg>
  );
}

export function DashboardOverview({ overview, loading, onRefresh, onNavigate }) {
  const [timeframe, setTimeframe] = useState("days");
  const summary = overview?.summary || {};
  const series = timeframe === "months" ? overview?.salesOverview?.months || [] : overview?.salesOverview?.days || [];
  const sparkValues = (overview?.salesOverview?.days || []).map((d) => d.confirmed);
  const recentTx = overview?.recentTransactions || [];
  const performanceRows = overview?.productPerformance || [];
  const topProducts = overview?.topProducts || [];

  const growthPositive = Number(summary.monthlyGrowthPct || 0) >= 0;

  return (
    <div className="space-y-6">
      {/* Row 1: Sales Overview (8 cols) + Yearly Breakup & Monthly Earnings (4 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card lg:col-span-8">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#2A3547]">Sales Overview</h2>
              <p className="text-xs text-[#5A6A85]">
                Live order pipeline from shared database ({summary.totalOrders || 0} total orders · {summary.totalUsers || 0} users)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value)}
                className="h-9 rounded-lg border border-[#DFE5EF] bg-white px-3 text-xs font-medium text-[#2A3547] outline-none focus:border-[#5D87FF]"
              >
                <option value="days">Last 8 Days</option>
                <option value="months">Last 6 Months</option>
              </select>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DFE5EF] text-[#5A6A85] transition hover:bg-[#ECF2FF] hover:text-[#5D87FF]"
                title="Refresh live telemetry"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <SalesBarChart series={series} />
        </div>

        <div className="flex flex-col gap-6 lg:col-span-4">
          {/* Yearly Breakup */}
          <div className="flex items-center justify-between rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card">
            <div>
              <h3 className="text-base font-semibold text-[#2A3547]">Revenue Breakup</h3>
              <p className="mt-3 text-2xl font-bold text-[#2A3547]">{inr(summary.totalRevenue)}</p>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#E6FFFA] text-[#13DEB9]">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
                <span className="font-semibold text-[#2A3547]">{summary.paidSharePct || 0}%</span>
                <span className="text-[#5A6A85]">verified / confirmed</span>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5A6A85]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#5D87FF]" /> Verified ({inr(summary.confirmedRevenue)})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#ECF2FF] ring-1 ring-[#5D87FF]/40" /> Pending ({inr(summary.pendingRevenue)})
                </span>
              </div>
            </div>
            <div className="flex-shrink-0">
              <YearlyDonut paidSharePct={summary.paidSharePct} />
            </div>
          </div>

          {/* Monthly Earnings */}
          <div className="overflow-hidden rounded-xl border border-[#E5EAEF] bg-white shadow-card">
            <div className="p-6 pb-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[#2A3547]">Monthly Earnings</h3>
                  <p className="mt-3 text-2xl font-bold text-[#2A3547]">{inr(summary.monthlyEarnings)}</p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#49BEFF] text-white shadow-sm">
                  <IndianRupee className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${
                    growthPositive ? "bg-[#E6FFFA] text-[#13DEB9]" : "bg-[#FDEDE8] text-[#FA896B]"
                  }`}
                >
                  {growthPositive ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                </span>
                <span className="font-semibold text-[#2A3547]">
                  {growthPositive ? `+${summary.monthlyGrowthPct || 0}%` : `${summary.monthlyGrowthPct}%`}
                </span>
                <span className="text-[#5A6A85]">vs last month</span>
              </div>
            </div>
            <SparklineArea values={sparkValues} />
          </div>
        </div>
      </div>

      {/* Row 2: Recent Transactions (4 cols) + Product Performance Table (8 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card lg:col-span-4">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-[#2A3547]">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate("finance")}
              className="text-xs font-semibold text-[#5D87FF] hover:underline"
            >
              Verify Queue
            </button>
          </div>

          {recentTx.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#5A6A85]">
              No customer orders yet. Place a test order from Buyers View to populate live activity.
            </p>
          ) : (
            <div className="space-y-4">
              {recentTx.map((tx, idx) => {
                const tone = TONE_CLASSES[tx.tone] || TONE_CLASSES.blue;
                return (
                  <div key={tx.id} className="flex gap-3">
                    <div className="w-16 flex-shrink-0 pt-0.5 text-right text-[11px] font-medium text-[#5A6A85]">
                      <div>{tx.time}</div>
                      <div className="text-[10px] text-[#8A98AC]">{tx.date}</div>
                    </div>
                    <div className="relative flex flex-col items-center">
                      <span className={`mt-1 h-3 w-3 rounded-full border-2 bg-white ${tone.ring}`} />
                      {idx !== recentTx.length - 1 && <span className="my-1 w-px flex-1 bg-[#E5EAEF]" />}
                    </div>
                    <div className="min-w-0 flex-1 pb-2 text-xs">
                      <p className="font-medium text-[#2A3547]">{tx.title}</p>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(
                            ["Awaiting Payment Verification", "Pending PO Approval"].includes(tx.status) ? "finance" : "orders"
                          )
                        }
                        className="mt-0.5 font-mono text-[11px] font-semibold text-[#5D87FF] hover:underline"
                      >
                        #{tx.ref} · {inr(tx.amount)}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold text-[#2A3547]">Product Performance & Recent Orders</h3>
              <p className="text-xs text-[#5A6A85]">Synced in real time across Buyers Storefront & Admin Console</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("orders")}
              className="rounded-lg bg-[#ECF2FF] px-3 py-1.5 text-xs font-semibold text-[#5D87FF] transition hover:bg-[#5D87FF] hover:text-white"
            >
              Manage Orders
            </button>
          </div>

          {performanceRows.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#5A6A85]">
              Orders placed by buyers will appear here automatically.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5EAEF] text-xs font-semibold text-[#5A6A85]">
                    <th className="py-3 pr-3">Id</th>
                    <th className="py-3 pr-3">Buyer</th>
                    <th className="py-3 pr-3">Items</th>
                    <th className="py-3 pr-3">Stage</th>
                    <th className="py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAEF]">
                  {performanceRows.map((row) => {
                    const tone = TONE_CLASSES[row.priorityTone] || TONE_CLASSES.blue;
                    return (
                      <tr key={row.id} className="transition hover:bg-[#F5F7FA]/60">
                        <td className="py-3.5 pr-3 text-xs font-semibold text-[#2A3547]">{row.idx}</td>
                        <td className="py-3.5 pr-3">
                          <div className="text-xs font-semibold text-[#2A3547]">{row.customerName}</div>
                          <div className="text-[11px] text-[#5A6A85]">{row.paymentMethod}</div>
                        </td>
                        <td className="py-3.5 pr-3 text-xs text-[#5A6A85]">{row.itemName}</td>
                        <td className="py-3.5 pr-3">
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tone.pill}`}>
                            {row.priority}
                          </span>
                        </td>
                        <td className="py-3.5 text-right text-xs font-semibold text-[#2A3547]">{inr(row.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Top 4 Catalog Product Cards */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#2A3547]">Top Catalog SKUs ({summary.totalProducts || 0} active)</h3>
          <button
            type="button"
            onClick={() => onNavigate("catalog")}
            className="text-xs font-semibold text-[#5D87FF] hover:underline"
          >
            Edit Catalog & Stock →
          </button>
        </div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {topProducts.map((p) => {
            const stars = Math.round(p.rating || 4.5);
            return (
              <div
                key={p.id}
                className="group overflow-hidden rounded-xl border border-[#E5EAEF] bg-white shadow-card transition hover:-translate-y-0.5"
              >
                <div className="relative aspect-[4/3] bg-[#F5F7FA]">
                  <img src={p.image} alt={p.name} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => onNavigate("catalog")}
                    title="Edit SKU & stock"
                    className="absolute -bottom-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#5D87FF] text-white shadow-md transition hover:bg-[#4570EA]"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
                <div className="p-5 pt-6">
                  <h4 className="line-clamp-1 text-sm font-semibold text-[#2A3547]">{p.name}</h4>
                  <p className="mt-0.5 text-[11px] text-[#5A6A85]">
                    {p.brand} · Stock: {p.stockQuantity}
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-sm font-bold text-[#2A3547]">{inr(p.price)}</span>
                      {p.originalPrice && (
                        <span className="text-xs text-[#8A98AC] line-through">{inr(p.originalPrice)}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${
                            n <= stars ? "fill-[#FFAE1F] text-[#FFAE1F]" : "text-[#DFE5EF]"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
