# Vidhyum Industrial Electricals — E-Commerce Platform

B2B & B2C industrial electrical components platform built with two isolated frontends — a **Buyers Storefront** (`:5173`) and a **Superadmin Console** (`:5174`) — connected to a single shared **Express + JWT + Nodemailer** backend (`server/index.js`, `:5000`).

---

## Quick Start for Testers

Run the shared backend and both frontends in separate terminals:

```bash
# 1) Shared Backend API server (http://localhost:5000)
cd server
cp .env.example .env      # set JWT_SECRET, SUPER_ADMIN_EMAIL, SMTP_*, RAZORPAY_*
npm install
npm start

# 2) Buyers Storefront Frontend (http://localhost:5173, proxies /api -> :5000)
npm install
npm run dev

# 3) Separate Superadmin Dashboard Frontend (http://localhost:5174, proxies /api -> :5000)
npm --prefix admin-dashboard install
npm run dev:admin
```

Open:
- **Buyers Storefront:** `http://localhost:5173`
- **Superadmin Console:** `http://localhost:5174` *(strictly gated behind Superadmin login; includes a redirection button to open `http://localhost:5173` in a new tab)*

> **Note:** Configure `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` in `server/.env` (or in the Superadmin Console under **Email / SMTP**) for real inbox OTP delivery. If left blank, OTPs run in dev fallback mode and print in the backend terminal.

---

## How the App Works (Tester Guide)

### 1. Real User Authentication & Storefront Isolation
- **No Demo Logins / Quick-Fill Buttons:** Only real registered users can sign in.
- **Sign Up (`/signup`):** Enter an email → verify the 6-digit Email OTP → submit full name, phone number, and password (`>= 8` characters with at least one letter and one number).
- **Sign In (`/login`):** Users authenticate with **Email OTP** or **Email + Password** (with show/hide toggle).
- **Forgot Password (`/forgot-password`):** Registered users reset passwords via Email OTP verification.
- **Buyer Account (`/account`):** Manage profile name & phone, verify & update email via OTP, change password, save shipping addresses, track orders, download invoices, reorder, or permanently delete non-superadmin accounts.
- **Frontend Security Isolation:** Admin/Superadmin workspace panels and routes are completely removed from the Buyers Storefront (`:5173`), and no cross-origin admin token handoff exists between `:5173` and `:5174`.

### 2. Superadmin Setup & Role-Based Access Control (`:5174`)
1. Set `SUPER_ADMIN_EMAIL=<your-email>` in `server/.env`.
2. Register or sign up with that email via the normal `/signup` Email OTP flow — that account is granted `super_admin`.
3. Open `http://localhost:5174` and sign in with your Superadmin credentials (Password or Email OTP). Only `role === "super_admin"` can unlock the console.

Inside the **Superadmin Console (`:5174`)**:
- **Dashboard:** Live telemetry from shared `db.json` & `products.json` (`Sales Overview`, `Revenue Breakup`, `Monthly Earnings`, `Recent Transactions`, `Product Performance`, and `Top Catalog SKUs`).
- **Users & Roles:** Invite new team members or change existing users' roles (`Admin`, `SKU Manager`, `Staff`, `Accountant`, `Buyer`). Invited emails receive an onboarding email and gain their assigned role upon completing `/signup` OTP verification.
- **Catalog & SKUs:** Create, edit, restock, and remove products in `src/data/products.json` (changes reflect immediately on `:5173`).
- **Orders & Fulfillment:** Track customer orders and update status (`Confirmed` → `Processing` → `Packed` → `In Transit` → `Delivered`).
- **Finance & Verification:** Verify or reject UPI/NEFT UTR references and Purchase Orders (`Approve & Confirm` deducts stock; `Reject` restores stock if deducted).
- **Email / SMTP & Payment Gateway:** Manage Gmail/custom SMTP settings (plus **Send Test Email**) and Razorpay / Merchant UPI gateway credentials.
- **Open Buyer Storefront:** Redirects directly to `http://localhost:5173` in a new browser tab.

### 3. Real Checkout & Payment Methods (`/cart` → `/checkout`)
Authenticated users can place orders using:
- **Razorpay Online Payment:** When `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` are configured in **Payment Gateway** (or `server/.env`), the backend creates a Razorpay order and verifies the HMAC-SHA256 `razorpay_signature`.
- **Direct UPI Transfer:** When `MERCHANT_UPI_ID` is set, buyers submit a 10–24 char UTR reference (`Awaiting Payment Verification`).
- **NEFT / RTGS / IMPS Bank Transfer:** Buyers transfer to the listed account and submit UTR + date (`Awaiting Payment Verification`).
- **B2B Purchase Order (`Net 15` / `Net 30` / `Net 45`):** Enters `Pending PO Approval`.
- **Cash on Delivery (COD):** Available for totals up to `₹50,000` (`Confirmed` immediately).

Shipping is `₹250` for subtotals up to `₹5,000` and free above `₹5,000`.

---

## Security & SQL Database Notes
- **Database Engine:** Built-in **SQLite 3** (`node:sqlite`, WAL mode, foreign keys enforced, ACID transactions) defined in `server/schema.sql` and stored locally in `server/data/vidhyum.db` (gitignored).
- **Tables:** `users`, `staff_invites`, `addresses`, `products`, `orders`, `order_items`, and `payments`.
- **Sanitized Backup for Testers:** Run `npm --prefix server run backup` (or use `server/data/vidhyum.backup.sql`) to export a clean SQL schema + product catalog dump with zero personal credentials or PII.
- OTPs are 6 digits, hashed, expire in 10 minutes (max 5 attempts, 30-second resend cooldown).
- Passwords use `bcryptjs`; login locks for 15 minutes after 5 consecutive failures.
- Sessions use 7-day signed JWTs (`JWT_SECRET`).
