# Vidhyum Industrial Electricals — E-Commerce Platform

B2B & B2C industrial electrical components storefront built with **React + Vite + Tailwind/shadcn** on the frontend and an **Express + JWT + Nodemailer** backend (`server/index.js`).

---

## Quick Start for Testers

Run the backend API server and frontend dev server in two terminals:

```bash
# 1) Backend API server (http://localhost:5000)
cd server
cp .env.example .env      # optional: configure SUPER_ADMIN_EMAIL, SMTP_*, RAZORPAY_*
npm install
npm start

# 2) Frontend dev server (http://localhost:5173, proxies /api -> :5000)
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

> **Note:** If `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are left empty, OTP verification codes appear in the UI in dev mode and print in the backend terminal. Once Gmail/SMTP credentials are configured (in `server/.env` or **My Account → Email / SMTP**), real OTP emails are delivered to users' inboxes.

---

## How the App Works (Tester Guide)

### 1. Authentication (`/login`, `/signup`, `/forgot-password`)
- **Email + OTP Login & Password Login:** Users can sign in at `/login` either with **Email OTP** (6-digit code) or **Email + Password** (with a show/hide password toggle).
- **Signup:** `/signup` verifies the user's email with a 6-digit OTP first, then collects full name, phone number, and password (`>= 8` characters with at least one letter and one number) to create an account.
- **Account Management (`/account`):** Signed-in users can update their profile (name & phone), verify & change their email address via OTP, change their password, manage saved shipping addresses, track orders, and delete their own account (except `super_admin`).
- **Quick Role Testing (Non-Production):** On `/login`, seeded RBAC test accounts appear under **Role Access Accounts** (click any role pill to auto-fill its email). Default password for seeded accounts: `Vidhyum@123` (or `DEV_RBAC_PASSWORD`).

### 2. Role-Based Access Control (RBAC)
Every role gets dedicated workspace panels inside **My Account** (`/account`) and `/dashboard`:

| Role | Seeded Email | Key Capabilities |
|---|---|---|
| **Super Admin** | Set via `SUPER_ADMIN_EMAIL` | Full access: assign Admins/roles, SMTP & Payment Gateway settings, User management, Catalog/SKUs, Orders, Finance verification |
| **Admin** | `admin@vidhyum.in` | Manage non-admin users & roles, Catalog/SKUs, Order fulfillment, Finance & Payment verification |
| **SKU Manager** | `skumanager@vidhyum.in` | Add, edit, and restock products & prices (`products:write`, `inventory:write`) |
| **Staff** | `staff@vidhyum.in` | View orders and update fulfillment status (`Confirmed` → `Processing` → `Packed` → `In Transit` → `Delivered`) |
| **Accountant** | `accountant@vidhyum.in` | Verify or reject submitted UPI/NEFT UTR references and approve Purchase Orders (`finance:verify`) |
| **Buyer** | `buyer@vidhyum.in` | Browse 48 industrial electrical products across 12 categories, add to cart/wishlist, request RFQs, checkout, and view own orders |

> In production, `SUPER_ADMIN_EMAIL` in `server/.env` controls which account holds the `super_admin` role.

### 3. Real Checkout & Payment Verification (`/cart` → `/checkout`)
Only authenticated users can place orders. Shipping charges are `₹250` for subtotals up to `₹5,000` and free above `₹5,000`.

- **Razorpay Online Payment:** Available when `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` are configured in **My Account → Payment Gateway** (or `server/.env`). The backend creates a Razorpay order, verifies the `razorpay_signature` HMAC-SHA256 on completion, marks the order `Confirmed`, and deducts inventory.
- **Direct UPI Transfer:** Shown when `MERCHANT_UPI_ID` is configured in Payment Gateway settings. Buyer pays via UPI QR/ID and submits the 10–24 char UTR reference → order enters `Awaiting Payment Verification`.
- **NEFT / RTGS / IMPS Bank Transfer:** Buyer transfers to the listed Vidhyum bank details and submits a 10–24 char UTR reference + date → order enters `Awaiting Payment Verification`.
- **B2B Purchase Order (Net 15 / 30 / 45):** Requires PO number and company name → order enters `Pending PO Approval`.
- **Cash on Delivery (COD):** Available for totals up to `₹50,000` → immediately creates a `Confirmed` order and deducts inventory.

### 4. End-to-End Order Lifecycle to Test
1. **Buyer** adds items to cart and places a **Bank Transfer / UPI / PO** order at `/checkout`.
2. **Accountant** (or Admin / Super Admin) signs in, opens **Finance & Verification**, and clicks **Approve / Verify** (marks order `Confirmed` and deducts stock) or **Reject Payment** (marks `Payment Rejected` and restores stock if deducted).
3. **Staff** (or Admin / Super Admin) opens **Order Fulfillment** and moves the confirmed order through `Processing` → `Packed` → `In Transit` → `Delivered`.
4. **SKU Manager** edits stock quantities or adds new SKUs in **Catalog & SKUs** and immediately sees updated availability on `/products`.

---

## Security & Persistence Notes
- OTPs are 6 digits, hashed, valid for 10 minutes (max 5 attempts, 30-second resend cooldown).
- Passwords are `bcryptjs`-hashed; logins lock for 15 minutes after 5 failed attempts.
- Sessions use 7-day signed JWTs (`JWT_SECRET`).
- Runtime application data (`users`, `orders`, `payments`, `addresses`, `staffInvites`) is stored locally in `server/data/db.json` (gitignored); `src/data/products.json` holds the product catalog.
