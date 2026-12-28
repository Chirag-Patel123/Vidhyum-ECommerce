import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductFilters, buildGroups, applyFilters } from "@/components/product/ProductFilters";
import { brands, categories } from "@/data/products";

const ITEMS_PER_PAGE = 12;

const SORTERS = {
  popular: (a, b) => (b.isPopular ? 1 : 0) - (a.isPopular ? 1 : 0),
  "price-asc": (a, b) => a.price - b.price,
  "price-desc": (a, b) => b.price - a.price,
  latest: (a, b) => Number(b.id) - Number(a.id),
};

const isDesktop = () => window.matchMedia("(min-width: 1024px)").matches;

export function ProductListing({ products, title, initialCategory, searchQuery = "", initialSort }) {
  const initialCatObj = initialCategory ? categories.find((c) => c.slug === initialCategory) : null;
  const childSlugs = initialCatObj
    ? categories.filter((c) => c.parent === initialCatObj.id).map((c) => c.slug)
    : [];
  const defaultCats = initialCategory ? [initialCategory, ...childSlugs] : [];

  const startFilters = () => ({
    selected: defaultCats.length > 0 ? { categories: defaultCats } : {},
    maxPrice: null,
    inStockOnly: false,
  });
  const [filters, setFilters] = useState(startFilters);
  const [sort, setSort] = useState(SORTERS[initialSort] ? initialSort : "popular");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(isDesktop);

  useEffect(() => {
    setFilters(startFilters());
    setPage(1);
  }, [initialCategory, searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = buildGroups(products, categories, brands);
  const priceLimit = Math.max(...products.map((p) => p.price), 1);
  const filtered = applyFilters(products, groups, filters).sort(SORTERS[sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const current = Math.min(page, totalPages);
  const shown = filtered.slice((current - 1) * ITEMS_PER_PAGE, current * ITEMS_PER_PAGE);

  // The category page starts with its own category (+ sub-categories) ticked; do not count those.
  const count =
    Object.entries(filters.selected).reduce(
      (n, [key, list]) => n + list.filter((v) => !(key === "categories" && defaultCats.includes(v))).length,
      0
    ) + (filters.inStockOnly ? 1 : 0) + (filters.maxPrice !== null ? 1 : 0);

  const change = (next) => {
    setFilters(next);
    setPage(1);
  };

  const pageButton = "min-h-10 min-w-10 rounded border px-3 text-sm disabled:opacity-40";

  return (
    <div className="min-h-screen">
      <Header filter={{ open, count, onToggle: () => setOpen((o) => !o) }} />
      <div className="mx-auto max-w-[1600px] px-3 py-5 sm:px-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              {initialCategory && filters.selected.categories?.join() !== initialCategory ? "Products" : title}
            </h1>
            <p className="text-sm text-muted-foreground">{filtered.length} products</p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            Sort:
            <select className="h-11 rounded border bg-card px-3" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
              <option value="popular">Popular</option>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
              <option value="latest">Latest</option>
            </select>
          </label>
        </div>

        <div className="flex items-start gap-5">
          {open && (
            <aside aria-label="Filters" className="fixed inset-0 z-[60] overflow-y-auto bg-card p-5 lg:sticky lg:inset-auto lg:top-[157px] lg:z-auto lg:max-h-[calc(100vh-173px)] lg:overscroll-contain lg:w-60 lg:shrink-0 lg:rounded-md lg:border">
              <div className="mb-3 flex items-center justify-between lg:hidden">
                <h3 className="font-semibold">Filters</h3>
                <button type="button" aria-label="Close filters" className="p-2" onClick={() => setOpen(false)}>
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ProductFilters groups={groups} filters={filters} onChange={change} onClear={() => change(startFilters())} priceLimit={priceLimit} />
            </aside>
          )}

          <div className="min-w-0 flex-1">
            {shown.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] sm:gap-4">
                {shown.map((p) => <ProductCard key={p.id} product={p} />)}
              </div>
            ) : (
              <p className="py-16 text-center text-muted-foreground">No products found. Clear a filter or try another word.</p>
            )}

            {totalPages > 1 && (
              <div className="mt-8 flex flex-wrap justify-center gap-2">
                <button type="button" className={pageButton} disabled={current <= 1} onClick={() => setPage(current - 1)}>Prev</button>
                {Array.from({ length: totalPages }, (_, i) => (
                  <button key={i} type="button" className={`${pageButton} ${current === i + 1 ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setPage(i + 1)}>
                    {i + 1}
                  </button>
                ))}
                <button type="button" className={pageButton} disabled={current >= totalPages} onClick={() => setPage(current + 1)}>Next</button>
              </div>
            )}
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}