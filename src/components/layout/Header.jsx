import { Link, useLocation, useNavigate } from "react-router-dom";
import { Search, ShoppingCart, User, Heart, Menu, X, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useCart } from "@/contexts/CartContext";
import { useAuth } from "@/contexts/AuthContext";
import { categories, useLiveProducts } from "@/data/products";
import { useState, useRef, useEffect } from "react";
import logo from "../../assets/logo.svg";

export function Header({ filter }) {
  useLiveProducts();
  const { totalItems } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState(() => new URLSearchParams(location.search).get("search") || "");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const desktopInput = useRef(null);
  const mobileInput = useRef(null);

  // Typing on another page opens the results page; keep the cursor in the box there.
  useEffect(() => {
    if (!location.state?.typing) return;
    const input = desktopInput.current;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
    if (location.state.mobile) setMobileMenuOpen(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mobileMenuOpen && location.state?.mobile) mobileInput.current?.focus();
  }, [mobileMenuOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const showResults = (q, state) => {
    const onResults = location.pathname === "/products";
    navigate(q.trim() ? `/products?search=${encodeURIComponent(q)}` : "/products", { replace: onResults, state });
  };

  const handleSearch = (q, mobile = false) => {
    setSearchQuery(q);
    if (q.trim() || location.pathname === "/products") showResults(q, { typing: true, mobile });
  };

  const submitSearch = () => {
    showResults(searchQuery);
    setMobileMenuOpen(false);
  };

  const activeSlug = location.pathname.startsWith("/category/") ? location.pathname.split("/")[2] : "";
  const topCategories = categories.filter((c) => !c.parent);
  const activeCatObj = categories.find((c) => c.slug === activeSlug);
  const activeParentId = activeCatObj ? (activeCatObj.parent || activeCatObj.id) : null;
  const activeParentObj = activeParentId ? categories.find((c) => c.id === activeParentId) : null;
  const activeSubCategories = activeParentId
    ? categories.filter((c) => c.parent === activeParentId)
    : [];
  const square = "relative flex h-11 w-11 items-center justify-center rounded border text-primary hover:bg-muted";

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card shadow-sm">
      <div className="h-1 bg-warning" />

      {/* Main header */}
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-8 sm:py-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            aria-label="Toggle menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-muted lg:hidden"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link to="/" className="shrink-0 p-0">
            <img src={logo} alt="Vidhyum" className="h-9 w-auto sm:h-12 md:h-14" />
          </Link>
        </div>

        {/* Desktop Search */}
        <form className="mx-auto hidden max-w-2xl flex-1 md:flex" onSubmit={(e) => { e.preventDefault(); submitSearch(); }}>
          <Input
            ref={desktopInput}
            aria-label="Search"
            placeholder="Search products, brands, SKUs..."
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            className="h-11 rounded-r-none border-r-0 focus-visible:ring-0"
          />
          <Button type="submit" className="h-11 w-14 rounded-l-none" aria-label="Search">
            <Search className="h-4 w-4" />
          </Button>
        </form>

        {/* Right actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link to={user ? "/account" : "/login"} className={square} aria-label={user ? "My Account" : "Sign In"} title={user ? user.name : "Sign In"}>
            <User className="h-5 w-5" />
          </Link>
          <Link to="/wishlist" className={square} aria-label="Wishlist">
            <Heart className="h-5 w-5" />
          </Link>
          <Link to="/cart" className="flex h-11 items-center gap-2 rounded bg-warning px-3 text-sm font-bold text-foreground sm:px-4">
            <ShoppingCart className="h-5 w-5" />
            <span className="hidden sm:inline">Cart ·</span> {totalItems}
          </Link>
        </div>
      </div>

      {/* Categories nav */}
      <nav className="bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-[1600px] items-center gap-1 overflow-x-auto px-3 py-2 sm:px-8">
          {filter && (
            <button type="button" onClick={filter.onToggle} aria-expanded={filter.open} className="mr-2 flex h-10 shrink-0 items-center gap-2 rounded border border-white/70 px-4 text-sm font-semibold">
              <SlidersHorizontal className="h-4 w-4" /> Filter{filter.count > 0 && ` (${filter.count})`}
            </button>
          )}
          {topCategories.slice(0, 8).map((cat) => {
            const isActive = activeParentId === cat.id || activeSlug === cat.slug;
            const childCount = categories.filter((sub) => sub.parent === cat.id).length;
            return (
              <Link
                key={cat.id}
                to={`/category/${cat.slug}`}
                aria-current={isActive ? "page" : undefined}
                className={`shrink-0 whitespace-nowrap rounded px-3 py-2.5 text-sm ${isActive ? "bg-warning font-bold text-foreground" : "hover:bg-white/10"}`}
              >
                {cat.name}{childCount > 0 ? " ▾" : ""}
              </Link>
            );
          })}
          <div className="ml-auto flex shrink-0 gap-4 pl-4 text-sm">
            <Link to="/products" className="whitespace-nowrap hover:underline">All Products</Link>
            <Link to="/rfq" className="whitespace-nowrap hover:underline">Request Quote</Link>
            <Link to="/account" className="whitespace-nowrap hover:underline">Track Order</Link>
          </div>
        </div>
        {activeParentObj && activeSubCategories.length > 0 && (
          <div className="border-t border-white/15 bg-primary/90">
            <div className="mx-auto flex max-w-[1600px] items-center gap-2 overflow-x-auto px-3 py-1.5 sm:px-8">
              <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-white/75">
                {activeParentObj.name}:
              </span>
              <Link
                to={`/category/${activeParentObj.slug}`}
                className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${activeSlug === activeParentObj.slug ? "bg-warning font-bold text-foreground" : "bg-white/10 text-white hover:bg-white/20"}`}
              >
                All {activeParentObj.name}
              </Link>
              {activeSubCategories.map((sub) => (
                <Link
                  key={sub.id}
                  to={`/category/${sub.slug}`}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${activeSlug === sub.slug ? "bg-warning font-bold text-foreground" : "bg-white/10 text-white hover:bg-white/20"}`}
                >
                  {sub.name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </nav>

      {/* Mobile menu */}
      {mobileMenuOpen && (
        <div className="max-h-[75vh] overflow-y-auto border-t bg-card lg:hidden">
          <div className="p-4">
            <form className="mb-4 flex" onSubmit={(e) => { e.preventDefault(); submitSearch(); }}>
              <Input
                ref={mobileInput}
                aria-label="Search"
                placeholder="Search products, brands, SKUs..."
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value, true)}
                className="rounded-r-none"
              />
              <Button type="submit" className="rounded-l-none" aria-label="Search">
                <Search className="h-4 w-4" />
              </Button>
            </form>
            <div className="mb-3 flex flex-wrap gap-2 border-b pb-3">
              <Link to="/products" onClick={() => setMobileMenuOpen(false)}>
                <Button variant="outline" size="sm">All Products</Button>
              </Link>
              <Link to={user ? "/account" : "/login"} onClick={() => setMobileMenuOpen(false)}>
                <Button variant="outline" size="sm">{user ? "My Account" : "Sign In"}</Button>
              </Link>
            </div>
            <p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Categories
            </p>
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/category/${cat.slug}`}
                className="flex items-center justify-between rounded px-2 py-2 text-sm hover:bg-muted"
                onClick={() => setMobileMenuOpen(false)}
              >
                <span>{cat.name}</span>
                <span className="text-xs text-muted-foreground">{cat.count}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}