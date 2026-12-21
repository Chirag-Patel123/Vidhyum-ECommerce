import {
  IconBox,
  IconBuildingWarehouse,
  IconCalendar,
  IconCurrencyRupee,
  IconHistory,
  IconLayoutDashboard,
  IconPackages,
  IconShieldLock,
  IconShoppingCart,
  IconUserCircle,
  IconUsers,
} from "@tabler/icons-react";

const Menuitems = [
  {
    navlabel: true,
    subheader: "HOME",
  },
  {
    id: "dashboard",
    title: "Dashboard",
    icon: IconLayoutDashboard,
    href: "/dashboard",
    permission: null,
  },
  {
    id: "calendar",
    title: "Calendar",
    icon: IconCalendar,
    href: "/calendar",
    permission: null,
  },
  {
    navlabel: true,
    subheader: "WORKSPACES",
  },
  {
    id: "inventory",
    title: "Inventory",
    icon: IconBuildingWarehouse,
    href: "/inventory",
    permission: "inventory.view",
  },
  {
    id: "skus",
    title: "Catalog & SKUs",
    icon: IconPackages,
    href: "/skus",
    permission: "sku.view",
  },
  {
    id: "materials",
    title: "Materials",
    icon: IconBox,
    href: "/materials",
    permission: "materials.view",
  },
  {
    id: "orders",
    title: "Orders & Fulfillment",
    icon: IconShoppingCart,
    href: "/orders",
    permission: "orders.view",
  },
  {
    id: "finance",
    title: "Finance & Verification",
    icon: IconCurrencyRupee,
    href: "/finance",
    permission: "finance.view",
  },
  {
    navlabel: true,
    subheader: "MANAGEMENT",
  },
  {
    id: "users",
    title: "Users",
    icon: IconUsers,
    href: "/users",
    permission: "users.view",
  },
  {
    id: "roles",
    title: "Roles & Permissions",
    icon: IconShieldLock,
    href: "/roles",
    permission: "roles.view",
  },
  {
    id: "audit-logs",
    title: "Logs",
    icon: IconHistory,
    href: "/audit-logs",
    permission: "audit.view",
    requiredRole: "superadmin",
  },
  {
    navlabel: true,
    subheader: "ACCOUNT",
  },
  {
    id: "profile",
    title: "My Profile",
    icon: IconUserCircle,
    href: "/profile",
    permission: null,
  },
];

export default Menuitems;
