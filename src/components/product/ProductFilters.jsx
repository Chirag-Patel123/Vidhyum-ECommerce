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

  const toggle = (key, value) => {
    const current = selected[key] || [];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    onChange({ ...filters, selected: { ...selected, [key]: next } });
  };

  const row = "flex min-h-7 cursor-pointer items-center gap-2 text-sm";
  const box = "h-4 w-4 shrink-0 accent-primary";

  return (
    <div className="space-y-5">
      <button type="button" className="text-sm text-primary underline" onClick={onClear}>
        Clear all
      </button>

      <label className={row}>
        <input type="checkbox" className={box} checked={inStockOnly} onChange={(e) => onChange({ ...filters, inStockOnly: e.target.checked })} />
        In stock only
      </label>

      <div>
        <h4 className="mb-2 text-sm font-semibold">Max price</h4>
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

      {groups.map((g) => (
        <div key={g.key}>
          <h4 className="mb-2 text-sm font-semibold">{g.title}</h4>
          {g.options.map((o) => (
            <label key={o} className={row}>
              <input type="checkbox" className={box} checked={!!selected[g.key]?.includes(o)} onChange={() => toggle(g.key, o)} />
              {g.labels?.[o] || o}
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}