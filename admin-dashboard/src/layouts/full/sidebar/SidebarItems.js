import {
  IconBuildingWarehouse,
  IconCalendar,
  IconCategory,
  IconCurrencyRupee,
  IconFileDescription,
  IconHistory,
  IconLayoutDashboard,
  IconLock,
  IconPackages,
  IconPhoto,
  IconShieldLock,
  IconShoppingBag,
  IconShoppingCart,
  IconUserCircle,
  IconUsers,
} from "@tabler/icons-react";

// Only pages that exist are listed. Add a new module under its group.
const Menuitems = [
  { navlabel: true, subheader: "OVERVIEW" },
  { id: "dashboard", title: "Dashboard", icon: IconLayoutDashboard, href: "/dashboard", permission: null },

  { navlabel: true, subheader: "PRODUCTS" },
  { id: "skus", title: "Products", icon: IconPackages, href: "/skus", permission: "sku.view" },
  { id: "master-data", title: "Categories & Brands", icon: IconCategory, href: "/master-data", permission: "sku.view" },
  { id: "attributes", title: "Attributes", icon: IconPackages, href: "/attributes", permission: "sku.view" },

  { navlabel: true, subheader: "STOCK" },
  { id: "inventory", title: "Warehouse & Inventory", icon: IconBuildingWarehouse, href: "/inventory", permission: "inventory.view" },
  { id: "stock-reservations", title: "Stock Reservations", icon: IconLock, href: "/stock-reservations", permission: "inventory.view" },
  { id: "stock-movements", title: "Stock Movements", icon: IconHistory, href: "/stock-movements", permission: "inventory.view" },

  { navlabel: true, subheader: "SALES" },
  { id: "quotes", title: "Quotations (RFQ)", icon: IconFileDescription, href: "/quotes", permission: "orders.manage" },
  { id: "orders", title: "Orders & Fulfilment", icon: IconShoppingCart, href: "/orders", permission: "orders.view" },
  { id: "returns", title: "Returns & Refunds", icon: IconHistory, href: "/returns", permission: "orders.view" },
  { id: "coupons", title: "Coupons", icon: IconCurrencyRupee, href: "/coupons", permission: "orders.manage" },
  { id: "finance", title: "Payments", icon: IconCurrencyRupee, href: "/finance", permission: "finance.view" },

  { navlabel: true, subheader: "CMS" },
  { id: "cms-banners", title: "Banners & Ads", icon: IconPhoto, href: "/cms/banners", permission: "cms.view" },
  { id: "cms-site-content", title: "Site Content", icon: IconFileDescription, href: "/cms/site-content", permission: "cms.view" },

  { navlabel: true, subheader: "USERS" },
  { id: "users-staff", title: "Staff", icon: IconUsers, href: "/users/staff", permission: "users.view" },
  { id: "users-buyers", title: "Buyers", icon: IconShoppingBag, href: "/users/buyers", permission: "users.view" },

  { navlabel: true, subheader: "ADMINISTRATION" },
  { id: "roles", title: "Roles & Permissions", icon: IconShieldLock, href: "/roles", permission: "roles.view" },
  { id: "audit-logs", title: "Audit Logs", icon: IconHistory, href: "/audit-logs", permission: "audit.view", requiredRole: "superadmin" },

  { navlabel: true, subheader: "MY WORKSPACE" },
  { id: "calendar", title: "Calendar", icon: IconCalendar, href: "/calendar", permission: null },
  { id: "profile", title: "My Profile", icon: IconUserCircle, href: "/profile", permission: null },
];

export default Menuitems;