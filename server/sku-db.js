import crypto from "crypto";
import { sqlite, withTransaction } from "./db.js";

const slugify = (s) =>
  String(s || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const NEW_PRODUCT_COLUMNS = [
  ["category_id", "TEXT"],
  ["brand_id", "TEXT"],
  ["slug", "TEXT"],
  ["short_title", "TEXT DEFAULT ''"],
  ["long_title", "TEXT DEFAULT ''"],
  ["description_short", "TEXT DEFAULT ''"],
  ["description_long", "TEXT DEFAULT ''"],
  ["status", "TEXT DEFAULT 'active'"],
  ["warranty_type", "TEXT DEFAULT 'Manufacturer Warranty'"],
  ["warranty_tenure_value", "INTEGER DEFAULT 12"],
  ["warranty_tenure_unit", "TEXT DEFAULT 'months'"],
  ["warranty_provided_by", "TEXT DEFAULT 'Manufacturer'"],
  ["return_policy", "TEXT DEFAULT 'Standard Return'"],
  ["return_window_value", "INTEGER DEFAULT 7"],
  ["return_window_unit", "TEXT DEFAULT 'days'"],
  ["hsn_code", "TEXT DEFAULT '8536'"],
  ["gst_rate", "REAL DEFAULT 18"],
  ["meta_title", "TEXT DEFAULT ''"],
  ["meta_description", "TEXT DEFAULT ''"],
  ["canonical_url", "TEXT DEFAULT ''"],
];

export function initSkuSchemaAndSeed() {
  // Safely add new columns to existing products table
  const cols = new Set(
    sqlite
      .prepare("PRAGMA table_info(products)")
      .all()
      .map((c) => c.name)
  );
  for (const [col, def] of NEW_PRODUCT_COLUMNS) {
    if (!cols.has(col)) {
      sqlite.exec(`ALTER TABLE products ADD COLUMN ${col} ${def};`);
    }
  }

  const now = new Date().toISOString();

  withTransaction(() => {
    // 1. Default Warehouse
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO warehouses (id, code, name, city, state, is_default, is_active)
         VALUES ('wh-main', 'WH-MAIN', 'Vidhyum Main Warehouse', 'Pune', 'Maharashtra', 1, 1)`
      )
      .run();

    // 2. Default Shipping Methods
    const shipMethods = [
      ["ship-std", "standard", "Standard Courier", "3-5 business days surface delivery"],
      ["ship-exp", "express", "Express Air", "1-2 business days priority dispatch"],
      ["ship-same", "same_day", "Same-Day Industrial Runner", "Available within metro industrial zones"],
    ];
    const insShip = sqlite.prepare(
      "INSERT OR IGNORE INTO shipping_methods (id, code, name, description, is_active) VALUES (?, ?, ?, ?, 1)"
    );
    for (const row of shipMethods) insShip.run(...row);

    // 3. Seed Categories, Brands, SKUs, Inventory, Prices, Tiers, Media & Procurement for existing products
    const products = sqlite.prepare("SELECT * FROM products").all();
    const insCat = sqlite.prepare(
      "INSERT OR IGNORE INTO categories (id, parent_id, name, slug, description, sort_order, is_active) VALUES (?, NULL, ?, ?, '', ?, 1)"
    );
    const insBrand = sqlite.prepare(
      "INSERT OR IGNORE INTO brands (id, name, slug, logo_url, is_active) VALUES (?, ?, ?, '', 1)"
    );
    const updProd = sqlite.prepare(
      `UPDATE products SET category_id = ?, brand_id = ?, slug = ?, short_title = COALESCE(NULLIF(short_title,''), ?),
       long_title = COALESCE(NULLIF(long_title,''), ?), description_short = COALESCE(NULLIF(description_short,''), ?),
       description_long = COALESCE(NULLIF(description_long,''), ?) WHERE id = ?`
    );
    const insSku = sqlite.prepare(
      `INSERT OR IGNORE INTO skus (id, product_id, sku_code, barcode, weight_kg, volumetric_weight_kg, delivery_lead_time_days, is_active, created_at)
       VALUES (?, ?, ?, '', 0.5, 0.7, 3, 1, ?)`
    );
    const insInv = sqlite.prepare(
      `INSERT OR IGNORE INTO inventory (id, sku_id, warehouse_id, qty_on_hand, qty_reserved, reorder_point, updated_at)
       VALUES (?, ?, 'wh-main', ?, 0, 10, ?)`
    );
    const insPrice = sqlite.prepare(
      `INSERT OR IGNORE INTO prices (id, sku_id, currency, price_list, amount, compare_at)
       VALUES (?, ?, 'INR', 'retail', ?, ?)`
    );
    const countTiers = sqlite.prepare("SELECT COUNT(*) AS c FROM price_tiers WHERE sku_id = ?");
    const insTier = sqlite.prepare(
      `INSERT INTO price_tiers (id, sku_id, currency, price_list, min_qty, max_qty, unit_price)
       VALUES (?, ?, 'INR', 'retail', ?, ?, ?)`
    );
    const insMedia = sqlite.prepare(
      `INSERT OR IGNORE INTO media (id, product_id, sku_id, url, alt_text, media_type, is_primary, is_internal, sort_order)
       VALUES (?, ?, ?, ?, ?, 'image', 1, 0, 0)`
    );
    const insProc = sqlite.prepare(
      `INSERT OR IGNORE INTO sku_procurement (sku_id, approved_purchase_price, currency, training_material_url, internal_notes, updated_at)
       VALUES (?, NULL, 'INR', '', '', ?)`
    );
    const insSkuShip = sqlite.prepare(
      "INSERT OR IGNORE INTO sku_shipping_options (sku_id, shipping_method_id) VALUES (?, 'ship-std')"
    );

    const catOrder = new Map();
    for (const p of products) {
      const catSlug = slugify(p.category || "general");
      const catId = `cat-${catSlug}`;
      if (!catOrder.has(catId)) {
        catOrder.set(catId, catOrder.size + 1);
        const catName = (p.category || "General").replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
        insCat.run(catId, catName, catSlug, catOrder.get(catId));
      }
      const brandSlug = slugify(p.brand || "vidhyum");
      const brandId = `brd-${brandSlug}`;
      insBrand.run(brandId, p.brand || "Vidhyum", brandSlug);

      const shortDesc = String(p.description || p.name).slice(0, 140);
      updProd.run(catId, brandId, slugify(p.name), p.name, p.name, shortDesc, p.description || p.name, p.id);

      const skuId = `sku-${p.id}`;
      insSku.run(skuId, p.id, String(p.sku || p.id).toUpperCase(), now);
      insInv.run(`inv-${p.id}`, skuId, Math.max(0, Number(p.stock_quantity || 0)), now);
      insPrice.run(`prc-${p.id}`, skuId, Number(p.price), p.original_price != null ? Number(p.original_price) : null);

      if (countTiers.get(skuId).c === 0) {
        const base = Number(p.price);
        insTier.run(crypto.randomUUID(), skuId, 1, 1, base);
        insTier.run(crypto.randomUUID(), skuId, 2, 10, Math.round(base * 0.97 * 100) / 100);
        insTier.run(crypto.randomUUID(), skuId, 11, 50, Math.round(base * 0.94 * 100) / 100);
        insTier.run(crypto.randomUUID(), skuId, 51, null, Math.round(base * 0.9 * 100) / 100);
      }

      insMedia.run(`med-${p.id}`, p.id, skuId, p.image || "/products/prod-11.jpg", p.name);
      insProc.run(skuId, now);
      insSkuShip.run(skuId);
    }
  });
}

export function syncStockToInventory(productId, qtyOnHand) {
  const skuId = `sku-${productId}`;
  const now = new Date().toISOString();
  sqlite
    .prepare("UPDATE inventory SET qty_on_hand = ?, updated_at = ? WHERE sku_id = ? AND warehouse_id = 'wh-main'")
    .run(Math.max(0, Math.floor(Number(qtyOnHand || 0))), now, skuId);
}

/* ---------- Buyer-Safe Queries (NO internal-only points 24-28) ---------- */
export function getPublicPriceTiers(productOrSkuId) {
  const sku = sqlite
    .prepare("SELECT id FROM skus WHERE id = ? OR product_id = ? OR UPPER(sku_code) = UPPER(?) LIMIT 1")
    .get(productOrSkuId, productOrSkuId, productOrSkuId);
  if (!sku) return [];
  return sqlite
    .prepare(
      `SELECT id, currency, price_list AS priceList, min_qty AS minQty, max_qty AS maxQty, unit_price AS unitPrice
       FROM price_tiers WHERE sku_id = ? ORDER BY min_qty ASC`
    )
    .all(sku.id);
}

export function getUnitPriceForQuantity(productOrSkuId, qty) {
  const sku = sqlite
    .prepare("SELECT id FROM skus WHERE id = ? OR product_id = ? OR UPPER(sku_code) = UPPER(?) LIMIT 1")
    .get(productOrSkuId, productOrSkuId, productOrSkuId);
  if (!sku) return null;
  const row = sqlite
    .prepare(
      `SELECT unit_price AS unitPrice FROM price_tiers
       WHERE sku_id = ? AND currency = 'INR'
         AND min_qty <= ? AND (max_qty IS NULL OR max_qty >= ?)
       ORDER BY min_qty DESC LIMIT 1`
    )
    .get(sku.id, Number(qty), Number(qty));
  return row ? Number(row.unitPrice) : null;
}

/* ---------- Internal Admin / SKU Manager Queries (includes points 24-28) ---------- */
export function getSkuMeta() {
  return {
    categories: sqlite.prepare("SELECT * FROM categories ORDER BY sort_order ASC, name ASC").all(),
    brands: sqlite.prepare("SELECT * FROM brands ORDER BY name ASC").all(),
    warehouses: sqlite.prepare("SELECT * FROM warehouses ORDER BY is_default DESC, name ASC").all(),
    shippingMethods: sqlite.prepare("SELECT * FROM shipping_methods WHERE is_active = 1").all(),
    vendors: sqlite.prepare("SELECT * FROM vendors ORDER BY name ASC").all(),
    attributes: sqlite.prepare("SELECT * FROM attributes ORDER BY sort_order ASC, name ASC").all(),
    tags: sqlite.prepare("SELECT * FROM tags ORDER BY name ASC").all(),
  };
}

export function listAdminSkus() {
  const rows = sqlite
    .prepare(
      `SELECT s.id AS sku_id, s.product_id, s.sku_code, s.barcode, s.weight_kg, s.volumetric_weight_kg,
              s.delivery_lead_time_days, s.is_active,
              p.name, p.brand, p.category, p.status, p.hsn_code, p.gst_rate,
              p.warranty_type, p.warranty_tenure_value, p.warranty_tenure_unit, p.warranty_provided_by,
              p.return_policy, p.return_window_value, p.return_window_unit,
              i.qty_on_hand, i.qty_reserved, i.reorder_point, i.warehouse_id,
              pr.amount AS retail_price, pr.compare_at,
              sp.approved_purchase_price, sp.training_material_url, sp.internal_notes
       FROM skus s
       JOIN products p ON p.id = s.product_id
       LEFT JOIN inventory i ON i.sku_id = s.id AND i.warehouse_id = 'wh-main'
       LEFT JOIN prices pr ON pr.sku_id = s.id AND pr.price_list = 'retail' AND pr.currency = 'INR'
       LEFT JOIN sku_procurement sp ON sp.sku_id = s.id
       ORDER BY p.sort_order ASC, s.created_at DESC`
    )
    .all();

  const vendorsStmt = sqlite.prepare(
    `SELECT sv.vendor_id AS vendorId, v.name, sv.quoted_price AS quotedPrice,
            sv.lead_time_days AS leadTimeDays, sv.is_preferred AS isPreferred
     FROM sku_vendors sv JOIN vendors v ON v.id = sv.vendor_id WHERE sv.sku_id = ?`
  );
  const tiersStmt = sqlite.prepare(
    `SELECT min_qty AS minQty, max_qty AS maxQty, unit_price AS unitPrice
     FROM price_tiers WHERE sku_id = ? ORDER BY min_qty ASC`
  );

  return rows.map((r) => ({
    skuId: r.sku_id,
    productId: r.product_id,
    skuCode: r.sku_code,
    barcode: r.barcode,
    name: r.name,
    brand: r.brand,
    category: r.category,
    status: r.status,
    retailPrice: Number(r.retail_price || 0),
    compareAt: r.compare_at != null ? Number(r.compare_at) : null,
    weightKg: Number(r.weight_kg || 0),
    volumetricWeightKg: Number(r.volumetric_weight_kg || 0),
    deliveryLeadTimeDays: Number(r.delivery_lead_time_days || 3),
    hsnCode: r.hsn_code,
    gstRate: Number(r.gst_rate || 18),
    warranty: {
      type: r.warranty_type,
      tenureValue: Number(r.warranty_tenure_value || 12),
      tenureUnit: r.warranty_tenure_unit || "months",
      providedBy: r.warranty_provided_by || "Manufacturer",
    },
    returnPolicy: {
      policy: r.return_policy,
      windowValue: Number(r.return_window_value || 7),
      windowUnit: r.return_window_unit || "days",
    },
    // Internal-only fields (Points 24-28)
    qtyOnHand: Number(r.qty_on_hand || 0),
    qtyReserved: Number(r.qty_reserved || 0),
    availableQty: Math.max(0, Number(r.qty_on_hand || 0) - Number(r.qty_reserved || 0)),
    reorderPoint: Number(r.reorder_point ?? 10),
    approvedPurchasePrice: r.approved_purchase_price != null ? Number(r.approved_purchase_price) : null,
    trainingMaterialUrl: r.training_material_url || "",
    internalNotes: r.internal_notes || "",
    vendors: vendorsStmt.all(r.sku_id).map((v) => ({ ...v, isPreferred: Boolean(v.isPreferred) })),
    priceTiers: tiersStmt.all(r.sku_id),
  }));
}

export function updateSkuProcurement(skuId, { approvedPurchasePrice, trainingMaterialUrl, internalNotes, reorderPoint, qtyOnHand, vendorLinks }) {
  return withTransaction(() => {
    const sku = sqlite.prepare("SELECT id, product_id FROM skus WHERE id = ? OR UPPER(sku_code) = UPPER(?)").get(skuId, skuId);
    if (!sku) return null;
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO sku_procurement (sku_id, approved_purchase_price, currency, training_material_url, internal_notes, updated_at)
         VALUES (?, ?, 'INR', ?, ?, ?)
         ON CONFLICT(sku_id) DO UPDATE SET
           approved_purchase_price = excluded.approved_purchase_price,
           training_material_url = excluded.training_material_url,
           internal_notes = excluded.internal_notes,
           updated_at = excluded.updated_at`
      )
      .run(
        sku.id,
        approvedPurchasePrice != null && Number.isFinite(Number(approvedPurchasePrice)) ? Number(approvedPurchasePrice) : null,
        String(trainingMaterialUrl || "").trim(),
        String(internalNotes || "").trim(),
        now
      );

    if (reorderPoint !== undefined) {
      sqlite
        .prepare("UPDATE inventory SET reorder_point = ?, updated_at = ? WHERE sku_id = ? AND warehouse_id = 'wh-main'")
        .run(Math.max(0, Math.floor(Number(reorderPoint))), now, sku.id);
    }
    if (qtyOnHand !== undefined) {
      const qty = Math.max(0, Math.floor(Number(qtyOnHand)));
      sqlite
        .prepare("UPDATE inventory SET qty_on_hand = ?, updated_at = ? WHERE sku_id = ? AND warehouse_id = 'wh-main'")
        .run(qty, now, sku.id);
      sqlite
        .prepare("UPDATE products SET stock_quantity = ?, in_stock = ?, updated_at = ? WHERE id = ?")
        .run(qty, qty > 0 ? 1 : 0, now, sku.product_id);
    }

    if (Array.isArray(vendorLinks)) {
      sqlite.prepare("DELETE FROM sku_vendors WHERE sku_id = ?").run(sku.id);
      const insV = sqlite.prepare(
        "INSERT INTO sku_vendors (sku_id, vendor_id, quoted_price, lead_time_days, is_preferred) VALUES (?, ?, ?, ?, ?)"
      );
      for (const link of vendorLinks) {
        if (!link.vendorId) continue;
        insV.run(
          sku.id,
          link.vendorId,
          link.quotedPrice != null ? Number(link.quotedPrice) : null,
          link.leadTimeDays != null ? Math.floor(Number(link.leadTimeDays)) : null,
          link.isPreferred ? 1 : 0
        );
      }
    }

    return listAdminSkus().find((s) => s.skuId === sku.id);
  });
}

export function replaceSkuPriceTiers(skuId, tiers) {
  return withTransaction(() => {
    const sku = sqlite.prepare("SELECT id FROM skus WHERE id = ? OR UPPER(sku_code) = UPPER(?)").get(skuId, skuId);
    if (!sku) return null;
    sqlite.prepare("DELETE FROM price_tiers WHERE sku_id = ?").run(sku.id);
    const ins = sqlite.prepare(
      "INSERT INTO price_tiers (id, sku_id, currency, price_list, min_qty, max_qty, unit_price) VALUES (?, ?, 'INR', 'retail', ?, ?, ?)"
    );
    for (const t of tiers) {
      ins.run(
        crypto.randomUUID(),
        sku.id,
        Math.max(1, Math.floor(Number(t.minQty))),
        t.maxQty != null && t.maxQty !== "" ? Math.floor(Number(t.maxQty)) : null,
        Number(t.unitPrice)
      );
    }
    return getPublicPriceTiers(sku.id);
  });
}

export const listVendors = () => sqlite.prepare("SELECT * FROM vendors ORDER BY name ASC").all();

export function createVendor({ name, contactEmail = "", phone = "", gstin = "" }) {
  const id = `vnd-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  sqlite
    .prepare("INSERT INTO vendors (id, name, contact_email, phone, gstin, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)")
    .run(id, String(name).trim(), String(contactEmail).trim(), String(phone).trim(), String(gstin).trim().toUpperCase(), now);
  return sqlite.prepare("SELECT * FROM vendors WHERE id = ?").get(id);
}
