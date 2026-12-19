# Vidhyum Industrial Electricals — E-Commerce Platform

B2B & B2C industrial electrical components platform with two isolated React frontends (**Buyers Storefront** on `:5173` and **Superadmin Console** on `:5174`) sharing a single **Express + SQLite 3** backend (`:5000`), with a PostgreSQL-ready schema (`server/schema.pg.sql`).

> 📄 Full project documentation (architecture, code snippets, and live screenshots including Razorpay Checkout): **[Vidhyum_Project_Documentation.pdf](./Vidhyum_Project_Documentation.pdf)**

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Buyers Storefront (`:5173`)** | React 19, Vite 8, React Router DOM 7, Tailwind CSS 3, Radix UI / shadcn, TanStack React Query, Lucide Icons, Sonner |
| **Superadmin Console (`:5174`)** | React 19, Vite 8, Tailwind CSS 3, Lucide Icons, Sonner (`admin-dashboard/`) |
| **Backend API (`:5000`)** | Node.js (`v25+`, ESM), Express 4, `helmet`, `express-rate-limit`, `jsonwebtoken` (JWT), `bcryptjs`, `nodemailer` (SMTP), `pg`, `cors`, `dotenv` |
| **Database** | Built-in **SQLite 3** (`node:sqlite`, WAL mode, foreign keys ON, ACID transactions) + **PostgreSQL 14+** schema (`server/schema.pg.sql`, `server/migrate-pg.js`) |

---

## How to Start Locally (3 Terminals)

Run each service from the project root in its own terminal:

```bash
# 1) Shared Backend API Server (http://localhost:5000)
cd server
cp .env.example .env      # configure JWT_SECRET, SUPER_ADMIN_EMAIL, SMTP_*, RAZORPAY_*, MERCHANT_UPI_ID
npm install
npm start

# 2) Buyers Storefront Frontend (http://localhost:5173, proxies /api -> :5000)
npm install
npm run dev

# 3) Separate Superadmin Console (http://localhost:5174, proxies /api -> :5000)
npm --prefix admin-dashboard install
npm run dev:admin
```

Open:
- **Buyers Storefront:** `http://localhost:5173`
- **Superadmin Console:** `http://localhost:5174` *(strictly gated behind Superadmin login; includes a redirection button to open `http://localhost:5173` in a new tab)*

---

## Database Schema & How to View Data

### Storage Files
- **Primary SQLite Database:** `server/data/vidhyum.db` (gitignored, 33 normalized tables).
- **SQL Schemas:** `server/schema.sql` (SQLite) and `server/schema.pg.sql` (PostgreSQL).
- **Sanitized Tester Backup:** `server/data/vidhyum.backup.sql` (`npm --prefix server run backup` — exports schema + 48 catalog products, zero personal credentials or PII).
- **PostgreSQL Migration Script:** `npm --prefix server run migrate:pg` (migrates `vidhyum.db` into PostgreSQL when `DATABASE_URL` is configured).

### Normalized Tables Overview
- **Core Commerce:** `users`, `staff_invites`, `addresses`, `products`, `orders`, `order_items`, `payments`.
- **Auth Security & Webhooks:** `otp_codes`, `used_tokens`, `login_attempts`, `webhook_events`.
- **Product / SKU Management:** `categories` (self-referencing tree), `brands`, `attributes`, `attribute_values`, `product_attribute_values`, `skus`, `sku_attribute_values`, `warehouses`, `inventory` (`qty_on_hand`, `qty_reserved`, `reorder_point`), `prices`, `price_tiers` (volume pricing), `media`, `tags`, `product_tags`, `discounts`, `offers`, `sku_offers`, `shipping_methods`, `sku_shipping_options`.
- **Internal-Only Procurement (Points 24–28):** `vendors`, `sku_procurement` (`approved_purchase_price`, `training_material_url`, `internal_notes`), `sku_vendors` — never exposed on public buyer endpoints.

### How to Inspect the Database
1. **VS Code (Easiest):** Install the **SQLite Viewer** extension and click `server/data/vidhyum.db`.
2. **DB Browser for SQLite:** Open `server/data/vidhyum.db` → **Browse Data**.
3. **Live Admin UI:** Sign in as Superadmin at `http://localhost:5174` to view live charts, orders, verified revenue, users/roles, and inventory alerts.

---

## Key Features & Workflows

### 1. Real User Authentication & Frontend Isolation
- **No Demo Logins / Quick-Fill Buttons:** Only real registered users can sign in via **Email OTP** or **Email + Password**.
- **Sign Up (`/signup`) & Reset (`/forgot-password`):** Verified via 6-digit hashed Email OTPs (`10` min TTL, `5` max attempts, `30s` resend cooldown).
- **Buyer Account (`/account`):** Edit name/phone, change email via OTP, change password, manage addresses, view orders/invoices, reorder, or delete account.
- **Security Isolation:** All admin workspace panels and `/dashboard` / `/admin/staff` routes are removed from the Buyers Storefront (`:5173`).

### 2. Superadmin Console (`:5174`)
- **Dashboard:** Live telemetry aligned strictly with verified paid revenue (`paymentStatus === "paid"`): `Sales Overview`, `Revenue Breakup`, `Monthly Earnings`, `Recent Transactions`, `Product Performance`, and `Top Catalog SKUs`.
- **Low-Stock SKU Alerts:** Clicking **Low Stock SKUs (≤ 10 qty)** filters **Catalog & SKUs** to only low-stock items, highlights low qty in yellow/amber (`red` at `0`), and plays a Web Audio beep alert on threshold drop.
- **Orders, COD & Finance Verification:** New COD orders start as `Pending COD Verification` (`cod_pending`) with **Approve Paid** / **Reject** controls in both **Orders & Fulfillment** and **Finance & Verification**.
- **Users & Roles:** Invite or promote `Admin`, `SKU Manager`, `Staff`, `Accountant`, and `Buyer`.
- **Email / SMTP:** Configure Gmail/custom SMTP credentials and send test emails.
- **Internal SKU APIs:** `GET /api/admin/sku-meta`, `GET /api/admin/skus`, `PUT /api/admin/skus/:skuId/procurement`, `PUT /api/admin/skus/:skuId/price-tiers`, and `/api/admin/vendors`.

### 3. Checkout, Razorpay & Payment Methods
All payment gateway keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `MERCHANT_UPI_ID`) are configured **strictly in `server/.env`** (removed from the Admin UI for security).
- **Razorpay Online Checkout:** Creates server-side orders, verifies HMAC-SHA256 `razorpay_signature`, and exposes an idempotent signed webhook (`POST /api/webhooks/razorpay`).
- **Direct UPI Transfer:** Enabled when `MERCHANT_UPI_ID` is set; buyer submits UTR reference (`Awaiting Payment Verification`).
- **NEFT / RTGS / IMPS Bank Transfer:** Configured via `BANK_*` env vars; buyer submits UTR + date (`Awaiting Payment Verification`).
- **B2B Purchase Order (`Net 15` / `Net 30` / `Net 45`):** Enters `Pending PO Approval`.
- **Cash on Delivery (COD):** Available up to `₹50,000` (`Pending COD Verification`).
- **Buyer-Safe Tiered Pricing:** `GET /api/products/:id/tiers?qty=15` returns public volume pricing tiers with zero internal procurement fields.

---

## Security Notes
- `helmet()` security headers, `express-rate-limit` (`300` req/15m on `/api`, `30` req/15m on auth routes), and DB-backed OTPs, used verification tokens, and 15-minute login lockouts.
- Passwords are `bcryptjs`-hashed; sessions use 7-day signed JWTs (`JWT_SECRET`).
