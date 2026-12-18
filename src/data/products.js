import productData from './products.json';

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

export const products = productData;

export const categories = rawCategories.map((c) => ({
  ...c,
  count: products.filter((p) => p.category === c.slug).length,
}));

export const brands = [
  "Schneider Electric", "Siemens", "ABB", "Havells", "L&T", "Legrand", "Eaton", "C&S Electric", "HPL"
];

export const getProductById = (id) => products.find((p) => p.id === id);
export const getProductsByCategory = (slug) => products.filter((p) => p.category === slug);
export const searchProducts = (query) => {
  const q = query.toLowerCase();
  return products.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q)
  );
};
