import "dotenv/config";
import express from "express";
import cors from "cors";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_FILE = path.join(__dirname, "data", "db.json");
const PRODUCTS_FILE = path.resolve(__dirname, "..", "src", "data", "products.json");

const PORT = process.env.PORT || 5000;
const CLIENT_ORIGINS = Array.from(
  new Set([
    ...(process.env.CLIENT_ORIGIN || "http://localhost:5173,http://localhost:5174")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
  ])
);
const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || "").trim().toLowerCase();
const COD_MAX_AMOUNT = 50000;

let gatewayConfig = {
  razorpayKeyId: (process.env.RAZORPAY_KEY_ID || "").trim(),
  razorpayKeySecret: (process.env.RAZORPAY_KEY_SECRET || "").trim(),
  merchantUpiId: (process.env.MERCHANT_UPI_ID || "").trim(),
  merchantName: (process.env.MERCHANT_NAME || "Vidhyum Industrial Electricals").trim(),
};
const isRazorpayConfigured = () =>
  Boolean(gatewayConfig.razorpayKeyId && gatewayConfig.razorpayKeySecret);
const razorpayMode = () => {
  if (!isRazorpayConfigured()) return "unconfigured";
  return gatewayConfig.razorpayKeyId.startsWith("rzp_live_") ? "live" : "test";
};

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;

/* ---------- RBAC definitions ---------- */
const ROLES = ["super_admin", "admin", "sku_manager", "staff", "accountant", "buyer"];
const ASSIGNABLE_ROLES = ["admin", "sku_manager", "staff", "accountant", "buyer"];
const STAFF_ROLES = ["manager", "sales", "support", "inventory"];

const ROLE_LABELS = {
  super_admin: "Super Admin",
  admin: "Admin",
  sku_manager: "SKU Manager",
  staff: "Staff",
  accountant: "Accountant",
  buyer: "Buyer",
};

const ROLE_PERMISSIONS = {
  super_admin: [
    "users:read",
    "users:manage",
    "roles:assign_admin",
    "products:read",
    "products:write",
    "inventory:write",
    "orders:read",
    "orders:fulfill",
    "finance:read",
    "finance:verify",
    "invoices:read",
  ],
  admin: [
    "users:read",
    "users:manage",
    "products:read",
    "products:write",
    "inventory:write",
    "orders:read",
    "orders:fulfill",
    "finance:read",
    "finance:verify",
    "invoices:read",
  ],
  sku_manager: ["products:read", "products:write", "inventory:write"],
  staff: ["products:read", "orders:read", "orders:fulfill"],
  accountant: ["orders:read", "finance:read", "finance:verify", "invoices:read"],
  buyer: ["shop:checkout", "orders:read_own", "addresses:manage_own"],
};

const getPermissions = (role) => ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.buyer;
const hasPermission = (user, perm) => getPermissions(user?.role).includes(perm);

const ORDER_STATUSES = [
  "Pending Payment",
  "Awaiting Payment Verification",
  "Pending PO Approval",
  "Confirmed",
  "Processing",
  "Packed",
  "In Transit",
  "Delivered",
  "Payment Rejected",
  "Cancelled",
];

const PAYMENT_METHODS = ["razorpay", "upi", "bank-transfer", "purchase-order", "cod"];
const BANK_TRANSFER_DETAILS = {
  beneficiary: "Vidhyum Industrial Electricals Pvt. Ltd.",
  bankName: "HDFC Bank",
  accountNumber: "50200048291034",
  ifsc: "HDFC0000421",
  branch: "Pune Industrial Estate",
};

let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET === "change-me") {
  JWT_SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("[warn] JWT_SECRET not set: using a temporary one. Logins reset on restart.");
}

/* ---------- products catalog (authoritative prices & stock, editable by SKU Manager) ---------- */
let productsList = [];
let productsById = new Map();

function loadProducts() {
  try {
    const list = JSON.parse(fs.readFileSync(PRODUCTS_FILE, "utf8"));
    productsList = Array.isArray(list) ? list : [];
    productsById = new Map(productsList.map((p) => [p.id, p]));
  } catch (err) {
    console.error("[warn] Could not load products.json:", err.message);
    productsList = [];
    productsById = new Map();
  }
}
function saveProducts(list) {
  productsList = list;
  productsById = new Map(productsList.map((p) => [p.id, p]));
  fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(productsList, null, 2));
}
loadProducts();

function deductOrderStock(order) {
  if (order.stockDeducted) return;
  const updated = productsList.map((p) => {
    const line = order.items.find((i) => i.productId === p.id);
    if (!line) return p;
    const nextQty = Math.max(0, Number(p.stockQuantity || 0) - line.quantity);
    return { ...p, stockQuantity: nextQty, inStock: nextQty > 0 };
  });
  saveProducts(updated);
  order.stockDeducted = true;
}

function restoreOrderStock(order) {
  if (!order.stockDeducted) return;
  const updated = productsList.map((p) => {
    const line = order.items.find((i) => i.productId === p.id);
    if (!line) return p;
    const nextQty = Number(p.stockQuantity || 0) + line.quantity;
    return { ...p, stockQuantity: nextQty, inStock: nextQty > 0 };
  });
  saveProducts(updated);
  order.stockDeducted = false;
}

/* ---------- tiny JSON "database" ---------- */
function loadDb() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      staffInvites: Array.isArray(parsed.staffInvites) ? parsed.staffInvites : [],
      addresses: Array.isArray(parsed.addresses) ? parsed.addresses : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    };
  } catch {
    return { users: [], staffInvites: [], addresses: [], orders: [], payments: [] };
  }
}
function saveDb(data) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}
const db = loadDb();
const persist = () => saveDb(db);

/* ---------- in-memory state ---------- */
const otps = new Map();
const usedTokens = new Set();
const loginFails = new Map();

/* ---------- helpers ---------- */
const normEmail = (v) => String(v || "").trim().toLowerCase();
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const findUser = (email) => db.users.find((u) => u.email === email);
const publicUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  role: u.role,
  roleLabel: ROLE_LABELS[u.role] || "Buyer",
  staffRole: u.staffRole || null,
  permissions: getPermissions(u.role),
  createdAt: u.createdAt,
});
const signSession = (u) =>
  jwt.sign({ sub: u.id, role: u.role }, JWT_SECRET, { expiresIn: "7d" });

function validatePassword(password, confirm) {
  if (!password || password.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password))
    return "Password must contain at least one letter and one number.";
  if (password !== confirm) return "Passwords do not match.";
  return null;
}

function validateAddressPayload(addr = {}, prefix = "") {
  const p = prefix ? `${prefix} ` : "";
  const firstName = String(addr.firstName || "").trim();
  const lastName = String(addr.lastName || "").trim();
  const company = String(addr.company || "").trim();
  const address = String(addr.address || "").trim();
  const city = String(addr.city || "").trim();
  const state = String(addr.state || "").trim();
  const pinCode = String(addr.pinCode || "").trim();
  const phone = String(addr.phone || "").replace(/[\s-]/g, "");

  if (!firstName) return { error: `${p}First name is required.`.trim() };
  if (!lastName) return { error: `${p}Last name is required.`.trim() };
  if (address.length < 5) return { error: `${p}Street address is required.`.trim() };
  if (!city) return { error: `${p}City is required.`.trim() };
  if (!state) return { error: `${p}State is required.`.trim() };
  if (!/^\d{6}$/.test(pinCode)) return { error: `${p}Enter a valid 6-digit PIN code.`.trim() };
  if (!/^\+?\d{10,15}$/.test(phone)) return { error: `${p}Enter a valid phone number (10–15 digits).`.trim() };

  return {
    value: { firstName, lastName, company, address, city, state, pinCode, phone },
  };
}

function razorpayAuthHeader(keyId = gatewayConfig.razorpayKeyId, keySecret = gatewayConfig.razorpayKeySecret) {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

async function verifyRazorpayCredentials(keyId, keySecret) {
  const resp = await fetch("https://api.razorpay.com/v1/orders?count=1", {
    headers: { Authorization: razorpayAuthHeader(keyId, keySecret) },
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.description || `Razorpay rejected credentials (HTTP ${resp.status}).`);
  }
}

async function createRazorpayOrder(order) {
  const resp = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: razorpayAuthHeader(),
    },
    body: JSON.stringify({
      amount: Math.round(order.total * 100),
      currency: "INR",
      receipt: order.id,
      notes: { userId: order.userId },
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.id) {
    throw new Error(data.error?.description || "Failed to initialize Razorpay order.");
  }
  return {
    mode: razorpayMode(),
    keyId: gatewayConfig.razorpayKeyId,
    razorpayOrderId: data.id,
    amount: data.amount,
    currency: data.currency || "INR",
  };
}

async function fetchAndCaptureRazorpayPayment(paymentId, expectedOrderId, expectedAmountPaise) {
  const resp = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: razorpayAuthHeader() },
  });
  let p = await resp.json().catch(() => ({}));
  if (!resp.ok || !p.id) {
    throw new Error(p.error?.description || "Could not verify payment with Razorpay API.");
  }
  if (p.order_id && expectedOrderId && p.order_id !== expectedOrderId) {
    throw new Error("Razorpay payment does not match this order.");
  }
  if (Number(p.amount) !== expectedAmountPaise) {
    throw new Error("Razorpay payment amount mismatch.");
  }
  if (p.status === "authorized") {
    const capResp = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/capture`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: razorpayAuthHeader(),
      },
      body: JSON.stringify({ amount: expectedAmountPaise, currency: "INR" }),
    });
    const capData = await capResp.json().catch(() => ({}));
    if (!capResp.ok) {
      throw new Error(capData.error?.description || "Failed to capture authorized Razorpay payment.");
    }
    p = capData;
  }
  if (p.status !== "captured") {
    throw new Error(`Payment not captured on Razorpay (status: ${p.status}).`);
  }
  return p;
}

/* ---------- mail & dynamic SMTP verification ---------- */
const ENV_FILE = path.join(__dirname, ".env");
let smtpConfig = {
  host: (process.env.SMTP_HOST || "").trim(),
  port: Number(process.env.SMTP_PORT || 465),
  user: (process.env.SMTP_USER || "").trim(),
  pass: (process.env.SMTP_PASS || "").trim(),
  mailFrom: (process.env.MAIL_FROM || "").trim(),
};
let transporter = null;
const smtpStatus = {
  configured: false,
  verified: false,
  error: "SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured.",
};

function buildTransporter(cfg) {
  const ready = Boolean(cfg.host && cfg.user && cfg.pass);
  if (!ready) return null;
  const port = Number(cfg.port || 465);
  return nodemailer.createTransport({
    host: cfg.host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: { user: cfg.user, pass: cfg.pass },
  });
}

function updateEnvFile(map) {
  try {
    const raw = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8") : "";
    const lines = raw.split(/\r?\n/);
    const seen = new Set();
    const updated = lines.map((line) => {
      const m = /^([A-Z0-9_]+)=/.exec(line);
      if (m && Object.prototype.hasOwnProperty.call(map, m[1])) {
        seen.add(m[1]);
        return `${m[1]}=${map[m[1]]}`;
      }
      return line;
    });
    for (const [k, v] of Object.entries(map)) {
      if (!seen.has(k)) updated.push(`${k}=${v}`);
    }
    fs.writeFileSync(ENV_FILE, updated.join("\n"));
  } catch (err) {
    console.warn("[warn] Could not update server/.env:", err.message);
  }
}

function saveSmtpToEnv(cfg) {
  updateEnvFile({
    SMTP_HOST: cfg.host,
    SMTP_PORT: String(cfg.port || 465),
    SMTP_USER: cfg.user,
    SMTP_PASS: cfg.pass,
    MAIL_FROM: `"${(cfg.mailFrom || `Vidhyum <${cfg.user}>`).replace(/"/g, "")}"`,
  });
}

async function applySmtpConfig(nextCfg, { persistEnv = false } = {}) {
  smtpConfig = {
    host: String(nextCfg.host || "").trim(),
    port: Number(nextCfg.port || 465),
    user: String(nextCfg.user || "").trim(),
    pass: String(nextCfg.pass || "").trim(),
    mailFrom: String(nextCfg.mailFrom || "").trim(),
  };
  const nextTransporter = buildTransporter(smtpConfig);
  if (!nextTransporter) {
    transporter = null;
    smtpStatus.configured = false;
    smtpStatus.verified = false;
    smtpStatus.error = "SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured.";
    if (persistEnv) saveSmtpToEnv(smtpConfig);
    return { ...smtpStatus };
  }

  transporter = nextTransporter;
  smtpStatus.configured = true;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await nextTransporter.verify();
      smtpStatus.verified = true;
      smtpStatus.error = null;
      if (persistEnv) saveSmtpToEnv(smtpConfig);
      console.log("[info] SMTP verified and ready to send real OTP emails.");
      return { ...smtpStatus };
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }
  transporter = nextTransporter;
  smtpStatus.configured = true;
  smtpStatus.verified = false;
  smtpStatus.error = lastErr?.message || "SMTP verification failed";
  console.error("[error] SMTP verification failed:", smtpStatus.error);
  return { ...smtpStatus };
}

applySmtpConfig(smtpConfig);

async function sendMail({ to, subject, text, html }) {
  if (!transporter) {
    console.log(`\n[DEV MAIL] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return { delivered: false, mode: "dev" };
  }
  try {
    await transporter.sendMail({
      from: smtpConfig.mailFrom || smtpConfig.user,
      to,
      subject,
      text,
      html,
    });
    smtpStatus.configured = true;
    smtpStatus.verified = true;
    smtpStatus.error = null;
    return { delivered: true, mode: "smtp" };
  } catch (err) {
    console.error("[SMTP sendMail error]", err.message);
    throw new Error(
      `Failed to send email via SMTP (${err.code || "SMTP_ERROR"}). Verify SMTP_HOST, SMTP_PORT, SMTP_USER, and App Password.`
    );
  }
}

const otpMail = (otp, purpose) => {
  const title =
    purpose === "reset"
      ? "Reset your password"
      : purpose === "login"
      ? "Sign in to Vidhyum"
      : purpose === "change_email"
      ? "Verify your new email address"
      : "Verify your email";
  const text = `Your Vidhyum verification code is ${otp}. It expires in 10 minutes. If you didn't request this, ignore this email.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto">
    <h2>${title}</h2><p>Your verification code is</p>
    <p style="font-size:32px;letter-spacing:8px;font-weight:bold">${otp}</p>
    <p>It expires in 10 minutes. If you didn't request this, you can ignore this email.</p></div>`;
  return { subject: `Vidhyum: ${title} (${otp})`, text, html };
};

/* ---------- app ---------- */
const app = express();
app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (CLIENT_ORIGINS.includes(origin)) return cb(null, true);
      if (
        process.env.NODE_ENV !== "production" &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return cb(null, true);
      }
      return cb(new Error("Origin not allowed by CORS"));
    },
  })
);
app.use(express.json());

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error(err);
    res.status(500).json({ message: err.message || "Something went wrong. Please try again." });
  });

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    smtpConfigured: smtpStatus.configured,
    smtpVerified: smtpStatus.verified,
    smtpError: smtpStatus.error,
    razorpayConfigured: isRazorpayConfigured(),
    razorpayMode: razorpayMode(),
  });
});

/* ---------- auth: OTP send / verify / login / register / reset ---------- */
app.post(
  "/api/auth/send-otp",
  wrap(async (req, res) => {
    const email = normEmail(req.body.email);
    const purpose = req.body.purpose;
    if (!isEmail(email)) return res.status(400).json({ message: "Enter a valid email." });
    if (!["register", "reset", "login", "change_email"].includes(purpose))
      return res.status(400).json({ message: "Invalid request." });

    const existing = findUser(email);
    if (purpose === "register" && existing)
      return res.status(409).json({ message: "An account with this email already exists. Please sign in." });
    if (purpose === "change_email" && existing)
      return res.status(409).json({ message: "This email is already associated with an account." });

    if (purpose === "login") {
      const fail = loginFails.get(email);
      if (fail && fail.lockedUntil > Date.now()) {
        return res.status(429).json({ message: "Too many failed attempts. Try again in a few minutes." });
      }
      if (!existing) {
        return res.status(404).json({
          message: "No account found with this email. Please create an account first.",
          code: "ACCOUNT_NOT_FOUND",
        });
      }
    }

    const generic = { message: "If the email is eligible, a verification code has been sent.", deliveryMode: transporter ? "smtp" : "dev" };
    if (purpose === "reset" && !existing) return res.json(generic);

    const key = `${purpose}:${email}`;
    const prev = otps.get(key);
    if (prev && Date.now() - prev.sentAt < OTP_RESEND_MS) {
      const wait = Math.ceil((OTP_RESEND_MS - (Date.now() - prev.sentAt)) / 1000);
      return res.status(429).json({ message: `Please wait ${wait}s before requesting another code.` });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    otps.set(key, {
      hash: bcrypt.hashSync(otp, 8),
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
      sentAt: Date.now(),
    });
    const mailResult = await sendMail({ to: email, ...otpMail(otp, purpose) });

    const payload =
      purpose === "login"
        ? {
            message: mailResult.delivered
              ? `A 6-digit sign-in code has been emailed to ${email}.`
              : `SMTP is not configured in server/.env — use the dev OTP below (not sent to ${email} inbox).`,
            deliveryMode: mailResult.mode,
          }
        : {
            message: mailResult.delivered
              ? `We sent a 6-digit verification code to ${email}.`
              : `SMTP is not configured in server/.env — use the dev OTP below (not sent to ${email} inbox).`,
            deliveryMode: mailResult.mode,
          };

    if (!transporter && process.env.NODE_ENV !== "production") {
      payload.devOtp = otp;
    }
    res.json(payload);
  })
);

app.post(
  "/api/auth/verify-otp",
  wrap(async (req, res) => {
    const email = normEmail(req.body.email);
    const purpose = req.body.purpose;
    const otp = String(req.body.otp || "").trim();
    if (!["register", "reset", "login", "change_email"].includes(purpose))
      return res.status(400).json({ message: "Invalid request." });

    const key = `${purpose}:${email}`;
    const rec = otps.get(key);
    if (!rec) return res.status(400).json({ message: "Code expired or not requested. Request a new one." });
    if (Date.now() > rec.expiresAt) {
      otps.delete(key);
      return res.status(400).json({ message: "Code expired. Request a new one." });
    }
    if (rec.attempts >= OTP_MAX_ATTEMPTS) {
      otps.delete(key);
      return res.status(429).json({ message: "Too many wrong attempts. Request a new code." });
    }
    if (!/^\d{6}$/.test(otp) || !bcrypt.compareSync(otp, rec.hash)) {
      rec.attempts += 1;
      return res.status(400).json({ message: "Incorrect code. Please try again." });
    }
    otps.delete(key);
    const verificationToken = jwt.sign(
      { email, purpose, type: "otp-verified", jti: crypto.randomUUID() },
      JWT_SECRET,
      { expiresIn: "15m" }
    );
    res.json({ verificationToken });
  })
);

function readVerification(token, purpose) {
  try {
    const p = jwt.verify(token, JWT_SECRET);
    if (p.type !== "otp-verified" || p.purpose !== purpose || usedTokens.has(p.jti)) return null;
    return p;
  } catch {
    return null;
  }
}

app.post(
  "/api/auth/login-otp",
  wrap(async (req, res) => {
    const { verificationToken } = req.body;
    const v = readVerification(verificationToken, "login");
    if (!v) return res.status(401).json({ message: "OTP verification expired. Please request a new code." });

    const user = findUser(v.email);
    if (!user) return res.status(404).json({ message: "Account not found. Please sign up." });

    usedTokens.add(v.jti);
    loginFails.delete(v.email);
    res.json({ token: signSession(user), user: publicUser(user) });
  })
);

app.post(
  "/api/auth/register",
  wrap(async (req, res) => {
    const { verificationToken, name, phone, password, confirmPassword } = req.body;
    const v = readVerification(verificationToken, "register");
    if (!v) return res.status(401).json({ message: "Email verification expired. Please verify again." });
    if (!name || !String(name).trim()) return res.status(400).json({ message: "Name is required." });
    if (!/^\+?\d{10,15}$/.test(String(phone || "").replace(/[\s-]/g, "")))
      return res.status(400).json({ message: "Enter a valid phone number (10–15 digits)." });
    const pwErr = validatePassword(password, confirmPassword);
    if (pwErr) return res.status(400).json({ message: pwErr });
    if (findUser(v.email)) return res.status(409).json({ message: "Account already exists." });

    let role = "buyer";
    let staffRole = null;
    const invite = db.staffInvites.find((i) => i.email === v.email);
    if (v.email === SUPER_ADMIN_EMAIL) role = "super_admin";
    else if (invite) {
      role = ROLES.includes(invite.role) ? invite.role : "staff";
      staffRole = role === "staff" ? invite.staffRole || "support" : null;
    }

    const user = {
      id: crypto.randomUUID(),
      name: String(name).trim(),
      email: v.email,
      phone: String(phone).replace(/[\s-]/g, ""),
      passwordHash: bcrypt.hashSync(password, 10),
      role,
      staffRole,
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    db.staffInvites = db.staffInvites.filter((i) => i.email !== v.email);
    persist();
    usedTokens.add(v.jti);
    res.status(201).json({ token: signSession(user), user: publicUser(user) });
  })
);

app.post(
  "/api/auth/login",
  wrap(async (req, res) => {
    const email = normEmail(req.body.email);
    const { password } = req.body;
    const fail = loginFails.get(email);
    if (fail && fail.lockedUntil > Date.now())
      return res.status(429).json({ message: "Too many failed attempts. Try again in a few minutes." });

    const user = findUser(email);
    if (!user || !user.passwordHash || !bcrypt.compareSync(String(password || ""), user.passwordHash)) {
      const f = fail || { count: 0, lockedUntil: 0 };
      f.count += 1;
      if (f.count >= 5) {
        f.lockedUntil = Date.now() + 15 * 60 * 1000;
        f.count = 0;
      }
      loginFails.set(email, f);
      return res.status(401).json({ message: "Invalid email or password." });
    }
    loginFails.delete(email);
    res.json({ token: signSession(user), user: publicUser(user) });
  })
);

app.post(
  "/api/auth/reset-password",
  wrap(async (req, res) => {
    const { verificationToken, password, confirmPassword } = req.body;
    const v = readVerification(verificationToken, "reset");
    if (!v) return res.status(401).json({ message: "Verification expired. Please start again." });
    const pwErr = validatePassword(password, confirmPassword);
    if (pwErr) return res.status(400).json({ message: pwErr });
    const user = findUser(v.email);
    if (!user) return res.status(404).json({ message: "Account not found." });
    user.passwordHash = bcrypt.hashSync(password, 10);
    persist();
    usedTokens.add(v.jti);
    loginFails.delete(v.email);
    res.json({ message: "Password updated. You can now sign in." });
  })
);

/* ---------- auth & RBAC middleware ---------- */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.users.find((u) => u.id === payload.sub);
    if (!user) throw new Error("no user");
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: "Please sign in again." });
  }
}

function requirePermission(...allowed) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: "Please sign in again." });
    const ok = allowed.some((p) => hasPermission(req.user, p));
    if (!ok) {
      return res.status(403).json({
        message: `Access denied for role ${ROLE_LABELS[req.user.role] || req.user.role}.`,
      });
    }
    next();
  };
}

app.get("/api/auth/me", requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

/* ---------- account: profile, email & password management ---------- */
app.patch("/api/account/profile", requireAuth, (req, res) => {
  const name = String(req.body.name || "").trim();
  const phone = String(req.body.phone || "").replace(/[\s-]/g, "");
  if (name.length < 2) return res.status(400).json({ message: "Enter a valid full name." });
  if (!/^\+?\d{10,15}$/.test(phone)) {
    return res.status(400).json({ message: "Enter a valid phone number (10–15 digits)." });
  }
  req.user.name = name;
  req.user.phone = phone;
  req.user.updatedAt = new Date().toISOString();
  persist();
  res.json({ user: publicUser(req.user), message: "Profile updated." });
});

app.patch("/api/account/email", requireAuth, (req, res) => {
  const { verificationToken } = req.body;
  const v = readVerification(verificationToken, "change_email");
  if (!v) return res.status(401).json({ message: "Email verification expired. Please request a new OTP." });
  const conflict = findUser(v.email);
  if (conflict && conflict.id !== req.user.id) {
    return res.status(409).json({ message: "This email is already used by another account." });
  }
  req.user.email = v.email;
  req.user.updatedAt = new Date().toISOString();
  db.orders.forEach((o) => {
    if (o.userId === req.user.id) o.userEmail = v.email;
  });
  usedTokens.add(v.jti);
  persist();
  res.json({ token: signSession(req.user), user: publicUser(req.user), message: "Email address updated." });
});

app.patch("/api/account/password", requireAuth, (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body;
  if (!req.user.passwordHash || !bcrypt.compareSync(String(currentPassword || ""), req.user.passwordHash)) {
    return res.status(400).json({ message: "Current password is incorrect." });
  }
  const pwErr = validatePassword(newPassword, confirmPassword);
  if (pwErr) return res.status(400).json({ message: pwErr });
  req.user.passwordHash = bcrypt.hashSync(newPassword, 10);
  req.user.updatedAt = new Date().toISOString();
  persist();
  res.json({ message: "Password updated successfully." });
});

app.delete("/api/account/profile", requireAuth, (req, res) => {
  if (req.user.role === "super_admin") {
    const otherSuperAdmins = db.users.filter((u) => u.role === "super_admin" && u.id !== req.user.id);
    if (otherSuperAdmins.length === 0) {
      return res.status(400).json({
        message: "You are the only Super Admin. Assign another Super Admin before deleting your account.",
      });
    }
  }
  db.users = db.users.filter((u) => u.id !== req.user.id);
  db.addresses = db.addresses.filter((a) => a.userId !== req.user.id);
  persist();
  res.json({ ok: true, message: "Your account has been permanently deleted." });
});

/* ---------- super admin: SMTP configuration & test email ---------- */
app.get("/api/admin/smtp", requireAuth, requirePermission("roles:assign_admin"), (req, res) => {
  res.json({
    host: smtpConfig.host,
    port: smtpConfig.port || 465,
    user: smtpConfig.user,
    passConfigured: Boolean(smtpConfig.pass),
    mailFrom: smtpConfig.mailFrom,
    configured: smtpStatus.configured,
    verified: smtpStatus.verified,
    error: smtpStatus.error,
  });
});

app.put(
  "/api/admin/smtp",
  requireAuth,
  requirePermission("roles:assign_admin"),
  wrap(async (req, res) => {
    const host = String(req.body.host || "").trim();
    const port = Number(req.body.port || 465);
    const user = String(req.body.user || "").trim();
    const pass = req.body.pass ? String(req.body.pass).trim() : smtpConfig.pass;
    const mailFrom = String(req.body.mailFrom || (user ? `Vidhyum <${user}>` : "")).trim();

    if (host && (!user || !pass)) {
      return res.status(400).json({ message: "SMTP Username and App Password are required." });
    }
    const status = await applySmtpConfig({ host, port, user, pass, mailFrom }, { persistEnv: true });
    if (host && !status.verified) {
      return res.status(400).json({ message: `SMTP connection failed: ${status.error}`, ...status });
    }
    res.json({ message: host ? "SMTP verified and saved." : "SMTP cleared (dev mode).", ...status });
  })
);

app.post(
  "/api/admin/smtp/test",
  requireAuth,
  requirePermission("roles:assign_admin"),
  wrap(async (req, res) => {
    if (!transporter) {
      return res.status(400).json({ message: "Configure and save SMTP credentials first." });
    }
    const to = normEmail(req.body.to || req.user.email);
    if (!isEmail(to)) return res.status(400).json({ message: "Enter a valid recipient email." });
    await sendMail({
      to,
      subject: "Vidhyum SMTP Test Email",
      text: `Success! Your Vidhyum SMTP configuration is working properly (${new Date().toISOString()}).`,
      html: `<p><b>Success!</b> Your Vidhyum SMTP configuration is working properly.</p>`,
    });
    res.json({ message: `Test email sent to ${to}.` });
  })
);

/* ---------- super admin: payment gateway (Razorpay & Merchant UPI) ---------- */
app.get("/api/admin/payment-gateway", requireAuth, requirePermission("roles:assign_admin"), (req, res) => {
  res.json({
    razorpayKeyId: gatewayConfig.razorpayKeyId,
    razorpaySecretConfigured: Boolean(gatewayConfig.razorpayKeySecret),
    razorpayConfigured: isRazorpayConfigured(),
    razorpayMode: razorpayMode(),
    merchantUpiId: gatewayConfig.merchantUpiId,
    merchantName: gatewayConfig.merchantName,
  });
});

app.put(
  "/api/admin/payment-gateway",
  requireAuth,
  requirePermission("roles:assign_admin"),
  wrap(async (req, res) => {
    const keyId = String(req.body.razorpayKeyId || "").trim();
    const keySecret = req.body.razorpayKeySecret
      ? String(req.body.razorpayKeySecret).trim()
      : gatewayConfig.razorpayKeySecret;
    const merchantUpiId = String(req.body.merchantUpiId || "").trim().toLowerCase();
    const merchantName = String(req.body.merchantName || "Vidhyum Industrial Electricals").trim();

    if (keyId && !keySecret) {
      return res.status(400).json({ message: "Razorpay Key Secret is required when Key ID is set." });
    }
    if (keyId) {
      await verifyRazorpayCredentials(keyId, keySecret);
    }
    if (merchantUpiId && !/^[a-z0-9._-]{2,}@[a-z]{2,}$/i.test(merchantUpiId)) {
      return res.status(400).json({ message: "Enter a valid Merchant UPI ID (e.g., vidhyum@okicici)." });
    }

    gatewayConfig = {
      razorpayKeyId: keyId,
      razorpayKeySecret: keyId ? keySecret : "",
      merchantUpiId,
      merchantName,
    };
    updateEnvFile({
      RAZORPAY_KEY_ID: gatewayConfig.razorpayKeyId,
      RAZORPAY_KEY_SECRET: gatewayConfig.razorpayKeySecret,
      MERCHANT_UPI_ID: gatewayConfig.merchantUpiId,
      MERCHANT_NAME: `"${gatewayConfig.merchantName.replace(/"/g, "")}"`,
    });

    res.json({
      message: isRazorpayConfigured()
        ? `Razorpay (${razorpayMode()} mode) verified and saved.`
        : "Payment gateway settings saved.",
      razorpayConfigured: isRazorpayConfigured(),
      razorpayMode: razorpayMode(),
      merchantUpiId: gatewayConfig.merchantUpiId,
    });
  })
);

app.get("/api/rbac/roles", (req, res) => {
  res.json({
    roles: ROLES.map((r) => ({
      id: r,
      label: ROLE_LABELS[r],
      permissions: ROLE_PERMISSIONS[r],
    })),
  });
});

/* ---------- products & SKU Manager endpoints ---------- */
app.get("/api/products", (req, res) => {
  res.json({ products: productsList });
});

app.post(
  "/api/products",
  requireAuth,
  requirePermission("products:write"),
  (req, res) => {
    const { name, brand, category, price, originalPrice, stockQuantity, sku, description, image, specs, applications } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ message: "Product name is required." });
    if (!brand || !String(brand).trim()) return res.status(400).json({ message: "Brand is required." });
    if (!category || !String(category).trim()) return res.status(400).json({ message: "Category is required." });
    const numPrice = Number(price);
    if (!Number.isFinite(numPrice) || numPrice <= 0) return res.status(400).json({ message: "Enter a valid price." });
    const numStock = Math.max(0, Math.floor(Number(stockQuantity ?? 0)));
    const cleanSku = String(sku || `VDH-${category.slice(0, 3).toUpperCase()}-${crypto.randomInt(1000, 9999)}`).trim().toUpperCase();

    if (productsList.some((p) => p.sku.toUpperCase() === cleanSku)) {
      return res.status(409).json({ message: `SKU ${cleanSku} already exists.` });
    }

    const img = String(image || "/products/relay-module.svg").trim();
    const newProd = {
      id: `prod-${Date.now().toString(36)}`,
      name: String(name).trim(),
      brand: String(brand).trim(),
      category: String(category).trim(),
      price: numPrice,
      ...(originalPrice && Number(originalPrice) > numPrice ? { originalPrice: Number(originalPrice) } : {}),
      image: img,
      images: [img],
      specs: specs && typeof specs === "object" ? specs : {},
      description: String(description || `${name} by ${brand}.`).trim(),
      applications: Array.isArray(applications) ? applications : ["Industrial Automation"],
      inStock: numStock > 0,
      stockQuantity: numStock,
      rating: 4.5,
      reviewCount: 1,
      sku: cleanSku,
      datasheetUrl: "#",
      isPopular: false,
    };

    saveProducts([newProd, ...productsList]);
    res.status(201).json({ product: newProd });
  }
);

app.put(
  "/api/products/:id",
  requireAuth,
  requirePermission("products:write", "inventory:write"),
  (req, res) => {
    const idx = productsList.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ message: "Product not found." });

    const existing = productsList[idx];
    const next = { ...existing };

    if (req.body.name !== undefined) {
      if (!String(req.body.name).trim()) return res.status(400).json({ message: "Name cannot be empty." });
      next.name = String(req.body.name).trim();
    }
    if (req.body.brand !== undefined) next.brand = String(req.body.brand).trim();
    if (req.body.category !== undefined) next.category = String(req.body.category).trim();
    if (req.body.description !== undefined) next.description = String(req.body.description).trim();
    if (req.body.sku !== undefined) next.sku = String(req.body.sku).trim().toUpperCase();
    if (req.body.price !== undefined) {
      const p = Number(req.body.price);
      if (!Number.isFinite(p) || p <= 0) return res.status(400).json({ message: "Invalid price." });
      next.price = p;
    }
    if (req.body.originalPrice !== undefined) {
      const op = Number(req.body.originalPrice);
      if (Number.isFinite(op) && op > next.price) next.originalPrice = op;
      else delete next.originalPrice;
    }
    if (req.body.stockQuantity !== undefined) {
      const sq = Math.max(0, Math.floor(Number(req.body.stockQuantity)));
      next.stockQuantity = sq;
      next.inStock = req.body.inStock !== undefined ? Boolean(req.body.inStock) && sq > 0 : sq > 0;
    } else if (req.body.inStock !== undefined) {
      next.inStock = Boolean(req.body.inStock);
    }

    const updated = [...productsList];
    updated[idx] = next;
    saveProducts(updated);
    res.json({ product: next });
  }
);

app.delete(
  "/api/products/:id",
  requireAuth,
  requirePermission("products:write"),
  (req, res) => {
    const idx = productsList.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ message: "Product not found." });
    const updated = productsList.filter((p) => p.id !== req.params.id);
    saveProducts(updated);
    res.json({ ok: true });
  }
);

/* ---------- account: saved addresses ---------- */
app.get("/api/account/addresses", requireAuth, (req, res) => {
  const addresses = db.addresses.filter((a) => a.userId === req.user.id);
  res.json({ addresses });
});

app.post("/api/account/addresses", requireAuth, (req, res) => {
  const parsed = validateAddressPayload(req.body);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  const label = String(req.body.label || "Default Shipping").trim();
  const userAddresses = db.addresses.filter((a) => a.userId === req.user.id);
  const isDefault = Boolean(req.body.isDefault) || userAddresses.length === 0;
  if (isDefault) {
    db.addresses.forEach((a) => {
      if (a.userId === req.user.id) a.isDefault = false;
    });
  }
  const address = {
    id: crypto.randomUUID(),
    userId: req.user.id,
    label,
    ...parsed.value,
    isDefault,
    createdAt: new Date().toISOString(),
  };
  db.addresses.push(address);
  persist();
  res.status(201).json({ address });
});

app.put("/api/account/addresses/:id", requireAuth, (req, res) => {
  const existing = db.addresses.find((a) => a.id === req.params.id && a.userId === req.user.id);
  if (!existing) return res.status(404).json({ message: "Address not found." });
  const parsed = validateAddressPayload(req.body);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  const isDefault = Boolean(req.body.isDefault) || existing.isDefault;
  if (isDefault) {
    db.addresses.forEach((a) => {
      if (a.userId === req.user.id) a.isDefault = false;
    });
  }
  Object.assign(existing, parsed.value, {
    label: String(req.body.label || existing.label || "Shipping").trim(),
    isDefault,
    updatedAt: new Date().toISOString(),
  });
  persist();
  res.json({ address: existing });
});

app.delete("/api/account/addresses/:id", requireAuth, (req, res) => {
  const idx = db.addresses.findIndex((a) => a.id === req.params.id && a.userId === req.user.id);
  if (idx === -1) return res.status(404).json({ message: "Address not found." });
  const [removed] = db.addresses.splice(idx, 1);
  if (removed.isDefault) {
    const next = db.addresses.find((a) => a.userId === req.user.id);
    if (next) next.isDefault = true;
  }
  persist();
  res.json({ ok: true });
});

/* ---------- checkout & payment configuration ---------- */
app.get("/api/payments/config", (req, res) => {
  res.json({
    razorpayConfigured: isRazorpayConfigured(),
    razorpayMode: razorpayMode(),
    merchantUpiId: gatewayConfig.merchantUpiId,
    merchantName: gatewayConfig.merchantName,
    codMaxAmount: COD_MAX_AMOUNT,
    methods: PAYMENT_METHODS,
    bankDetails: BANK_TRANSFER_DETAILS,
  });
});

/* ---------- orders & payment lifecycle ---------- */
app.post(
  "/api/orders",
  requireAuth,
  wrap(async (req, res) => {
    const { items, shipping, billing, paymentMethod, paymentDetails, saveAddress } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Your cart is empty." });
    }
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ message: "Choose a valid payment method." });
    }

    if (paymentMethod === "razorpay" && !isRazorpayConfigured()) {
      return res.status(400).json({
        message: "Razorpay gateway is not configured yet. Please select UPI Transfer, Bank Transfer, Purchase Order, or Cash on Delivery.",
      });
    }
    if (paymentMethod === "upi" && !gatewayConfig.merchantUpiId) {
      return res.status(400).json({
        message: "Direct Merchant UPI ID is not configured yet. Please choose another payment method.",
      });
    }

    const shipRes = validateAddressPayload(shipping);
    if (shipRes.error) return res.status(400).json({ message: shipRes.error });

    const sameAsShipping = billing?.sameAsShipping !== false;
    let billingAddr = shipRes.value;
    if (!sameAsShipping) {
      const billRes = validateAddressPayload(billing, "Billing");
      if (billRes.error) return res.status(400).json({ message: billRes.error });
      billingAddr = billRes.value;
    }

    const gstin = String(billing?.gstin || "").trim().toUpperCase();
    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
      return res.status(400).json({ message: "Enter a valid 15-character GSTIN." });
    }

    const orderItems = [];
    for (const entry of items) {
      const product = productsById.get(entry.productId);
      const qty = Number(entry.quantity);
      if (!product) {
        return res.status(400).json({ message: `Product ${entry.productId} is no longer available.` });
      }
      if (!Number.isInteger(qty) || qty < 1) {
        return res.status(400).json({ message: `Invalid quantity for ${product.name}.` });
      }
      if (!product.inStock || product.stockQuantity < qty) {
        return res.status(400).json({
          message: `Insufficient stock for ${product.name} (available: ${product.stockQuantity}).`,
        });
      }
      orderItems.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        brand: product.brand,
        image: product.image,
        unitPrice: product.price,
        quantity: qty,
        lineTotal: product.price * qty,
      });
    }

    const subtotal = orderItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const shippingFee = subtotal > 5000 ? 0 : 250;
    const total = subtotal + shippingFee;

    let status = "Pending Payment";
    let paymentStatus = "pending";
    let paymentSummary = "";
    let paymentMeta = {};

    if (paymentMethod === "upi") {
      const utr = String(paymentDetails?.utr || "").trim().toUpperCase();
      if (!/^[A-Z0-9]{10,24}$/.test(utr)) {
        return res.status(400).json({ message: "Enter the 12-digit UPI UTR / Transaction Reference ID from your UPI app." });
      }
      status = "Awaiting Payment Verification";
      paymentStatus = "pending_verification";
      paymentSummary = `UPI Transfer (${gatewayConfig.merchantUpiId}) · UTR ${utr}`;
      paymentMeta = { utr, merchantUpiId: gatewayConfig.merchantUpiId };
    } else if (paymentMethod === "bank-transfer") {
      const utr = String(paymentDetails?.utr || "").trim().toUpperCase();
      if (!/^[A-Z0-9]{10,24}$/.test(utr)) {
        return res.status(400).json({ message: "Enter a valid 10–24 character NEFT/RTGS/IMPS UTR reference number." });
      }
      const transferDate = String(paymentDetails?.transferDate || "").trim() || new Date().toISOString().slice(0, 10);
      status = "Awaiting Payment Verification";
      paymentStatus = "pending_verification";
      paymentSummary = `NEFT/RTGS · UTR ${utr}`;
      paymentMeta = { utr, transferDate, bankDetails: BANK_TRANSFER_DETAILS };
    } else if (paymentMethod === "purchase-order") {
      const poNumber = String(paymentDetails?.poNumber || "").trim();
      const companyName = String(paymentDetails?.companyName || shipRes.value.company || "").trim();
      const paymentTerms = String(paymentDetails?.paymentTerms || "Net 30").trim();
      if (poNumber.length < 3) {
        return res.status(400).json({ message: "Enter a valid Purchase Order (PO) number." });
      }
      if (companyName.length < 2) {
        return res.status(400).json({ message: "Company name is required for Purchase Order billing." });
      }
      if (!["Net 15", "Net 30", "Net 45"].includes(paymentTerms)) {
        return res.status(400).json({ message: "Choose valid PO payment terms." });
      }
      status = "Pending PO Approval";
      paymentStatus = "po_pending";
      paymentSummary = `Purchase Order #${poNumber} (${paymentTerms})`;
      paymentMeta = { poNumber, companyName, paymentTerms };
    } else if (paymentMethod === "cod") {
      if (total > COD_MAX_AMOUNT) {
        return res.status(400).json({
          message: `Cash on Delivery is available up to ₹${COD_MAX_AMOUNT.toLocaleString("en-IN")}. Please choose Razorpay, UPI, Bank Transfer, or Purchase Order.`,
        });
      }
      status = "Confirmed";
      paymentStatus = "cod_pending";
      paymentSummary = "Cash on Delivery (Pay on Delivery)";
    }

    const orderId = `VDH-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const order = {
      id: orderId,
      userId: req.user.id,
      userEmail: req.user.email,
      userName: req.user.name,
      items: orderItems,
      subtotal,
      shippingFee,
      total,
      shipping: shipRes.value,
      billing: { ...billingAddr, sameAsShipping, gstin },
      paymentMethod,
      paymentStatus,
      paymentSummary,
      paymentMeta,
      status,
      stockDeducted: false,
      estimatedDelivery: "3-5 Business Days",
      createdAt: new Date().toISOString(),
    };

    if (saveAddress) {
      const userAddresses = db.addresses.filter((a) => a.userId === req.user.id);
      const duplicate = userAddresses.find(
        (a) => a.address === shipRes.value.address && a.pinCode === shipRes.value.pinCode
      );
      if (!duplicate) {
        db.addresses.push({
          id: crypto.randomUUID(),
          userId: req.user.id,
          label: shipRes.value.company || "Shipping Address",
          ...shipRes.value,
          isDefault: userAddresses.length === 0,
          createdAt: new Date().toISOString(),
        });
      }
    }

    let paymentSession = null;
    if (paymentMethod === "razorpay") {
      paymentSession = await createRazorpayOrder(order);
      order.paymentMeta.razorpayOrderId = paymentSession.razorpayOrderId;
    } else {
      deductOrderStock(order);
    }

    db.orders.push(order);
    persist();

    if (paymentStatus !== "pending") {
      try {
        await sendMail({
          to: req.user.email,
          subject: `Vidhyum Order Received (${order.id})`,
          text: `Thank you for your order ${order.id} totalling ₹${order.total.toLocaleString("en-IN")}. Payment: ${order.paymentSummary}. Status: ${order.status}.`,
          html: `<p>Thank you for your order <b>${order.id}</b>.</p><p>Total: <b>₹${order.total.toLocaleString("en-IN")}</b></p><p>Payment: ${order.paymentSummary}</p><p>Status: ${order.status}</p>`,
        });
      } catch {
        // non-fatal if notification email fails
      }
    }

    res.status(201).json({ order, paymentSession });
  })
);

app.post(
  "/api/orders/:orderId/pay",
  requireAuth,
  wrap(async (req, res) => {
    const order = db.orders.find((o) => o.id === req.params.orderId && o.userId === req.user.id);
    if (!order) return res.status(404).json({ message: "Order not found." });
    if (order.paymentStatus === "paid") {
      return res.json({ order, message: "Payment already completed." });
    }
    if (order.paymentMethod !== "razorpay" || !isRazorpayConfigured()) {
      return res.status(400).json({ message: "Online payment verification requires Razorpay configuration." });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: "Missing Razorpay payment verification parameters." });
    }
    if (order.paymentMeta?.razorpayOrderId && order.paymentMeta.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ message: "Razorpay order ID mismatch." });
    }
    const expectedSig = crypto
      .createHmac("sha256", gatewayConfig.razorpayKeySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");
    const valid =
      expectedSig.length === String(razorpay_signature).length &&
      crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(String(razorpay_signature)));
    if (!valid) {
      return res.status(400).json({ message: "Razorpay payment signature verification failed." });
    }

    // Server-to-server verification with Razorpay Payments API
    const rzpPayment = await fetchAndCaptureRazorpayPayment(
      razorpay_payment_id,
      razorpay_order_id,
      Math.round(order.total * 100)
    );

    const methodDetail =
      rzpPayment.method === "card" && rzpPayment.card
        ? `Card •••• ${rzpPayment.card.last4} (${rzpPayment.card.network || ""})`
        : rzpPayment.method === "upi" && rzpPayment.vpa
        ? `UPI (${rzpPayment.vpa})`
        : rzpPayment.method === "netbanking" && rzpPayment.bank
        ? `Net Banking (${rzpPayment.bank})`
        : rzpPayment.method || "Razorpay";

    const paymentSummary = `Razorpay · ${methodDetail}`;
    const paymentMeta = {
      razorpay_order_id,
      razorpay_payment_id,
      razorpayMethod: rzpPayment.method,
      vpa: rzpPayment.vpa || null,
      bank: rzpPayment.bank || null,
      cardLast4: rzpPayment.card?.last4 || null,
    };

    const payment = {
      id: razorpay_payment_id,
      orderId: order.id,
      userId: req.user.id,
      method: "razorpay",
      amount: order.total,
      currency: "INR",
      status: "captured",
      summary: paymentSummary,
      meta: paymentMeta,
      createdAt: new Date().toISOString(),
    };
    db.payments.push(payment);

    deductOrderStock(order);
    order.paymentStatus = "paid";
    order.status = "Confirmed";
    order.paymentId = payment.id;
    order.paymentSummary = paymentSummary;
    order.paymentMeta = { ...order.paymentMeta, ...paymentMeta };
    order.paidAt = payment.createdAt;
    persist();

    try {
      await sendMail({
        to: req.user.email,
        subject: `Vidhyum Order Confirmed (${order.id})`,
        text: `Your payment of ₹${order.total.toLocaleString("en-IN")} (${paymentSummary}) was verified. Order ID: ${order.id}.`,
        html: `<p>Your payment of <b>₹${order.total.toLocaleString("en-IN")}</b> (${paymentSummary}) was verified.</p><p>Order ID: <b>${order.id}</b></p>`,
      });
    } catch {
      // non-fatal
    }

    res.json({ order, payment });
  })
);

app.get("/api/orders", requireAuth, (req, res) => {
  const orders = db.orders
    .filter((o) => o.userId === req.user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ orders });
});

app.get("/api/orders/:orderId", requireAuth, (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) return res.status(404).json({ message: "Order not found." });
  const canView = order.userId === req.user.id || hasPermission(req.user, "orders:read");
  if (!canView) return res.status(403).json({ message: "Access denied." });
  res.json({ order });
});

app.get("/api/orders/:orderId/invoice", requireAuth, (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) return res.status(404).json({ message: "Order not found." });
  const canView =
    order.userId === req.user.id ||
    hasPermission(req.user, "invoices:read") ||
    hasPermission(req.user, "orders:read");
  if (!canView) return res.status(403).json({ message: "Access denied." });

  res.json({
    invoice: {
      invoiceNumber: `INV-${order.id}`,
      issuedAt: order.createdAt,
      seller: {
        name: "Vidhyum Industrial Electricals Pvt. Ltd.",
        gstin: "27AABCV1234F1Z5",
        address: "Plot 42, MIDC Phase II, Pune, Maharashtra 411018, India",
        email: "billing@vidhyum.in",
      },
      order,
    },
  });
});

/* ---------- RBAC Workspace: Orders & Fulfillment (Staff, Admin, Super Admin, Accountant) ---------- */
app.get("/api/admin/orders", requireAuth, requirePermission("orders:read"), (req, res) => {
  const orders = [...db.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ orders, statuses: ORDER_STATUSES });
});

app.patch(
  "/api/admin/orders/:orderId/status",
  requireAuth,
  requirePermission("orders:fulfill"),
  (req, res) => {
    const order = db.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ message: "Order not found." });
    const { status } = req.body;
    if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ message: "Invalid order status." });
    order.status = status;
    if (status === "Cancelled" || status === "Payment Rejected") {
      restoreOrderStock(order);
    }
    order.updatedBy = req.user.email;
    order.updatedAt = new Date().toISOString();
    persist();
    res.json({ order });
  }
);

/* ---------- RBAC Workspace: Finance & Verification (Accountant, Admin, Super Admin) ---------- */
app.get("/api/admin/finance", requireAuth, requirePermission("finance:read"), (req, res) => {
  const orders = [...db.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const payments = [...db.payments].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const summary = {
    totalPaidRevenue: orders
      .filter((o) => o.paymentStatus === "paid")
      .reduce((sum, o) => sum + o.total, 0),
    pendingVerificationCount: orders.filter((o) => o.paymentStatus === "pending_verification").length,
    pendingPoCount: orders.filter((o) => o.paymentStatus === "po_pending").length,
    capturedCount: payments.filter((p) => p.status === "captured").length,
  };
  res.json({ orders, payments, summary });
});

app.patch(
  "/api/admin/orders/:orderId/payment",
  requireAuth,
  requirePermission("finance:verify"),
  (req, res) => {
    const order = db.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ message: "Order not found." });
    const { action } = req.body; // "approve" | "reject"
    if (!["approve", "reject"].includes(action)) {
      return res.status(400).json({ message: "Action must be 'approve' or 'reject'." });
    }

    if (action === "approve") {
      order.paymentStatus = "paid";
      order.status = "Confirmed";
      order.paidAt = new Date().toISOString();
      order.verifiedBy = req.user.email;
      if (!order.paymentId) {
        const txnId = `TXN-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
        order.paymentId = txnId;
        db.payments.push({
          id: txnId,
          orderId: order.id,
          userId: order.userId,
          method: order.paymentMethod,
          amount: order.total,
          currency: "INR",
          status: "captured",
          summary: `${order.paymentSummary || order.paymentMethod} (Verified by ${req.user.email})`,
          meta: order.paymentMeta || {},
          createdAt: order.paidAt,
        });
      }
    } else {
      order.paymentStatus = "rejected";
      order.status = "Payment Rejected";
      order.verifiedBy = req.user.email;
      restoreOrderStock(order);
    }
    order.updatedAt = new Date().toISOString();
    persist();
    res.json({ order });
  }
);

/* ---------- RBAC Workspace: User & Role Management (Super Admin & Admin) ---------- */
app.get("/api/admin/users", requireAuth, requirePermission("users:read"), (req, res) => {
  res.json({
    users: db.users.map(publicUser),
    invites: db.staffInvites,
    staffRoles: STAFF_ROLES,
    assignableRoles: hasPermission(req.user, "roles:assign_admin")
      ? ASSIGNABLE_ROLES
      : ASSIGNABLE_ROLES.filter((r) => r !== "admin"),
    roleLabels: ROLE_LABELS,
    rolePermissions: ROLE_PERMISSIONS,
  });
});

async function assignRoleHandler(req, res) {
  const email = normEmail(req.body.email);
  const requestedRole = req.body.role || "staff";
  const staffRole = req.body.staffRole || "support";

  if (!isEmail(email)) return res.status(400).json({ message: "Enter a valid email." });
  if (!ASSIGNABLE_ROLES.includes(requestedRole)) {
    return res.status(400).json({ message: "Choose a valid role." });
  }
  if (requestedRole === "admin" && !hasPermission(req.user, "roles:assign_admin")) {
    return res.status(403).json({ message: "Only Super Admin can assign the Admin role." });
  }
  if (requestedRole === "staff" && !STAFF_ROLES.includes(staffRole)) {
    return res.status(400).json({ message: "Choose a valid staff sub-role." });
  }

  const user = findUser(email);
  if (user) {
    if (user.role === "super_admin")
      return res.status(400).json({ message: "Cannot change the Super Admin's role." });
    if (user.role === "admin" && !hasPermission(req.user, "roles:assign_admin"))
      return res.status(403).json({ message: "Only Super Admin can modify an Admin's role." });
    user.role = requestedRole;
    user.staffRole = requestedRole === "staff" ? staffRole : null;
    persist();
    return res.json({
      message: `${email} is now ${ROLE_LABELS[requestedRole]}${requestedRole === "staff" ? ` (${staffRole})` : ""}.`,
      status: "promoted",
    });
  }

  db.staffInvites = db.staffInvites.filter((i) => i.email !== email);
  db.staffInvites.push({
    email,
    role: requestedRole,
    staffRole: requestedRole === "staff" ? staffRole : null,
    invitedAt: new Date().toISOString(),
  });
  persist();
  try {
    await sendMail({
      to: email,
      subject: `You've been invited as ${ROLE_LABELS[requestedRole]} at Vidhyum`,
      text: `You've been added as ${ROLE_LABELS[requestedRole]} at Vidhyum. Go to ${CLIENT_ORIGINS[0]}/signup, enter this email, confirm the OTP we send you, and set your password.`,
      html: `<p>You've been added as <b>${ROLE_LABELS[requestedRole]}</b> at Vidhyum.</p>
             <p><a href="${CLIENT_ORIGINS[0]}/signup">Open the sign-up page</a>, enter this email, confirm the OTP we send you, and set your password.</p>`,
    });
  } catch {
    // non-fatal in dev
  }
  res.status(201).json({ message: `Invitation saved for ${email} (${ROLE_LABELS[requestedRole]}).`, status: "invited" });
}

app.post("/api/admin/staff", requireAuth, requirePermission("users:manage"), wrap(assignRoleHandler));
app.post("/api/admin/users/role", requireAuth, requirePermission("users:manage"), wrap(assignRoleHandler));

app.patch("/api/admin/users/:id", requireAuth, requirePermission("users:manage"), (req, res) => {
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ message: "User not found." });
  if (user.role === "super_admin") return res.status(400).json({ message: "Cannot change the Super Admin." });
  if (user.role === "admin" && !hasPermission(req.user, "roles:assign_admin")) {
    return res.status(403).json({ message: "Only Super Admin can modify an Admin's role." });
  }
  const { role, staffRole } = req.body;
  if (!ASSIGNABLE_ROLES.includes(role)) return res.status(400).json({ message: "Invalid role." });
  if (role === "admin" && !hasPermission(req.user, "roles:assign_admin")) {
    return res.status(403).json({ message: "Only Super Admin can assign the Admin role." });
  }
  user.role = role;
  user.staffRole = role === "staff" ? (STAFF_ROLES.includes(staffRole) ? staffRole : "support") : null;
  persist();
  res.json({ user: publicUser(user) });
});

app.delete("/api/admin/invites/:email", requireAuth, requirePermission("users:manage"), (req, res) => {
  db.staffInvites = db.staffInvites.filter((i) => i.email !== normEmail(req.params.email));
  persist();
  res.json({ ok: true });
});

/* ---------- superadmin dashboard analytics overview ---------- */
app.get("/api/admin/overview", requireAuth, requirePermission("roles:assign_admin"), (req, res) => {
  const orders = [...db.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const now = new Date();
  const isRejectedOrCancelled = (o) => ["Payment Rejected", "Cancelled"].includes(o.status);
  const isPaidOrConfirmed = (o) =>
    ["Confirmed", "Processing", "Packed", "In Transit", "Delivered"].includes(o.status) || o.paymentStatus === "paid";

  const activeOrders = orders.filter((o) => !isRejectedOrCancelled(o));
  const totalRevenue = activeOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const confirmedOrders = activeOrders.filter(isPaidOrConfirmed);
  const confirmedRevenue = confirmedOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const pendingOrders = activeOrders.filter((o) => !isPaidOrConfirmed(o));
  const pendingRevenue = Math.max(0, totalRevenue - confirmedRevenue);
  const pendingVerifications = orders.filter((o) =>
    ["Awaiting Payment Verification", "Pending PO Approval"].includes(o.status)
  ).length;

  const currentMonthOrders = activeOrders.filter((o) => {
    const d = new Date(o.createdAt);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const monthlyEarnings = currentMonthOrders.reduce((s, o) => s + Number(o.total || 0), 0);

  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthOrders = activeOrders.filter((o) => {
    const d = new Date(o.createdAt);
    return d.getMonth() === prevMonthDate.getMonth() && d.getFullYear() === prevMonthDate.getFullYear();
  });
  const prevMonthEarnings = prevMonthOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const monthlyGrowthPct =
    prevMonthEarnings > 0 ? Math.round(((monthlyEarnings - prevMonthEarnings) / prevMonthEarnings) * 100) : monthlyEarnings > 0 ? 100 : 0;

  const dayKey = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  const last8Days = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const nextD = new Date(d);
    nextD.setDate(nextD.getDate() + 1);
    const dayOrders = activeOrders.filter((o) => {
      const t = new Date(o.createdAt);
      return t >= d && t < nextD;
    });
    const rev = dayOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    const conf = dayOrders.filter(isPaidOrConfirmed).reduce((s, o) => s + Number(o.total || 0), 0);
    last8Days.push({ label: dayKey(d), revenue: rev, confirmed: conf, count: dayOrders.length });
  }

  const last6Months = [];
  for (let i = 5; i >= 0; i--) {
    const mDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const nextM = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const mOrders = activeOrders.filter((o) => {
      const t = new Date(o.createdAt);
      return t >= mDate && t < nextM;
    });
    last6Months.push({
      label: mDate.toLocaleDateString("en-IN", { month: "short" }),
      revenue: mOrders.reduce((s, o) => s + Number(o.total || 0), 0),
      confirmed: mOrders.filter(isPaidOrConfirmed).reduce((s, o) => s + Number(o.total || 0), 0),
      count: mOrders.length,
    });
  }

  const paidSharePct = totalRevenue > 0 ? Math.round((confirmedRevenue / totalRevenue) * 100) : 0;

  const statusTone = (status) => {
    if (["Delivered", "Confirmed"].includes(status)) return "teal";
    if (["Processing", "Packed", "In Transit"].includes(status)) return "blue";
    if (["Awaiting Payment Verification", "Pending PO Approval"].includes(status)) return "amber";
    if (["Payment Rejected", "Cancelled"].includes(status)) return "coral";
    return "cyan";
  };

  const recentTransactions = orders.slice(0, 6).map((o) => ({
    id: o.id,
    time: new Date(o.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
    date: new Date(o.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
    tone: statusTone(o.status),
    title:
      o.status === "Awaiting Payment Verification"
        ? `UTR awaiting verification from ${o.userName}`
        : o.status === "Pending PO Approval"
        ? `Purchase order submitted by ${o.userName}`
        : `${o.status} · ${o.userName}`,
    ref: o.id,
    amount: o.total,
    status: o.status,
  }));

  const priorityFromOrder = (o) => {
    if (["Payment Rejected", "Cancelled"].includes(o.status)) return { label: "Critical", tone: "coral" };
    if (["Awaiting Payment Verification", "Pending PO Approval"].includes(o.status)) return { label: "Pending", tone: "amber" };
    if (["Confirmed", "Delivered"].includes(o.status)) return { label: "Verified", tone: "teal" };
    if (["Processing", "Packed", "In Transit"].includes(o.status)) return { label: "Fulfilling", tone: "cyan" };
    return { label: "New", tone: "blue" };
  };

  const productPerformance = orders.slice(0, 6).map((o, idx) => {
    const firstItem = o.items?.[0];
    const extraCount = (o.items?.length || 1) - 1;
    const itemLabel = firstItem
      ? `${firstItem.name}${extraCount > 0 ? ` +${extraCount} more` : ""}`
      : "Catalog Order";
    const prio = priorityFromOrder(o);
    return {
      idx: idx + 1,
      id: o.id,
      customerName: o.userName || "Buyer",
      customerEmail: o.userEmail,
      paymentMethod: o.paymentMethod,
      itemName: itemLabel,
      status: o.status,
      priority: prio.label,
      priorityTone: prio.tone,
      amount: Number(o.total || 0),
    };
  });

  const lowStockProducts = productsList.filter((p) => Number(p.stockQuantity || 0) <= 10);
  const topProducts = [...productsList]
    .sort((a, b) => (b.isPopular === a.isPopular ? (b.rating || 0) - (a.rating || 0) : b.isPopular ? 1 : -1))
    .slice(0, 4)
    .map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand,
      category: p.category,
      sku: p.sku,
      price: Number(p.price || 0),
      originalPrice: p.originalPrice ? Number(p.originalPrice) : null,
      image: p.image,
      rating: Number(p.rating || 4.5),
      stockQuantity: Number(p.stockQuantity || 0),
    }));

  res.json({
    summary: {
      totalRevenue,
      confirmedRevenue,
      pendingRevenue,
      totalOrders: orders.length,
      confirmedOrders: confirmedOrders.length,
      pendingOrders: pendingOrders.length,
      pendingVerifications,
      totalUsers: db.users.length,
      totalProducts: productsList.length,
      lowStockCount: lowStockProducts.length,
      monthlyEarnings,
      monthlyGrowthPct,
      paidSharePct,
      smtpConfigured: smtpStatus.configured,
      smtpVerified: smtpStatus.verified,
      razorpayConfigured: isRazorpayConfigured(),
    },
    salesOverview: {
      days: last8Days,
      months: last6Months,
    },
    recentTransactions,
    productPerformance,
    topProducts,
  });
});

app.listen(PORT, () => {
  console.log(`Auth & Commerce server running on http://localhost:${PORT}`);
  if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.pass) console.log("[info] SMTP not configured: OTPs will be printed here.");
  if (!SUPER_ADMIN_EMAIL) console.log("[info] SUPER_ADMIN_EMAIL not set: nobody can become Super Admin via signup.");
  if (!isRazorpayConfigured()) console.log("[info] Razorpay keys not set: Razorpay checkout disabled until configured in Super Admin → Payment Gateway.");
});
