import { Link, useNavigate } from "react-router-dom";
import { Search, ShoppingCart, User, Heart, Menu, X, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useCart } from "@/contexts/CartContext";
import { useAuth } from "@/contexts/AuthContext";
import { categories, searchProducts } from "@/data/products";
import { useState, useRef, useEffect } from "react";
import logo from "../../assets/logo.svg";

export function Header() {
  const { totalItems } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSearch = (q) => {
    setSearchQuery(q);
    if (q.length > 1) {
      const results = searchProducts(q).slice(0, 6);
      setSuggestions(results.map((r) => r.name));
      setShowSuggestions(true);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  const submitSearch = (q) => {
    const query = q || searchQuery;
    if (query.trim()) {
      navigate(`/products?search=${encodeURIComponent(query.trim())}`);
      setShowSuggestions(false);
      setMobileMenuOpen(false);
      setSearchQuery("");
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card shadow-sm">
      {/* Top bar */}
      <div className="bg-primary">
        <div className="container mx-auto flex min-h-9 items-center justify-between gap-2 px-3 py-1.5 text-xs text-primary-foreground sm:px-4 sm:text-sm">
          <span className="hidden truncate md:inline">
            India's Trusted Industrial Electrical Components Supplier
          </span>
          <div className="ml-auto flex items-center gap-3 sm:gap-4">
            <Link to="/rfq" className="whitespace-nowrap hover:underline">
              Request Quote
            </Link>
            <Link to={user ? "/account" : "/login"} className="whitespace-nowrap hover:underline">
              {user ? "My Account" : "Sign In"}
            </Link>
          </div>
        </div>
      </div>

      {/* Main header */}
      <div className="container mx-auto flex items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-4 sm:py-3">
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
        <div ref={searchRef} className="relative hidden max-w-2xl flex-1 md:block">
          <div className="flex">
            <Input
              placeholder="Search products, brands, SKUs..."
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitSearch()}
              className="rounded-r-none border-r-0 focus-visible:ring-0"
            />
            <Button onClick={() => submitSearch()} className="rounded-l-none" size="default" aria-label="Search">
              <Search className="h-4 w-4" />
            </Button>
          </div>
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full z-50 mt-1 rounded-md border bg-card shadow-lg">
              {suggestions.map((s, i) => (
                <button
                  key={i}
                  className="w-full px-4 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    setSearchQuery(s);
                    submitSearch(s);
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right actions */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link to="/wishlist" aria-label="Wishlist">
            <Button variant="ghost" size="icon" className="h-9 w-9 sm:h-10 sm:w-10">
              <Heart className="h-5 w-5" />
            </Button>
          </Link>
          <Link to="/cart" className="relative" aria-label="Cart">
            <Button variant="ghost" size="icon" className="h-9 w-9 sm:h-10 sm:w-10">
              <ShoppingCart className="h-5 w-5" />
              {totalItems > 0 && (
                <Badge className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full p-0 text-[10px]">
                  {totalItems}
                </Badge>
              )}
            </Button>
          </Link>
          <div className="flex items-center gap-1.5">
            {user && (
              <span className="hidden text-xs font-medium text-muted-foreground lg:inline">
                Hi, {user.name}
                {user.role && user.role !== "buyer" && (
                  <span className="ml-1.5 rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                    {user.roleLabel || user.role}
                  </span>
                )}
              </span>
            )}
            <Link to={user ? "/account" : "/login"} aria-label={user ? "My Account" : "Sign In"}>
              <Button variant="ghost" size="icon" className="h-9 w-9 sm:h-10 sm:w-10">
                <User className="h-5 w-5" />
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Categories nav */}
      <nav className="border-t bg-card">
        <div className="container mx-auto hidden items-center gap-1 px-4 lg:flex">
          <div
            className="relative"
            onMouseEnter={() => setShowCategories(true)}
            onMouseLeave={() => setShowCategories(false)}
          >
            <button className="flex items-center gap-1 px-4 py-2.5 text-sm font-medium hover:bg-muted">
              <Menu className="h-4 w-4" /> All Categories <ChevronDown className="h-3 w-3" />
            </button>
            {showCategories && (
              <div className="absolute left-0 top-full z-50 w-56 rounded-b-md border bg-card shadow-lg">
                {categories.map((cat) => (
                  <Link
                    key={cat.id}
                    to={`/category/${cat.slug}`}
                    className="flex items-center justify-between px-4 py-2 text-sm hover:bg-muted"
                    onClick={() => setShowCategories(false)}
                  >
                    <span>{cat.name}</span>
                    <span className="text-xs text-muted-foreground">{cat.count}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          {categories.slice(0, 8).map((cat) => (
            <Link
              key={cat.id}
              to={`/category/${cat.slug}`}
              className="whitespace-nowrap px-3 py-2.5 text-sm hover:bg-muted"
            >
              {cat.name}
            </Link>
          ))}
        </div>
      </nav>

      {/* Mobile menu */}
      {mobileMenuOpen && (
        <div className="max-h-[75vh] overflow-y-auto border-t bg-card lg:hidden">
          <div className="p-4">
            <div className="mb-4 flex">
              <Input
                placeholder="Search products, brands, SKUs..."
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitSearch()}
                className="rounded-r-none"
              />
              <Button onClick={() => submitSearch()} className="rounded-l-none" aria-label="Search">
                <Search className="h-4 w-4" />
              </Button>
            </div>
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
