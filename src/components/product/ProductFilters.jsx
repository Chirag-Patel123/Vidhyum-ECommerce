import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { categories, brands } from "@/data/products";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ProductFilters({ filters, onChange, maxPrice }) {
  const toggle = (key, val) => {
    const arr = filters[key];
    onChange({ ...filters, [key]: arr.includes(val) ? arr.filter(v => v !== val) : [...arr, val] });
  };

  const clearAll = () => onChange({ categories: [], brands: [], priceRange: [0, maxPrice], inStockOnly: false, currentRating: [], voltageRating: [] });
  const hasFilters = filters.categories.length || filters.brands.length || filters.inStockOnly || filters.priceRange[0] > 0 || filters.priceRange[1] < maxPrice;

  return (
    <div className="space-y-6">
      {hasFilters && (
        <Button variant="ghost" size="sm" onClick={clearAll} className="text-xs">
          <X className="mr-1 h-3 w-3" /> Clear Filters
        </Button>
      )}

      <div>
        <h4 className="mb-3 text-sm font-semibold">Category</h4>
        <div className="space-y-2">
          {categories.map(cat => (
            <label key={cat.id} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={filters.categories.includes(cat.slug)} onCheckedChange={() => toggle("categories", cat.slug)} />
              <span>{cat.name}</span>
              <span className="ml-auto text-xs text-muted-foreground">{cat.count}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <h4 className="mb-3 text-sm font-semibold">Brand</h4>
        <div className="space-y-2">
          {brands.map(brand => (
            <label key={brand} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={filters.brands.includes(brand)} onCheckedChange={() => toggle("brands", brand)} />
              <span>{brand}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <h4 className="mb-3 text-sm font-semibold">Price Range</h4>
        <Slider
          min={0}
          max={maxPrice}
          step={100}
          value={filters.priceRange}
          onValueChange={(v) => onChange({ ...filters, priceRange: v })}
        />
        <div className="mt-2 flex justify-between text-xs text-muted-foreground">
          <span>₹{filters.priceRange[0].toLocaleString("en-IN")}</span>
          <span>₹{filters.priceRange[1].toLocaleString("en-IN")}</span>
        </div>
      </div>

      <div>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={filters.inStockOnly} onCheckedChange={(c) => onChange({ ...filters, inStockOnly: !!c })} />
          <span>In Stock Only</span>
        </label>
      </div>

      <div>
        <h4 className="mb-3 text-sm font-semibold">Current Rating</h4>
        <div className="space-y-2">
          {["6A", "10A", "16A", "25A", "32A", "63A", "100A+"].map(r => (
            <label key={r} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={filters.currentRating.includes(r)} onCheckedChange={() => toggle("currentRating", r)} />
              <span>{r}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <h4 className="mb-3 text-sm font-semibold">Voltage Rating</h4>
        <div className="space-y-2">
          {["230V", "240V", "415V", "690V"].map(v => (
            <label key={v} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={filters.voltageRating.includes(v)} onCheckedChange={() => toggle("voltageRating", v)} />
              <span>{v}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}