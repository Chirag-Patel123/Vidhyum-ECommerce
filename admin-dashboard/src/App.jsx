import { useCallback, useEffect, useState } from "react";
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

function ConsoleApp() {
  const { user, loading, isSuperAdmin } = useAuth();
  const [activeSection, setActiveSection] = useState("dashboard");
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingOverview(true);
    try {
      const d = await api("/admin/overview", { auth: true });
      setOverview(d);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingOverview(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (isSuperAdmin) {
      loadOverview();
    }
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
        if (next === "dashboard") loadOverview();
      }}
      summary={overview?.summary}
    >
      {activeSection === "dashboard" && (
        <DashboardOverview
          overview={overview}
          loading={loadingOverview}
          onRefresh={loadOverview}
          onNavigate={setActiveSection}
        />
      )}
      {activeSection === "users" && <UsersRolesPanel onMutate={loadOverview} />}
      {activeSection === "catalog" && <CatalogSkuPanel onMutate={loadOverview} />}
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
