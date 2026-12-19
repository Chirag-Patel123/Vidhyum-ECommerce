import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
export const SQLITE_FILE = path.join(DATA_DIR, "vidhyum.db");
const LEGACY_JSON_FILE = path.join(DATA_DIR, "db.json");
const SCHEMA_FILE = path.join(__dirname, "schema.sql");
export const PRODUCTS_FILE = path.resolve(__dirname, "..", "src", "data", "products.json");

fs.mkdirSync(DATA_DIR, { recursive: true });

export const sqlite = new DatabaseSync(SQLITE_FILE);
sqlite.exec("PRAGMA foreign_keys = ON;");
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec(fs.readFileSync(SCHEMA_FILE, "utf8"));

export function withTransaction(fn) {
  sqlite.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    sqlite.exec("COMMIT");
    return result;
  } catch (err) {
    sqlite.exec("ROLLBACK");
    throw err;
  }
}

const parseJson = (str, fallback) => {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
};

/* ---------- row mappers ---------- */
const mapUser = (r) =>
  r && {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    passwordHash: r.password_hash,
    role: r.role,
    staffRole: r.staff_role || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at || undefined,
  };

const mapInvite = (r) =>
  r && {
    email: r.email,
    role: r.role,
    staffRole: r.staff_role || null,
    invitedAt: r.invited_at,
  };

const mapAddress = (r) =>
  r && {
    id: r.id,
    userId: r.user_id,
    label: r.label,
    firstName: r.first_name,
    lastName: r.last_name,
    company: r.company,
    address: r.address,
    city: r.city,
    state: r.state,
    pinCode: r.pin_code,
    phone: r.phone,
    isDefault: Boolean(r.is_default),
    createdAt: r.created_at,
  };

const mapProduct = (r) => {
  if (!r) return null;
  const obj = {
    id: r.id,
    name: r.name,
    brand: r.brand,
    category: r.category,
    price: Number(r.price),
    image: r.image,
    images: parseJson(r.images_json, [r.image]),
    specs: parseJson(r.specs_json, {}),
    description: r.description,
    applications: parseJson(r.applications_json, []),
    inStock: Boolean(r.in_stock),
    stockQuantity: Number(r.stock_quantity),
    rating: Number(r.rating),
    reviewCount: Number(r.review_count),
    sku: r.sku,
    datasheetUrl: r.datasheet_url,
    isPopular: Boolean(r.is_popular),
  };
  if (r.original_price != null) obj.originalPrice = Number(r.original_price);
  return obj;
};

const mapOrderItem = (r) => ({
  productId: r.product_id,
  sku: r.sku,
  name: r.name,
  brand: r.brand,
  image: r.image,
  unitPrice: Number(r.price),
  price: Number(r.price),
  quantity: Number(r.quantity),
  lineTotal: Number(r.line_total),
});

function hydrateOrder(r) {
  if (!r) return null;
  const items = sqlite
    .prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC")
    .all(r.id)
    .map(mapOrderItem);
  return {
    id: r.id,
    userId: r.user_id,
    userEmail: r.user_email,
    userName: r.user_name,
    items,
    subtotal: Number(r.subtotal),
    shippingFee: Number(r.shipping_fee),
    total: Number(r.total),
    shipping: parseJson(r.shipping_json, {}),
    billing: parseJson(r.billing_json, {}),
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    paymentSummary: r.payment_summary,
    paymentMeta: parseJson(r.payment_meta_json, {}),
    status: r.status,
    stockDeducted: Boolean(r.stock_deducted),
    estimatedDelivery: r.estimated_delivery,
    createdAt: r.created_at,
    updatedAt: r.updated_at || undefined,
  };
}

const mapPayment = (r) =>
  r && {
    id: r.id,
    orderId: r.order_id,
    userId: r.user_id,
    method: r.method,
    amount: Number(r.amount),
    currency: r.currency,
    status: r.status,
    gatewayOrderId: r.gateway_order_id || undefined,
    gatewayPaymentId: r.gateway_payment_id || undefined,
    utr: r.utr || undefined,
    meta: parseJson(r.meta_json, {}),
    createdAt: r.created_at,
    verifiedAt: r.verified_at || undefined,
  };

/* ---------- one-time automatic migration from JSON files ---------- */
function insertProductRow(p, sortOrder = 0) {
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO products (
        id, sku, name, brand, category, price, original_price, image, images_json,
        specs_json, description, applications_json, in_stock, stock_quantity,
        rating, review_count, datasheet_url, is_popular, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      p.id,
      String(p.sku || p.id).toUpperCase(),
      p.name,
      p.brand,
      p.category,
      Number(p.price),
      p.originalPrice != null ? Number(p.originalPrice) : null,
      p.image || "/products/prod-11.jpg",
      JSON.stringify(Array.isArray(p.images) ? p.images : [p.image || "/products/prod-11.jpg"]),
      JSON.stringify(p.specs && typeof p.specs === "object" ? p.specs : {}),
      String(p.description || ""),
      JSON.stringify(Array.isArray(p.applications) ? p.applications : []),
      p.inStock === false || Number(p.stockQuantity || 0) <= 0 ? 0 : 1,
      Math.max(0, Math.floor(Number(p.stockQuantity ?? 0))),
      Number(p.rating ?? 4.5),
      Math.floor(Number(p.reviewCount ?? 1)),
      String(p.datasheetUrl || "#"),
      p.isPopular ? 1 : 0,
      sortOrder,
      now
    );
}

function runInitialMigrations() {
  const prodCount = sqlite.prepare("SELECT COUNT(*) AS c FROM products").get().c;
  if (prodCount === 0 && fs.existsSync(PRODUCTS_FILE)) {
    const raw = parseJson(fs.readFileSync(PRODUCTS_FILE, "utf8"), []);
    if (Array.isArray(raw) && raw.length > 0) {
      withTransaction(() => {
        raw.forEach((p, idx) => insertProductRow(p, idx + 1));
      });
      console.log(`[sql] Seeded ${raw.length} products into SQLite (${SQLITE_FILE}).`);
    }
  }

  const userCount = sqlite.prepare("SELECT COUNT(*) AS c FROM users").get().c;
  if (userCount === 0 && fs.existsSync(LEGACY_JSON_FILE)) {
    const legacy = parseJson(fs.readFileSync(LEGACY_JSON_FILE, "utf8"), {});
    const users = Array.isArray(legacy.users) ? legacy.users : [];
    const invites = Array.isArray(legacy.staffInvites) ? legacy.staffInvites : [];
    const addresses = Array.isArray(legacy.addresses) ? legacy.addresses : [];
    const orders = Array.isArray(legacy.orders) ? legacy.orders : [];
    const payments = Array.isArray(legacy.payments) ? legacy.payments : [];

    if (users.length || invites.length || addresses.length || orders.length || payments.length) {
      withTransaction(() => {
        const insUser = sqlite.prepare(
          `INSERT OR IGNORE INTO users (id, name, email, phone, password_hash, role, staff_role, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const u of users) {
          insUser.run(
            u.id,
            u.name,
            u.email,
            u.phone || "",
            u.passwordHash,
            u.role || "buyer",
            u.staffRole || null,
            u.createdAt || new Date().toISOString(),
            u.updatedAt || null
          );
        }

        const insInv = sqlite.prepare(
          `INSERT OR IGNORE INTO staff_invites (email, role, staff_role, invited_at) VALUES (?, ?, ?, ?)`
        );
        for (const inv of invites) {
          insInv.run(inv.email, inv.role, inv.staffRole || null, inv.invitedAt || new Date().toISOString());
        }

        const insAddr = sqlite.prepare(
          `INSERT OR IGNORE INTO addresses (
            id, user_id, label, first_name, last_name, company, address, city, state, pin_code, phone, is_default, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const a of addresses) {
          insAddr.run(
            a.id,
            a.userId,
            a.label || "Default Shipping",
            a.firstName,
            a.lastName,
            a.company || "",
            a.address,
            a.city,
            a.state,
            a.pinCode,
            a.phone,
            a.isDefault ? 1 : 0,
            a.createdAt || new Date().toISOString()
          );
        }

        const insOrd = sqlite.prepare(
          `INSERT OR IGNORE INTO orders (
            id, user_id, user_email, user_name, subtotal, shipping_fee, total,
            shipping_json, billing_json, payment_method, payment_status, payment_summary,
            payment_meta_json, status, stock_deducted, estimated_delivery, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        const insItem = sqlite.prepare(
          `INSERT INTO order_items (order_id, product_id, sku, name, brand, image, price, quantity, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const o of orders) {
          insOrd.run(
            o.id,
            o.userId || null,
            o.userEmail,
            o.userName,
            Number(o.subtotal || 0),
            Number(o.shippingFee || 0),
            Number(o.total || 0),
            JSON.stringify(o.shipping || {}),
            JSON.stringify(o.billing || {}),
            o.paymentMethod,
            o.paymentStatus,
            o.paymentSummary || "",
            JSON.stringify(o.paymentMeta || {}),
            o.status,
            o.stockDeducted ? 1 : 0,
            o.estimatedDelivery || "3-5 Business Days",
            o.createdAt || new Date().toISOString(),
            o.updatedAt || null
          );
          for (const it of o.items || []) {
            insItem.run(
              o.id,
              it.productId,
              it.sku || "",
              it.name,
              it.brand || "",
              it.image || "",
              Number(it.price || 0),
              Number(it.quantity || 1),
              Number(it.lineTotal || 0)
            );
          }
        }

        const insPay = sqlite.prepare(
          `INSERT OR IGNORE INTO payments (
            id, order_id, user_id, method, amount, currency, status, gateway_order_id, gateway_payment_id, utr, meta_json, created_at, verified_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const p of payments) {
          insPay.run(
            p.id,
            p.orderId,
            p.userId || null,
            p.method,
            Number(p.amount || 0),
            p.currency || "INR",
            p.status,
            p.gatewayOrderId || null,
            p.gatewayPaymentId || null,
            p.utr || null,
            JSON.stringify(p.meta || {}),
            p.createdAt || new Date().toISOString(),
            p.verifiedAt || null
          );
        }
      });
      console.log(`[sql] Migrated legacy db.json (${users.length} users, ${orders.length} orders) into SQLite.`);
    }
  }
}

runInitialMigrations();

// Ensure legacy unpaid COD orders are not falsely marked as Confirmed
sqlite
  .prepare("UPDATE orders SET status = 'Pending COD Verification' WHERE payment_status = 'cod_pending' AND status = 'Confirmed'")
  .run();

/* ---------- Users & Invites ---------- */
export const findUserByEmail = (email) =>
  mapUser(sqlite.prepare("SELECT * FROM users WHERE email = ?").get(email));

export const findUserById = (id) =>
  mapUser(sqlite.prepare("SELECT * FROM users WHERE id = ?").get(id));

export const listUsers = () =>
  sqlite.prepare("SELECT * FROM users ORDER BY created_at DESC").all().map(mapUser);

export const countUsers = () =>
  sqlite.prepare("SELECT COUNT(*) AS c FROM users").get().c;

export const countOtherSuperAdmins = (excludeId) =>
  sqlite.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'super_admin' AND id != ?").get(excludeId).c;

export function insertUser(u) {
  sqlite
    .prepare(
      `INSERT INTO users (id, name, email, phone, password_hash, role, staff_role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(u.id, u.name, u.email, u.phone || "", u.passwordHash, u.role, u.staffRole || null, u.createdAt);
  return findUserById(u.id);
}

export function updateUserProfile(id, name, phone) {
  const now = new Date().toISOString();
  sqlite.prepare("UPDATE users SET name = ?, phone = ?, updated_at = ? WHERE id = ?").run(name, phone, now, id);
  return findUserById(id);
}

export function updateUserEmail(id, nextEmail) {
  const now = new Date().toISOString();
  return withTransaction(() => {
    sqlite.prepare("UPDATE users SET email = ?, updated_at = ? WHERE id = ?").run(nextEmail, now, id);
    sqlite.prepare("UPDATE orders SET user_email = ? WHERE user_id = ?").run(nextEmail, id);
    return findUserById(id);
  });
}

export function updateUserPasswordById(id, passwordHash) {
  const now = new Date().toISOString();
  sqlite.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(passwordHash, now, id);
}

export function updateUserRoleById(id, role, staffRole) {
  const now = new Date().toISOString();
  sqlite
    .prepare("UPDATE users SET role = ?, staff_role = ?, updated_at = ? WHERE id = ?")
    .run(role, staffRole || null, now, id);
  return findUserById(id);
}

export function deleteUserAndAddresses(id) {
  sqlite.prepare("DELETE FROM users WHERE id = ?").run(id);
}

export const findInviteByEmail = (email) =>
  mapInvite(sqlite.prepare("SELECT * FROM staff_invites WHERE email = ?").get(email));

export const listInvites = () =>
  sqlite.prepare("SELECT * FROM staff_invites ORDER BY invited_at DESC").all().map(mapInvite);

export function upsertInvite(inv) {
  sqlite
    .prepare(
      `INSERT INTO staff_invites (email, role, staff_role, invited_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET role = excluded.role, staff_role = excluded.staff_role, invited_at = excluded.invited_at`
    )
    .run(inv.email, inv.role, inv.staffRole || null, inv.invitedAt);
}

export function deleteInviteByEmail(email) {
  sqlite.prepare("DELETE FROM staff_invites WHERE email = ?").run(email);
}

/* ---------- Products & Stock ---------- */
export const listProducts = () =>
  sqlite.prepare("SELECT * FROM products ORDER BY sort_order ASC, created_at DESC").all().map(mapProduct);

export const getProductById = (id) =>
  mapProduct(sqlite.prepare("SELECT * FROM products WHERE id = ?").get(id));

export const getProductBySku = (sku) =>
  mapProduct(sqlite.prepare("SELECT * FROM products WHERE UPPER(sku) = UPPER(?)").get(sku));

export function syncProductsJson() {
  fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(listProducts(), null, 2));
}

export function insertProduct(p) {
  const minSort = sqlite.prepare("SELECT COALESCE(MIN(sort_order), 1) AS m FROM products").get().m;
  insertProductRow(p, minSort - 1);
  syncProductsJson();
  return getProductById(p.id);
}

export function updateProductById(id, fields) {
  const existing = getProductById(id);
  if (!existing) return null;
  const next = { ...existing, ...fields };
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `UPDATE products SET
        name = ?, brand = ?, category = ?, sku = ?, price = ?, original_price = ?,
        stock_quantity = ?, in_stock = ?, image = ?, images_json = ?, description = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(
      next.name,
      next.brand,
      next.category,
      next.sku,
      Number(next.price),
      next.originalPrice != null ? Number(next.originalPrice) : null,
      Number(next.stockQuantity),
      next.stockQuantity > 0 ? 1 : 0,
      next.image,
      JSON.stringify(next.images || [next.image]),
      next.description,
      now,
      id
    );
  sqlite
    .prepare("UPDATE inventory SET qty_on_hand = ?, updated_at = ? WHERE sku_id = ? AND warehouse_id = 'wh-main'")
    .run(Math.max(0, Number(next.stockQuantity)), now, `sku-${id}`);
  sqlite
    .prepare("UPDATE prices SET amount = ?, compare_at = ? WHERE sku_id = ? AND price_list = 'retail' AND currency = 'INR'")
    .run(Number(next.price), next.originalPrice != null ? Number(next.originalPrice) : null, `sku-${id}`);
  syncProductsJson();
  return getProductById(id);
}

export function deleteProductById(id) {
  const info = sqlite.prepare("DELETE FROM products WHERE id = ?").run(id);
  if (info.changes > 0) syncProductsJson();
  return info.changes > 0;
}

export function deductOrderStock(order) {
  if (order.stockDeducted) return;
  const now = new Date().toISOString();
  const upd = sqlite.prepare(
    "UPDATE products SET stock_quantity = MAX(0, stock_quantity - ?), in_stock = CASE WHEN MAX(0, stock_quantity - ?) > 0 THEN 1 ELSE 0 END WHERE id = ?"
  );
  const updInv = sqlite.prepare(
    "UPDATE inventory SET qty_on_hand = MAX(0, qty_on_hand - ?), updated_at = ? WHERE sku_id = ? AND warehouse_id = 'wh-main'"
  );
  for (const line of order.items) {
    upd.run(line.quantity, line.quantity, line.productId);
    updInv.run(line.quantity, now, `sku-${line.productId}`);
  }
  sqlite.prepare("UPDATE orders SET stock_deducted = 1 WHERE id = ?").run(order.id);
  order.stockDeducted = true;
  syncProductsJson();
}

export function restoreOrderStock(order) {
  if (!order.stockDeducted) return;
  const now = new Date().toISOString();
  const upd = sqlite.prepare(
    "UPDATE products SET stock_quantity = stock_quantity + ?, in_stock = 1 WHERE id = ?"
  );
  const updInv = sqlite.prepare(
    "UPDATE inventory SET qty_on_hand = qty_on_hand + ?, updated_at = ? WHERE sku_id = ? AND warehouse_id = 'wh-main'"
  );
  for (const line of order.items) {
    upd.run(line.quantity, line.productId);
    updInv.run(line.quantity, now, `sku-${line.productId}`);
  }
  sqlite.prepare("UPDATE orders SET stock_deducted = 0 WHERE id = ?").run(order.id);
  order.stockDeducted = false;
  syncProductsJson();
}

/* ---------- Addresses ---------- */
export const listAddressesByUser = (userId) =>
  sqlite.prepare("SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC").all(userId).map(mapAddress);

export const findAddressByIdAndUser = (id, userId) =>
  mapAddress(sqlite.prepare("SELECT * FROM addresses WHERE id = ? AND user_id = ?").get(id, userId));

export function insertAddress(a) {
  return withTransaction(() => {
    const existingCount = sqlite.prepare("SELECT COUNT(*) AS c FROM addresses WHERE user_id = ?").get(a.userId).c;
    const isDefault = a.isDefault || existingCount === 0 ? 1 : 0;
    if (isDefault) {
      sqlite.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(a.userId);
    }
    sqlite
      .prepare(
        `INSERT INTO addresses (
          id, user_id, label, first_name, last_name, company, address, city, state, pin_code, phone, is_default, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        a.id,
        a.userId,
        a.label,
        a.firstName,
        a.lastName,
        a.company || "",
        a.address,
        a.city,
        a.state,
        a.pinCode,
        a.phone,
        isDefault,
        a.createdAt
      );
    return findAddressByIdAndUser(a.id, a.userId);
  });
}

export function updateAddressById(id, userId, a) {
  return withTransaction(() => {
    if (a.isDefault) {
      sqlite.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(userId);
    }
    sqlite
      .prepare(
        `UPDATE addresses SET
          label = ?, first_name = ?, last_name = ?, company = ?, address = ?,
          city = ?, state = ?, pin_code = ?, phone = ?, is_default = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        a.label,
        a.firstName,
        a.lastName,
        a.company || "",
        a.address,
        a.city,
        a.state,
        a.pinCode,
        a.phone,
        a.isDefault ? 1 : 0,
        id,
        userId
      );
    return findAddressByIdAndUser(id, userId);
  });
}

export function deleteAddressById(id, userId) {
  return withTransaction(() => {
    const existing = findAddressByIdAndUser(id, userId);
    if (!existing) return false;
    sqlite.prepare("DELETE FROM addresses WHERE id = ? AND user_id = ?").run(id, userId);
    if (existing.isDefault) {
      const next = sqlite.prepare("SELECT id FROM addresses WHERE user_id = ? LIMIT 1").get(userId);
      if (next) sqlite.prepare("UPDATE addresses SET is_default = 1 WHERE id = ?").run(next.id);
    }
    return true;
  });
}

/* ---------- Orders & Payments ---------- */
export const listAllOrders = () =>
  sqlite.prepare("SELECT * FROM orders ORDER BY created_at DESC").all().map(hydrateOrder);

export const listOrdersByUser = (userId) =>
  sqlite.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC").all(userId).map(hydrateOrder);

export const findOrderById = (orderId) =>
  hydrateOrder(sqlite.prepare("SELECT * FROM orders WHERE id = ?").get(orderId));

export const findOrderByIdAndUser = (orderId, userId) =>
  hydrateOrder(sqlite.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(orderId, userId));

export const listAllPayments = () =>
  sqlite.prepare("SELECT * FROM payments ORDER BY created_at DESC").all().map(mapPayment);

export function createOrderRecord(order, { saveShippingAddress, shippingValue, newAddressId } = {}) {
  return withTransaction(() => {
    if (saveShippingAddress && shippingValue) {
      const existing = listAddressesByUser(order.userId);
      const dup = existing.some(
        (a) => a.address.toLowerCase() === shippingValue.address.toLowerCase() && a.pinCode === shippingValue.pinCode
      );
      if (!dup) {
        sqlite
          .prepare(
            `INSERT INTO addresses (
              id, user_id, label, first_name, last_name, company, address, city, state, pin_code, phone, is_default, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            newAddressId,
            order.userId,
            "Shipping",
            shippingValue.firstName,
            shippingValue.lastName,
            shippingValue.company || "",
            shippingValue.address,
            shippingValue.city,
            shippingValue.state,
            shippingValue.pinCode,
            shippingValue.phone,
            existing.length === 0 ? 1 : 0,
            order.createdAt
          );
      }
    }

    sqlite
      .prepare(
        `INSERT INTO orders (
          id, user_id, user_email, user_name, subtotal, shipping_fee, total,
          shipping_json, billing_json, payment_method, payment_status, payment_summary,
          payment_meta_json, status, stock_deducted, estimated_delivery, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        order.id,
        order.userId,
        order.userEmail,
        order.userName,
        order.subtotal,
        order.shippingFee,
        order.total,
        JSON.stringify(order.shipping),
        JSON.stringify(order.billing),
        order.paymentMethod,
        order.paymentStatus,
        order.paymentSummary,
        JSON.stringify(order.paymentMeta || {}),
        order.status,
        order.stockDeducted ? 1 : 0,
        order.estimatedDelivery,
        order.createdAt
      );

    const insItem = sqlite.prepare(
      `INSERT INTO order_items (order_id, product_id, sku, name, brand, image, price, quantity, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const it of order.items) {
      insItem.run(
        order.id,
        it.productId,
        it.sku || "",
        it.name,
        it.brand || "",
        it.image || "",
        Number(it.unitPrice ?? it.price ?? 0),
        it.quantity,
        it.lineTotal
      );
    }

    if (order.paymentMethod === "cod") {
      deductOrderStock(order);
    }

    return findOrderById(order.id);
  });
}


export function recordRazorpayVerification(order, payment) {
  return withTransaction(() => {
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO payments (id, order_id, user_id, method, amount, currency, status, gateway_order_id, gateway_payment_id, meta_json, created_at, verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        payment.id,
        payment.orderId,
        payment.userId,
        payment.method,
        payment.amount,
        payment.currency,
        payment.status,
        payment.gatewayOrderId || null,
        payment.gatewayPaymentId || null,
        JSON.stringify(payment.meta || {}),
        payment.createdAt,
        now
      );

    sqlite
      .prepare(
        `UPDATE orders SET payment_status = 'paid', status = 'Confirmed', payment_summary = ?, payment_meta_json = ?, updated_at = ? WHERE id = ?`
      )
      .run(order.paymentSummary, JSON.stringify(order.paymentMeta), now, order.id);

    deductOrderStock(order);
    return findOrderById(order.id);
  });
}


export function updateOrderStatusById(order, status) {
  return withTransaction(() => {
    const now = new Date().toISOString();
    sqlite.prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?").run(status, now, order.id);
    if (status === "Cancelled" || status === "Payment Rejected") {
      restoreOrderStock(order);
    }
    return findOrderById(order.id);
  });
}


export function verifyOrderPaymentById(order, action, paymentRecord) {
  return withTransaction(() => {
    const now = new Date().toISOString();
    if (action === "approve") {
      const pendingStatuses = ["Pending PO Approval", "Awaiting Payment Verification", "Pending COD Verification", "Pending Payment"];
      const nextStatus = pendingStatuses.includes(order.status) ? "Confirmed" : order.status;
      sqlite
        .prepare("UPDATE orders SET payment_status = 'paid', status = ?, updated_at = ? WHERE id = ?")
        .run(nextStatus, now, order.id);

      if (paymentRecord) {
        sqlite
          .prepare(
            `INSERT INTO payments (id, order_id, user_id, method, amount, currency, status, utr, meta_json, created_at, verified_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            paymentRecord.id,
            order.id,
            order.userId,
            order.paymentMethod,
            order.total,
            "INR",
            "captured",
            paymentRecord.utr || null,
            JSON.stringify(paymentRecord.meta || {}),
            now,
            now
          );
      }
      deductOrderStock(order);
    } else {
      sqlite
        .prepare("UPDATE orders SET payment_status = 'rejected', status = 'Payment Rejected', updated_at = ? WHERE id = ?")
        .run(now, order.id);
      restoreOrderStock(order);
    }
    return findOrderById(order.id);
  });
}

export function findOrderByRazorpayOrderId(razorpayOrderId) {
  if (!razorpayOrderId) return null;
  const rows = sqlite.prepare("SELECT * FROM orders WHERE payment_method = 'razorpay'").all();
  for (const r of rows) {
    const meta = parseJson(r.payment_meta_json, {});
    if (meta.razorpayOrderId === razorpayOrderId || meta.razorpay_order_id === razorpayOrderId) {
      return hydrateOrder(r);
    }
  }
  return null;
}

/* ---------- DB-backed OTPs, used tokens, login lockouts & webhook idempotency ---------- */
export function cleanupExpiredSecurityRows() {
  const now = Date.now();
  sqlite.prepare("DELETE FROM otp_codes WHERE expires_at < ?").run(now);
  sqlite.prepare("DELETE FROM used_tokens WHERE expires_at < ?").run(now);
}

export function getOtpRecord(email, purpose) {
  const r = sqlite.prepare("SELECT * FROM otp_codes WHERE email = ? AND purpose = ?").get(email, purpose);
  return r
    ? {
        email: r.email,
        purpose: r.purpose,
        hash: r.otp_hash,
        expiresAt: Number(r.expires_at),
        attempts: Number(r.attempts),
        resendAt: Number(r.resend_at),
      }
    : null;
}

export function saveOtpRecord({ email, purpose, hash, expiresAt, attempts = 0, resendAt }) {
  const nowIso = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO otp_codes (email, purpose, otp_hash, expires_at, attempts, resend_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(email, purpose) DO UPDATE SET
         otp_hash = excluded.otp_hash,
         expires_at = excluded.expires_at,
         attempts = excluded.attempts,
         resend_at = excluded.resend_at,
         created_at = excluded.created_at`
    )
    .run(email, purpose, hash, expiresAt, attempts, resendAt, nowIso);
}

export function incrementOtpAttempts(email, purpose) {
  sqlite
    .prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE email = ? AND purpose = ?")
    .run(email, purpose);
}

export function deleteOtpRecord(email, purpose) {
  sqlite.prepare("DELETE FROM otp_codes WHERE email = ? AND purpose = ?").run(email, purpose);
}

export function isTokenUsed(jti) {
  if (!jti) return true;
  return Boolean(sqlite.prepare("SELECT 1 FROM used_tokens WHERE jti = ?").get(jti));
}

export function markTokenUsed(jti, ttlMs = 20 * 60 * 1000) {
  if (!jti) return;
  sqlite
    .prepare("INSERT OR IGNORE INTO used_tokens (jti, expires_at) VALUES (?, ?)")
    .run(jti, Date.now() + ttlMs);
}

export function getLoginAttempt(email) {
  const r = sqlite.prepare("SELECT * FROM login_attempts WHERE email = ?").get(email);
  return r
    ? {
        email: r.email,
        count: Number(r.fail_count),
        lockedUntil: Number(r.locked_until),
      }
    : null;
}

export function recordLoginFailure(email, maxFails = 5, lockMs = 15 * 60 * 1000) {
  const existing = getLoginAttempt(email);
  let count = (existing?.count || 0) + 1;
  let lockedUntil = existing?.lockedUntil || 0;
  if (count >= maxFails) {
    lockedUntil = Date.now() + lockMs;
    count = 0;
  }
  sqlite
    .prepare(
      `INSERT INTO login_attempts (email, fail_count, locked_until, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         fail_count = excluded.fail_count,
         locked_until = excluded.locked_until,
         updated_at = excluded.updated_at`
    )
    .run(email, count, lockedUntil, new Date().toISOString());
  return { count, lockedUntil };
}

export function clearLoginFailures(email) {
  sqlite.prepare("DELETE FROM login_attempts WHERE email = ?").run(email);
}

export function hasWebhookEvent(eventId) {
  if (!eventId) return false;
  return Boolean(sqlite.prepare("SELECT 1 FROM webhook_events WHERE event_id = ?").get(eventId));
}

export function recordWebhookEvent({ eventId, provider, eventType, payload }) {
  sqlite
    .prepare(
      "INSERT OR IGNORE INTO webhook_events (event_id, provider, event_type, payload_json, processed_at) VALUES (?, ?, ?, ?, ?)"
    )
    .run(eventId, provider, eventType, JSON.stringify(payload || {}), new Date().toISOString());
}
