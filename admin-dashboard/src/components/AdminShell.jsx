import { useState } from "react";
import {
  Bell,
  Boxes,
  CreditCard,
  ExternalLink,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  MailCheck,
  Menu,
  PackageCheck,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { BUYER_APP_URL } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

const NAV_GROUPS = [
  {
    heading: "HOME",
    items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    heading: "ADMIN WORKSPACE",
    items: [
      { id: "users", label: "Users & Roles", icon: Users },
      { id: "catalog", label: "Catalog & SKUs", icon: Boxes },
      { id: "orders", label: "Orders & Fulfillment", icon: PackageCheck },
      { id: "finance", label: "Finance & Verification", icon: IndianRupee },
    ],
  },
  {
    heading: "INTEGRATIONS",
    items: [
      { id: "smtp", label: "Email / SMTP", icon: MailCheck },
      { id: "gateway", label: "Payment Gateway", icon: CreditCard },
    ],
  },
];

export function AdminShell({ activeSection, onSelectSection, onOpenLowStock, summary, children }) {
  const { user, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const pendingAlerts = Number(summary?.pendingVerifications || 0) + Number(summary?.lowStockCount || 0);

  const openBuyerTab = () => {
    window.open(BUYER_APP_URL, "_blank", "noopener,noreferrer");
  };

  const selectItem = (id) => {
    onSelectSection(id);
    setSidebarOpen(false);
    setNotifOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      {/* Brand */}
      <div className="flex h-[70px] items-center gap-2.5 border-b border-[#E5EAEF] px-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#5D87FF] text-white shadow-sm">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <p className="text-base font-bold leading-tight text-[#2A3547]">Vidhyum</p>
          <p className="text-[11px] font-medium text-[#5A6A85]">Superadmin Console</p>
        </div>
      </div>

      {/* Nav Groups */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-4 py-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-[#2A3547]">
              {group.heading}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const active = activeSection === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectItem(item.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? "bg-[#5D87FF] text-white shadow-sm"
                        : "text-[#2A3547] hover:bg-[#ECF2FF] hover:text-[#5D87FF]"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-[18px] w-[18px]" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          active ? "bg-white/20 text-white" : "bg-[#ECF2FF] text-[#5D87FF]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sidebar Bottom Card — Redirect to Buyers Storefront */}
      <div className="p-4">
        <div className="rounded-xl bg-[#ECF2FF] p-4">
          <p className="text-xs font-bold text-[#2A3547]">Buyers Storefront</p>
          <p className="mt-1 text-[11px] text-[#5A6A85]">Shared backend (:5000) keeps inventory & orders synced.</p>
          <button
            type="button"
            onClick={openBuyerTab}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5D87FF] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#4570EA]"
          >
            <span>Open Buyer Storefront</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F5F7FA]">
      {/* Deep Navy Top Connection Bar (Modernize style) */}
      <div className="sticky top-0 z-40 flex h-11 items-center justify-between bg-[#001644] px-4 text-xs text-white/90 sm:px-6">
        <div className="flex items-center gap-3 truncate">
          <span className="font-bold tracking-tight text-white">VIDHYUM ADMIN</span>
          <span className="hidden h-3.5 w-px bg-white/25 sm:inline-block" />
          <span className="hidden text-white/75 sm:inline">
            Isolated Admin Console (:5174) · Shared Backend (:5000)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openBuyerTab}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#5D87FF] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#4570EA]"
          >
            <span>Open Buyer Storefront</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="flex">
        {/* Desktop Fixed Sidebar */}
        <aside className="hidden w-[270px] flex-shrink-0 border-r border-[#E5EAEF] bg-white lg:block lg:min-h-[calc(100vh-44px)]">
          <div className="sticky top-11 h-[calc(100vh-44px)]">{sidebarContent}</div>
        </aside>

        {/* Mobile Drawer Sidebar */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="fixed inset-0 bg-black/40" onClick={() => setSidebarOpen(false)} />
            <div className="relative z-10 h-full w-[270px] bg-white shadow-xl">
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="absolute right-3 top-4 rounded-lg p-1.5 text-[#5A6A85] hover:bg-[#F5F7FA]"
              >
                <X className="h-5 w-5" />
              </button>
              {sidebarContent}
            </div>
          </div>
        )}

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* App Topbar */}
          <header className="sticky top-11 z-30 flex h-[70px] items-center justify-between border-b border-[#E5EAEF] bg-white/95 px-4 backdrop-blur sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg p-2 text-[#5A6A85] hover:bg-[#F5F7FA] lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-base font-bold text-[#2A3547] sm:text-lg">
                  {NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeSection)?.label || "Dashboard"}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Notification Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  className="relative flex h-9 w-9 items-center justify-center rounded-full text-[#5A6A85] transition hover:bg-[#ECF2FF] hover:text-[#5D87FF]"
                  aria-label="Notifications"
                >
                  <Bell className="h-5 w-5" />
                  {pendingAlerts > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#5D87FF]" />
                  )}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl border border-[#E5EAEF] bg-white p-4 shadow-xl">
                    <p className="text-xs font-bold text-[#2A3547]">Live Operational Alerts</p>
                    <div className="mt-2.5 space-y-2 text-xs">
                      <button
                        type="button"
                        onClick={() => selectItem("finance")}
                        className="flex w-full items-center justify-between rounded-lg bg-[#F5F7FA] px-3 py-2 text-left hover:bg-[#ECF2FF]"
                      >
                        <span>Pending Payment / PO / COD</span>
                        <span className="font-bold text-[#5D87FF]">{summary?.pendingVerifications || 0}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSidebarOpen(false);
                          setNotifOpen(false);
                          if (onOpenLowStock) onOpenLowStock();
                          else selectItem("catalog");
                        }}
                        className="flex w-full items-center justify-between rounded-lg bg-[#F5F7FA] px-3 py-2 text-left hover:bg-[#FEF5E5]"
                      >
                        <span>Low Stock SKUs (≤ 10 qty)</span>
                        <span className="font-bold text-[#FFAE1F]">{summary?.lowStockCount || 0}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Superadmin Pill & Sign out */}
              <div className="hidden items-center gap-2.5 rounded-full border border-[#E5EAEF] bg-[#F5F7FA] py-1 pl-1.5 pr-3 sm:flex">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#5D87FF] text-xs font-bold text-white">
                  {(user?.name || "S").charAt(0).toUpperCase()}
                </div>
                <div className="text-left leading-tight">
                  <p className="text-xs font-semibold text-[#2A3547]">{user?.name}</p>
                  <p className="text-[10px] font-medium text-[#5D87FF]">Super Admin</p>
                </div>
              </div>

              <button
                type="button"
                onClick={logout}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DFE5EF] px-3 text-xs font-semibold text-[#5A6A85] transition hover:bg-[#FDEDE8] hover:text-[#FA896B]"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </header>

          {/* Main Workspace Area */}
          <main className="mx-auto w-full max-w-[1280px] flex-1 p-4 sm:p-6">{children}</main>

          <footer className="border-t border-[#E5EAEF] bg-white px-6 py-4 text-center text-xs text-[#5A6A85]">
            Vidhyum Industrial Electricals · Superadmin Console · Shared Backend Architecture
          </footer>
        </div>
      </div>
    </div>
  );
}
