# Vidhyum Industrial Electricals — Unified E-Commerce & Admin Platform

B2B & B2C industrial electrical components platform with **two isolated React frontends** sharing **one Django REST backend** and **one SQLite database**, with live **Frappe / ERPNext** integration.

- **Vidhyum Buyer Storefront (`http://localhost:5174`)** — public customer-facing catalog, cart, checkout, and order tracking. No admin links are exposed.
- **Vidhyum Admin Console (`http://localhost:5173`)** — internal RBAC & operations portal (users, roles, catalog/SKUs, inventory, raw materials, orders, finance, calendar, audit logs, and live Sales dashboard).
- **Unified Django Backend (`http://localhost:8001`)** — single API serving both `/api/` (storefront compatibility endpoints) and `/api/v1/` (admin console, RBAC, catalog, inventory, orders, and Frappe sync).
- **Frappe / ERPNext (`http://127.0.0.1:8000`)** — optional ERP sync for Users, Items/SKUs, Sales Orders, Issues, ToDos, and Calendar events.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Buyer Storefront (`:5174`)** | React 19, Vite 8, React Router DOM 7, Tailwind CSS 3, Radix UI / shadcn, TanStack React Query, Lucide Icons, Sonner |
| **Admin Console (`:5173`)** | React 18, Vite 6, MUI v6, ApexCharts, Tabler Icons, Axios (`admin-dashboard/`) |
| **Unified Backend API (`:8001`)** | Python, Django 5, Django REST Framework, SimpleJWT (with token blacklisting & rotation), `django-cors-headers`, `django-filter` (`server/`) |
| **Database** | SQLite 3 (`server/db.sqlite3` — gitignored) |
| **ERP Integration (`:8000`)** | Frappe / ERPNext REST API & Webhooks (`erp.local`) |

---

## Role Separation & Access Control

| Platform | Default Sign-Up Role | Who Can Log In |
|---|---|---|
| **Buyer Storefront (`:5174`)** | Always **`buyer`** (`/api/auth/register`) | Customers / Buyers |
| **Admin Console (`:5173`)** | Always **`staff`** (awaiting role assignment by Admin/Superadmin) | Staff, Managers, Admin, Superadmin (**`buyer` accounts are blocked**) |

---

## How to Start Locally

Run each service in its own PowerShell terminal window:

```powershell
# 1) Unified Django Backend (http://localhost:8001)
cd server
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env      # configure SECRET_KEY, FRAPPE_URL, FRAPPE_API_KEY, FRAPPE_API_SECRET
python manage.py migrate
python manage.py seed_rbac
python manage.py seed_vidhyum_skus
python manage.py runserver 0.0.0.0:8001

# 2) Vidhyum Admin Console (http://localhost:5173)
cd admin-dashboard
npm install
npm run dev -- --port 5173

# 3) Vidhyum Buyer Storefront (http://localhost:5174)
npm install
npm run dev -- --port 5174

# 4) Frappe / ERPNext Bench (WSL2, http://127.0.0.1:8000 — optional)
wsl -e bash -lc 'export NVM_DIR=$HOME/.nvm; . $NVM_DIR/nvm.sh; cd /home/arena/frappe/frappe-bench && bench start'
```

---

## Key Features

- **Unified Single Backend & Database:** All storefront actions (catalog browsing, stock levels, checkout, order placement, order history, invoices) and admin console actions share `server/db.sqlite3`. Placing an order on the storefront immediately deducts stock via `StockLevel` / `StockMovement` and appears in Admin Orders & Sales charts.
- **Dashboard Users / Sales Toggle:** Switch the entire 2-row `/dashboard` view between **Users** (RBAC user/role overview, account status donut, activity timeline, role directory) and **Sales** (Sales Overview dual-bar chart with date ranges, Revenue Breakup donut, Monthly Earnings sparkline, Recent Transactions, and Recent Orders).
- **Catalog & SKUs (`/skus`):** 54 SKUs (including all 48 Vidhyum industrial products with images), categories, brands, INR pricing/MRP, low-stock alerts, CSV export, and Frappe sync.
- **Orders & Fulfillment (`/orders`):** Vidhyum order management, status progression, tax invoices, CSV export, and Sales Order sync to Frappe.
- **Finance & Verification (`/finance`):** Payment verification queue (`paid`, `pending_verification`, `po_pending`, `cod_pending`).
- **RBAC & Security:** 21 granular permissions, 8 system roles, JWT rotation + blacklisting, OTP rate limiting & 30s resend cooldown, session history & force logout, and audit logs.
- **Frappe / ERPNext Integration:** Issues, ToDos, Calendar with Google Sync trigger, in-app notification bell, two-way webhooks, and synced Items & Sales Orders.

---

## Repository Structure

```text
vidhyum-ecommerce/
├── src/                  # Vidhyum Buyer Storefront (React + Vite, :5174)
├── public/products/      # Product images
├── admin-dashboard/      # Vidhyum Admin Console (React + MUI + Vite, :5173)
├── server/               # Unified Django Backend (:8001)
│   ├── accounts/         # Auth, OTP, users, notifications, Frappe integration
│   ├── rbac/             # Roles, permissions, audit logs
│   ├── catalog/          # Categories, brands, products (SKUs), images
│   ├── inventory/        # Warehouses, stock levels, stock movements, materials
│   ├── orders/           # Addresses, orders, payments, invoices, sales analytics
│   └── shop/             # Storefront compatibility API (/api/*)
└── README.md
```

---

## Security Notes
- Never commit `.env`, `server/.env`, `server/db.sqlite3`, `node_modules/`, or `server/venv/` — all are excluded in `.gitignore`.
- Configure `SECRET_KEY`, `FRAPPE_*`, and SMTP credentials inside `server/.env` (template at `server/.env.example`).
