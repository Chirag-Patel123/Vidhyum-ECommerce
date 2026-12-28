import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

// Every option comes from the products themselves, so admin attributes show up automatically.
const CATEGORY_KEY = "categories";

const uniq = (list) =>
  [...new Set(list.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));

const attr = (p, name) => p.attributes?.[name];

export function buildGroups(products, categories, brands = []) {
  const names = uniq(products.flatMap((p) => Object.keys(p.attributes || {})));
  const taken = new Set(names.map((n) => n.toLowerCase()));
  const groups = [
    { key: CATEGORY_KEY, title: "Category", get: (p) => p.category, allOptions: categories.map((c) => c.slug), labels: Object.fromEntries(categories.map((c) => [c.slug, c.name])) },
    { key: "brand", title: "Brand", get: (p) => p.brand, allOptions: brands },
    { key: "current", title: "Current rating", get: (p) => p.specs?.current },
    { key: "voltage", title: "Voltage", get: (p) => p.specs?.voltage },
    // A spec that also exists as an admin attribute is shown only once, as the attribute.
    ...(taken.has("poles") ? [] : [{ key: "poles", title: "Poles", get: (p) => p.specs?.poles }]),
    ...names.map((name) => ({ key: `attr:${name}`, title: name, get: (p) => attr(p, name) })),
  ];
  return groups
    .filter((g) => !((g.key === "current" && taken.has("current rating")) || (g.key === "voltage" && taken.has("voltage"))))
    .map((g) => ({
      ...g,
      options: uniq([...(g.allOptions || []), ...products.map(g.get)]),
    }))
    .filter((g) => g.options.length > 0);
}

// Any ticked value inside one group matches; all groups must match.
export function applyFilters(products, groups, { selected, maxPrice, inStockOnly }) {
  return products.filter(
    (p) =>
      (!inStockOnly || p.inStock) &&
      (maxPrice === null || p.price <= maxPrice) &&
      groups.every((g) => !selected[g.key]?.length || selected[g.key].includes(g.get(p)))
  );
}

export function ProductFilters({ groups, filters, onChange, onClear, priceLimit }) {
  const { selected, maxPrice, inStockOnly } = filters;
  const [expanded, setExpanded] = useState({});

  const toggleSection = (key) =>
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const toggle = (key, value) => {
    const current = selected[key] || [];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    onChange({ ...filters, selected: { ...selected, [key]: next } });
  };

  const row = "flex min-h-7 cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted";
  const box = "h-4 w-4 shrink-0 accent-primary";
  const sectionBtn =
    "flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm font-semibold hover:bg-muted";

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between border-b px-2 pb-2">
        <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
          Filters
        </span>
        <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={onClear}>
          Clear all
        </button>
      </div>

      <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm font-semibold hover:bg-muted">
        <input
          type="checkbox"
          className={box}
          checked={inStockOnly}
          onChange={(e) => onChange({ ...filters, inStockOnly: e.target.checked })}
        />
        In stock only
      </label>

      {/* Price accordion */}
      <div className="border-t pt-1">
        <button type="button" className={sectionBtn} onClick={() => toggleSection("price")}>
          <span className="flex items-center gap-2">
            Max price
            {maxPrice !== null && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                ₹{maxPrice.toLocaleString("en-IN")}
              </span>
            )}
          </span>
          {expanded.price ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
        </button>
        {expanded.price && (
          <div className="px-2 pb-2 pt-1">
            <input
              type="range"
              aria-label="Maximum price"
              className="w-full accent-primary"
              min={0}
              max={priceLimit}
              step={50}
              value={maxPrice ?? priceLimit}
              onChange={(e) => {
                const v = Number(e.target.value);
                onChange({ ...filters, maxPrice: v >= priceLimit - 50 ? null : v });
              }}
            />
            <p className="text-xs text-muted-foreground">Up to ₹{(maxPrice ?? priceLimit).toLocaleString("en-IN")}</p>
          </div>
        )}
      </div>

      {/* Attribute / Category / Brand accordions */}
      {groups.map((g) => {
        const activeCount = selected[g.key]?.length || 0;
        const isOpen = Boolean(expanded[g.key]);
        return (
          <div key={g.key} className="border-t pt-1">
            <button type="button" className={sectionBtn} onClick={() => toggleSection(g.key)}>
              <span className="flex items-center gap-2">
                {g.title}
                {activeCount > 0 && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    {activeCount}
                  </span>
                )}
              </span>
              {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
            </button>
            {isOpen && (
              <div className="max-h-52 overflow-y-auto px-1 pb-2">
                {g.options.map((o) => (
                  <label key={o} className={row}>
                    <input
                      type="checkbox"
                      className={box}
                      checked={!!selected[g.key]?.includes(o)}
                      onChange={() => toggle(g.key, o)}
                    />
                    <span>{g.labels?.[o] || o}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}