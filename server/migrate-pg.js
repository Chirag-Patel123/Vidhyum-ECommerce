import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import {
  listAddressesByUser,
  listAllOrders,
  listAllPayments,
  listInvites,
  listProducts,
  listUsers,
} from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PG_FILE = path.join(__dirname, "schema.pg.sql");

if (!process.env.DATABASE_URL) {
  console.error("[migrate:pg] ERROR: DATABASE_URL is not set in server/.env");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false },
});

async function migrate() {
  const client = await pool.connect();
  try {
    const schemaSql = fs.readFileSync(SCHEMA_PG_FILE, "utf8");
    await client.query(schemaSql);
    console.log("[migrate:pg] Applied server/schema.pg.sql");

    await client.query("BEGIN");

    const users = listUsers();
    for (const u of users) {
      await client.query(
        `INSERT INTO users (id, name, email, phone, password_hash, role, staff_role, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.name, u.email, u.phone || "", u.passwordHash, u.role, u.staffRole || null, u.createdAt, u.updatedAt || null]
      );
    }

    const invites = listInvites();
    for (const inv of invites) {
      await client.query(
        `INSERT INTO staff_invites (email, role, staff_role, invited_at)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (email) DO NOTHING`,
        [inv.email, inv.role, inv.staffRole || null, inv.invitedAt]
      );
    }

    for (const u of users) {
      const addresses = listAddressesByUser(u.id);
      for (const a of addresses) {
        await client.query(
          `INSERT INTO addresses (id, user_id, label, first_name, last_name, company, address, city, state, pin_code, phone, is_default, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           ON CONFLICT (id) DO NOTHING`,
          [a.id, a.userId, a.label, a.firstName, a.lastName, a.company || "", a.address, a.city, a.state, a.pinCode, a.phone, Boolean(a.isDefault), a.createdAt]
        );
      }
    }

    const products = listProducts();
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      await client.query(
        `INSERT INTO products (id, sku, name, brand, category, price, original_price, image, images_json, specs_json, description, applications_json, in_stock, stock_quantity, rating, review_count, datasheet_url, is_popular, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19)
         ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.sku,
          p.name,
          p.brand,
          p.category,
          p.price,
          p.originalPrice ?? null,
          p.image,
          JSON.stringify(p.images || [p.image]),
          JSON.stringify(p.specs || {}),
          p.description || "",
          JSON.stringify(p.applications || []),
          Boolean(p.inStock),
          p.stockQuantity,
          p.rating || 4.5,
          p.reviewCount || 1,
          p.datasheetUrl || "#",
          Boolean(p.isPopular),
          i + 1,
        ]
      );
    }

    const orders = listAllOrders();
    for (const o of orders) {
      await client.query(
        `INSERT INTO orders (id, user_id, user_email, user_name, subtotal, shipping_fee, total, shipping_json, billing_json, payment_method, payment_status, payment_summary, payment_meta_json, status, stock_deducted, estimated_delivery, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18)
         ON CONFLICT (id) DO NOTHING`,
        [
          o.id,
          o.userId || null,
          o.userEmail,
          o.userName,
          o.subtotal,
          o.shippingFee,
          o.total,
          JSON.stringify(o.shipping || {}),
          JSON.stringify(o.billing || {}),
          o.paymentMethod,
          o.paymentStatus,
          o.paymentSummary || "",
          JSON.stringify(o.paymentMeta || {}),
          o.status,
          Boolean(o.stockDeducted),
          o.estimatedDelivery || "3-5 Business Days",
          o.createdAt,
          o.updatedAt || null,
        ]
      );
      const { rowCount } = await client.query("SELECT 1 FROM order_items WHERE order_id = $1 LIMIT 1", [o.id]);
      if (rowCount === 0) {
        for (const it of o.items || []) {
          await client.query(
            `INSERT INTO order_items (order_id, product_id, sku, name, brand, image, price, quantity, line_total)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [o.id, it.productId, it.sku || "", it.name, it.brand || "", it.image || "", it.unitPrice ?? it.price ?? 0, it.quantity, it.lineTotal]
          );
        }
      }
    }

    const payments = listAllPayments();
    for (const pay of payments) {
      await client.query(
        `INSERT INTO payments (id, order_id, user_id, method, amount, currency, status, gateway_order_id, gateway_payment_id, utr, meta_json, created_at, verified_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)
         ON CONFLICT (id) DO NOTHING`,
        [
          pay.id,
          pay.orderId,
          pay.userId || null,
          pay.method,
          pay.amount,
          pay.currency || "INR",
          pay.status,
          pay.gatewayOrderId || null,
          pay.gatewayPaymentId || null,
          pay.utr || null,
          JSON.stringify(pay.meta || {}),
          pay.createdAt,
          pay.verifiedAt || null,
        ]
      );
    }

    await client.query("COMMIT");
    console.log(
      `[migrate:pg] Migrated ${users.length} users, ${products.length} products, ${orders.length} orders, ${payments.length} payments to PostgreSQL.`
    );
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[migrate:pg] Migration failed:", err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
