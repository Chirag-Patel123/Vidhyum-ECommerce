import { useEffect, useState } from "react";
import productData from "./products.json";

const API_BASE = import.meta.env.VITE_API_URL || "/api";

const rawCategories = [
  { id: "contactors", name: "Contactors", slug: "contactors", icon: "Zap" },
  { id: "mcb", name: "MCB", slug: "mcb", icon: "Shield" },
  { id: "mccb", name: "MCCB", slug: "mccb", icon: "ShieldCheck" },
  { id: "rccb", name: "RCCB", slug: "rccb", icon: "ShieldAlert" },
  { id: "circuit-breakers", name: "Circuit Breakers", slug: "circuit-breakers", icon: "CircuitBoard" },
  { id: "overload-relays", name: "Overload Relays", slug: "overload-relays", icon: "Gauge" },
  { id: "push-buttons", name: "Push Buttons", slug: "push-buttons", icon: "CircleDot" },
  { id: "toggle-switches", name: "Toggle Switches", slug: "toggle-switches", icon: "ToggleLeft" },
  { id: "rotary-switches", name: "Rotary Switches", slug: "rotary-switches", icon: "RotateCcw" },
  { id: "foot-pedal-switches", name: "Foot Pedal Switches", slug: "foot-pedal-switches", icon: "Footprints" },
  { id: "limit-switches", name: "Limit Switches", slug: "limit-switches", icon: "SlidersHorizontal" },
  { id: "relay-modules", name: "Relay Modules", slug: "relay-modules", icon: "Cpu" },
];

export const products = [...productData];

// Populated live from Django master data (/api/categories & /api/brands).
// Keep minimal fallback only until the first network response completes.
export const categories = rawCategories.map((c) => ({
  ...c,
  parent: null,
  parent_name: "",
  count: products.filter((p) => p.category === c.slug).length,
}));

export const brands = [];

let version = 0;
let fetchPromise = null;
const listeners = new Set();

function notify() {
  version += 1;
  listeners.forEach((fn) => fn(version));
}

function updateCategories(liveCategories) {
  const source = Array.isArray(liveCategories) && liveCategories.length > 0 ? liveCategories : rawCategories;
  categories.splice(
    0,
    categories.length,
    ...source.map((c) => ({
      ...c,
      id: c.id ?? c.slug,
      parent: c.parent ?? null,
      parent_name: c.parent_name ?? "",
      count: typeof c.count === "number" ? c.count : products.filter((p) => p.category === c.slug).length,
    }))
  );
}

function updateBrands(liveBrands) {
  if (!Array.isArray(liveBrands)) return;
  brands.splice(
    0,
    brands.length,
    ...liveBrands.map((b) => (typeof b === "string" ? b : b.name)).filter(Boolean)
  );
}

export async function loadProducts(force = false) {
  if (fetchPromise && !force) return fetchPromise;
  fetchPromise = Promise.all([
    fetch(`${API_BASE}/products`).then((res) => (res.ok ? res.json() : null)).catch(() => null),
    fetch(`${API_BASE}/categories`).then((res) => (res.ok ? res.json() : null)).catch(() => null),
    fetch(`${API_BASE}/brands`).then((res) => (res.ok ? res.json() : null)).catch(() => null),
  ])
    .then(([prodData, catData, brandData]) => {
      const liveProds = prodData?.products;
      if (Array.isArray(liveProds) && liveProds.length > 0) {
        products.splice(0, products.length, ...liveProds);
      }
      if (Array.isArray(catData?.categories)) {
        updateCategories(catData.categories);
      } else {
        updateCategories(null);
      }
      if (Array.isArray(brandData?.brands)) {
        updateBrands(brandData.brands);
      }
      notify();
      return products;
    })
    .finally(() => {
      fetchPromise = null;
    });
  return fetchPromise;
}

export function useLiveProducts() {
  const [ver, setVer] = useState(version);
  useEffect(() => {
    listeners.add(setVer);
    loadProducts();
    return () => {
      listeners.delete(setVer);
    };
  }, []);
  return ver;
}

export const getProductById = (id) => products.find((p) => String(p.id) === String(id));
export const getProductsByCategory = (slug) => products.filter((p) => p.category === slug);
export const searchProducts = (query) => {
  const q = query.toLowerCase();
  return products.filter(
    (p) =>
      (p.name || "").toLowerCase().includes(q) ||
      (p.brand || "").toLowerCase().includes(q) ||
      (p.category || "").toLowerCase().includes(q) ||
      (p.sku || "").toLowerCase().includes(q)
  );
};
