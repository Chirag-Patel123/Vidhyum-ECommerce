import { useNavigate } from "react-router-dom";

const byValue = (a, b) => a.localeCompare(b, undefined, { numeric: true });

// Attribute buttons (e.g. Poles: 1P 2P). Picking a value opens that variant.
export function VariantSelector({ product, products }) {
  const navigate = useNavigate();
  const current = product.attributes || {};
  const variants = product.familyId ? products.filter((p) => p.familyId === product.familyId) : [product];
  const names = [...new Set(variants.flatMap((v) => Object.keys(v.attributes || {})))];
  if (names.length === 0) return null;

  // Number of the other selected values that a variant also has.
  const score = (v) => names.filter((n) => v.attributes?.[n] === current[n]).length;

  return (
    <div className="mb-4 space-y-3">
      {names.map((name) => {
        const values = [...new Set(variants.map((v) => v.attributes?.[name]).filter(Boolean))].sort(byValue);
        return (
          <div key={name}>
            <p className="mb-1.5 text-sm font-medium">
              {name}: <span className="text-muted-foreground">{current[name] || "-"}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {values.map((value) => {
                const selected = current[name] === value;
                const matches = variants.filter((v) => v.attributes?.[name] === value);
                const target = [...matches].sort((a, b) => score(b) - score(a))[0];
                // Dashed: choosing it will also change another attribute.
                const exact = names.every((n) => n === name || target.attributes?.[n] === current[n]);
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => !selected && navigate(`/product/${target.id}`)}
                    className={`min-w-14 rounded-md border px-4 py-2 text-sm transition-colors ${
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : `bg-white hover:border-primary ${exact ? "" : "border-dashed text-muted-foreground"}`
                    }`}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}