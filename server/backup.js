import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { listProducts } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_FILE = path.join(__dirname, "schema.sql");
const BACKUP_FILE = path.join(__dirname, "data", "vidhyum.backup.sql");

const esc = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

const schemaSql = fs.readFileSync(SCHEMA_FILE, "utf8");
const products = listProducts();

const lines = [
  "-- Vidhyum Industrial Electricals — Sanitized SQL Backup",
  `-- Generated: ${new Date().toISOString()}`,
  "-- Contains full relational schema + product catalog (no private user credentials or PII).",
  "",
  schemaSql.trim(),
  "",
  "-- Catalog Products",
  "BEGIN TRANSACTION;",
];

products.forEach((p, idx) => {
  lines.push(
    `INSERT OR REPLACE INTO products (id, sku, name, brand, category, price, original_price, image, images_json, specs_json, description, applications_json, in_stock, stock_quantity, rating, review_count, datasheet_url, is_popular, sort_order, created_at) VALUES (${[
      esc(p.id),
      esc(p.sku),
      esc(p.name),
      esc(p.brand),
      esc(p.category),
      Number(p.price),
      p.originalPrice != null ? Number(p.originalPrice) : "NULL",
      esc(p.image),
      esc(JSON.stringify(p.images || [p.image])),
      esc(JSON.stringify(p.specs || {})),
      esc(p.description || ""),
      esc(JSON.stringify(p.applications || [])),
      p.inStock ? 1 : 0,
      Number(p.stockQuantity || 0),
      Number(p.rating || 4.5),
      Number(p.reviewCount || 1),
      esc(p.datasheetUrl || "#"),
      p.isPopular ? 1 : 0,
      idx + 1,
      esc(new Date().toISOString()),
    ].join(", ")});`
  );
});

lines.push("COMMIT;", "");
fs.mkdirSync(path.dirname(BACKUP_FILE), { recursive: true });
fs.writeFileSync(BACKUP_FILE, lines.join("\n"));
console.log(`Sanitized SQL backup written to ${BACKUP_FILE} (${products.length} products).`);
