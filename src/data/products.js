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

export const categories = rawCategories.map((c) => ({
  ...c,
  count: products.filter((p) => p.category === c.slug).length,
}));

export const brands = [
  "Schneider Electric", "Siemens", "ABB", "Havells", "L&T", "Legrand", "Eaton", "C&S Electric", "HPL"
];

let version = 0;
let fetchPromise = null;
const listeners = new Set();

function notify() {
  version += 1;
  listeners.forEach((fn) => fn(version));
}

function updateCategories() {
  categories.splice(
    0,
    categories.length,
    ...rawCategories.map((c) => ({
      ...c,
      count: products.filter((p) => p.category === c.slug).length,
    }))
  );
}

export async function loadProducts(force = false) {
  if (fetchPromise && !force) return fetchPromise;
  fetchPromise = fetch(`${API_BASE}/products`)
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      const live = data?.products;
      if (Array.isArray(live) && live.length > 0) {
        products.splice(0, products.length, ...live);
        updateCategories();
        notify();
      }
      return products;
    })
    .catch(() => products)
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
