import { useCallback, useEffect, useRef, useState } from "react";
import { Toaster, toast } from "sonner";
import { api } from "@/lib/api";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { SuperadminLogin } from "@/components/SuperadminLogin";
import { AdminShell } from "@/components/AdminShell";
import { DashboardOverview } from "@/components/DashboardOverview";
import {
  CatalogSkuPanel,
  FinanceVerificationPanel,
  OrdersFulfillmentPanel,
  UsersRolesPanel,
} from "@/components/AdminWorkspaces";
import { PaymentGatewayPanel, SmtpSettingsPanel } from "@/components/AdminIntegrations";

function playAlertBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(660, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    osc.onended = () => ctx.close?.();
  } catch {
    // Browser autoplay policies may mute until user interaction
  }
}

function ConsoleApp() {
  const { user, loading, isSuperAdmin } = useAuth();
  const [activeSection, setActiveSection] = useState("dashboard");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const prevAlertsRef = useRef({ lowStock: null, pending: null });

  const loadOverview = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingOverview(true);
    try {
      const d = await api("/admin/overview", { auth: true });
      const nextLow = Number(d?.summary?.lowStockCount || 0);
      const nextPending = Number(d?.summary?.pendingVerifications || 0);
      const prev = prevAlertsRef.current;
      if (prev.lowStock !== null && nextLow > prev.lowStock) {
        playAlertBeep();
        toast.warning(`Low Stock Alert: ${nextLow} SKU(s) are at or below 10 qty.`);
      } else if (prev.pending !== null && nextPending > prev.pending) {
        playAlertBeep();
        toast.info(`New payment / COD order awaiting verification (${nextPending} pending).`);
      }
      prevAlertsRef.current = { lowStock: nextLow, pending: nextPending };
      setOverview(d);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingOverview(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    loadOverview();
    const timer = setInterval(loadOverview, 30000);
    return () => clearInterval(timer);
  }, [isSuperAdmin, loadOverview]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7FA] text-sm font-medium text-[#5A6A85]">
        Verifying Superadmin session…
      </div>
    );
  }

  // Strictly gate the entire dashboard behind Superadmin authentication
  if (!user || !isSuperAdmin) {
    return <SuperadminLogin />;
  }

  return (
    <AdminShell
      activeSection={activeSection}
      onSelectSection={(next) => {
        setActiveSection(next);
        if (next === "catalog") setLowStockOnly(false);
        if (next === "dashboard") loadOverview();
      }}
      onOpenLowStock={() => {
        setLowStockOnly(true);
        setActiveSection("catalog");
      }}
      summary={overview?.summary}
    >
      {activeSection === "dashboard" && (
        <DashboardOverview
          overview={overview}
          loading={loadingOverview}
          onRefresh={loadOverview}
          onNavigate={(section) => {
            if (section === "catalog") setLowStockOnly(false);
            setActiveSection(section);
          }}
        />
      )}
      {activeSection === "users" && <UsersRolesPanel onMutate={loadOverview} />}
      {activeSection === "catalog" && (
        <CatalogSkuPanel
          onMutate={loadOverview}
          lowStockOnly={lowStockOnly}
          onToggleLowStock={setLowStockOnly}
          onLowStockAlert={(name, qty) => {
            playAlertBeep();
            toast.warning(`Low stock alert: "${name}" is at ${qty} qty (≤ 10).`);
          }}
        />
      )}
      {activeSection === "orders" && <OrdersFulfillmentPanel onMutate={loadOverview} />}
      {activeSection === "finance" && <FinanceVerificationPanel onMutate={loadOverview} />}
      {activeSection === "smtp" && <SmtpSettingsPanel onMutate={loadOverview} />}
      {activeSection === "gateway" && <PaymentGatewayPanel onMutate={loadOverview} />}
    </AdminShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Toaster richColors position="top-right" />
      <ConsoleApp />
    </AuthProvider>
  );
}
