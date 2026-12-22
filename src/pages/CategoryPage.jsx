import { useParams } from "react-router-dom";
import { useState, useMemo } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductFilters } from "@/components/product/ProductFilters";
import { getProductsByCategory, categories, useLiveProducts } from "@/data/products";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

const ITEMS_PER_PAGE = 12;

export default function CategoryPage() {
  const liveVersion = useLiveProducts();
  const { slug } = useParams();
  const category = categories.find((c) => c.slug === slug);
  const allProducts = useMemo(() => getProductsByCategory(slug || ""), [slug, liveVersion]);
  const maxPrice = Math.max(...allProducts.map((p) => p.price), 1);

  const defaultFilters = useMemo(
    () => ({
      slug,
      categories: [],
      brands: [],
      priceRange: [0, maxPrice],
      inStockOnly: false,
      currentRating: [],
      voltageRating: [],
    }),
    [slug, maxPrice]
  );

  const [filterState, setFilterState] = useState(defaultFilters);
  const filters = filterState.slug === slug ? filterState : defaultFilters;
  const [sort, setSort] = useState("popular");
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);

  const filtered = useMemo(() => {
    let result = [...allProducts];
    if (filters.brands.length) result = result.filter((p) => filters.brands.includes(p.brand));
    if (filters.inStockOnly) result = result.filter((p) => p.inStock);
    result = result.filter((p) => p.price >= filters.priceRange[0] && p.price <= filters.priceRange[1]);
    switch (sort) {
      case "price-asc":
        result.sort((a, b) => a.price - b.price);
        break;
      case "price-desc":
        result.sort((a, b) => b.price - a.price);
        break;
      case "latest":
        result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        break;
    }
    return result;
  }, [allProducts, filters, sort]);

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const paginated = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  return (
    <div className="min-h-screen">
      <Header />
      <div className="container mx-auto px-3 py-5 sm:px-4 sm:py-6">
        <h1 className="mb-1 text-xl font-bold sm:text-2xl">{category?.name || "Category"}</h1>
        <p className="mb-4 text-sm text-muted-foreground sm:mb-6">{filtered.length} products</p>

        <div className="mb-4 flex items-center justify-between gap-2 lg:justify-end">
          <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setShowFilters(true)}>
            <SlidersHorizontal className="mr-1.5 h-4 w-4" /> Filters
          </Button>
          <Select
            value={sort}
            onValueChange={(v) => {
              setSort(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40 sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="popular">Popular</SelectItem>
              <SelectItem value="price-asc">Price: Low → High</SelectItem>
              <SelectItem value="price-desc">Price: High → Low</SelectItem>
              <SelectItem value="latest">Latest</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex gap-6">
          <aside
            className={`${
              showFilters ? "fixed inset-0 z-50 w-full overflow-auto bg-card p-6" : "hidden"
            } w-64 flex-shrink-0 lg:relative lg:block`}
          >
            {showFilters && (
              <div className="mb-4 flex items-center justify-between lg:hidden">
                <h3 className="font-semibold">Filters</h3>
                <Button variant="ghost" size="icon" onClick={() => setShowFilters(false)}>
                  <X className="h-5 w-5" />
                </Button>
              </div>
            )}
            <ProductFilters
              filters={filters}
              onChange={(f) => {
                setFilterState({ ...f, slug });
                setPage(1);
              }}
              maxPrice={maxPrice}
            />
          </aside>

          <div className="min-w-0 flex-1">
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3">
              {paginated.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="mt-8 flex flex-wrap justify-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Prev
                </Button>
                {Array.from({ length: totalPages }, (_, i) => (
                  <Button
                    key={i}
                    variant={page === i + 1 ? "default" : "outline"}
                    size="sm"
                    onClick={() => setPage(i + 1)}
                  >
                    {i + 1}
                  </Button>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
