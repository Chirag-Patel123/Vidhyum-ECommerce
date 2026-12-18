import { useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Boxes, CreditCard, ExternalLink, IndianRupee, MailCheck, PackageCheck, Shield, Users } from "lucide-react";
import { api } from "@/lib/api";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  CatalogSkuPanel,
  FinanceVerificationPanel,
  OrdersFulfillmentPanel,
  PaymentGatewayPanel,
  SmtpSettingsPanel,
  UsersAndRolesPanel,
} from "@/components/admin/WorkspacePanels";
import { useAuth } from "@/contexts/AuthContext";

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

export default function DashboardPage() {
  const { user, loading, permissions, hasPermission, hasAnyPermission, hasWorkspaceAccess, isSuperAdmin } = useAuth();
  const adminConsoleUrl = import.meta.env.VITE_ADMIN_URL || "http://localhost:5174";

  const openSuperadminConsole = async () => {
    try {
      const { code } = await api("/auth/handoff", { method: "POST", auth: true });
      window.open(`${adminConsoleUrl}/?handoff=${encodeURIComponent(code)}`, "_blank", "noopener");
    } catch {
      window.open(adminConsoleUrl, "_blank", "noopener");
    }
  };

  const availableTabs = useMemo(() => {
    const list = [];
    if (hasPermission("users:read")) list.push({ id: "users", label: "Users & Roles", icon: Users });
    if (hasAnyPermission("products:write", "inventory:write")) {
      list.push({ id: "catalog", label: "Catalog & SKUs", icon: Boxes });
    }
    if (hasPermission("orders:fulfill")) list.push({ id: "orders", label: "Orders & Fulfillment", icon: PackageCheck });
    if (hasPermission("finance:read")) list.push({ id: "finance", label: "Finance & Verification", icon: IndianRupee });
    if (hasPermission("roles:assign_admin")) {
      list.push({ id: "smtp", label: "Email / SMTP", icon: MailCheck });
      list.push({ id: "gateway", label: "Payment Gateway", icon: CreditCard });
    }
    return list;
  }, [hasPermission, hasAnyPermission]);

  const [selectedTab, setSelectedTab] = useState("");
  const activeTab = availableTabs.some((t) => t.id === selectedTab)
    ? selectedTab
    : availableTabs[0]?.id || "";

  if (loading) return null;
  if (!user) return <Navigate to="/login" state={{ from: "/dashboard" }} replace />;
  if (!hasWorkspaceAccess) return <Navigate to="/account" replace />;

  return (
    <div className="min-h-screen bg-muted/30">
      <Header />
      <main className="container mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border bg-card p-6 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-accent" />
              <h1 className="text-2xl font-bold">{user.roleLabel || cap(user.role)} Workspace</h1>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Signed in as {user.name} ({user.email})
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {permissions.map((perm) => (
                <Badge key={perm} variant="secondary" className="font-mono text-[11px]">
                  {perm}
                </Badge>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {isSuperAdmin && (
              <Button size="sm" onClick={openSuperadminConsole}>
                <ExternalLink className="mr-1.5 h-4 w-4" /> Open Superadmin Console (:5174)
              </Button>
            )}
            <Link to="/account">
              <Button variant="outline" size="sm">My Profile & Account</Button>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-b pb-3">
          {availableTabs.map((tab) => (
            <Button
              key={tab.id}
              variant={activeTab === tab.id ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedTab(tab.id)}
              className="gap-1.5"
            >
              <tab.icon className="h-4 w-4" />
              {tab.label}
            </Button>
          ))}
        </div>

        {activeTab === "users" && hasPermission("users:read") && <UsersAndRolesPanel />}
        {activeTab === "catalog" && hasAnyPermission("products:write", "inventory:write") && <CatalogSkuPanel />}
        {activeTab === "orders" && hasPermission("orders:fulfill") && <OrdersFulfillmentPanel />}
        {activeTab === "finance" && hasPermission("finance:read") && <FinanceVerificationPanel />}
        {activeTab === "smtp" && hasPermission("roles:assign_admin") && <SmtpSettingsPanel />}
        {activeTab === "gateway" && hasPermission("roles:assign_admin") && <PaymentGatewayPanel />}
      </main>
      <Footer />
    </div>
  );
}
