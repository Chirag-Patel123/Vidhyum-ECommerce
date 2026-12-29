import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Search,
  ShoppingCart,
  User,
  Heart,
  Menu,
  X,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCart } from "@/contexts/CartContext";
import { useAuth } from "@/contexts/AuthContext";
import { categories, useLiveProducts } from "@/data/products";
import { useState, useRef, useEffect } from "react";
import logo from "../../assets/logo.svg";
import { CmsAnnouncementBar, useCmsBanners, useCmsSiteSettings } from "@/components/cms/CmsBlocks";

export function Header({ filter }) {
  useLiveProducts();
  const cmsSettings = useCmsSiteSettings();
  const location = useLocation();
  const cmsBanners = useCmsBanners(location.pathname);
  const { totalItems } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState(() => new URLSearchParams(location.search).get("search") || "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedParents, setExpandedParents] = useState({});
  const menuRef = useRef(null);
  const filterRef = useRef(null);
  const desktopInput = useRef(null);
  const mobileInput = useRef(null);

  // Typing on another page opens the results page; keep the cursor in the box there.
  useEffect(() => {
    if (!location.state?.typing) return;
    const input = desktopInput.current;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
    if (location.state.mobile) setMenuOpen(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (menuOpen && location.state?.mobile) mobileInput.current?.focus();
  }, [menuOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  // Close filter dropdown when clicking outside
  useEffect(() => {
    if (!filter?.open) return;
    const handleOutsideFilter = (e) => {
      if (filterRef.current && !filterRef.current.contains(e.target)) {
        filter.onClose?.();
      }
    };
    document.addEventListener("mousedown", handleOutsideFilter);
    return () => document.removeEventListener("mousedown", handleOutsideFilter);
  }, [filter]);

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
    setMenuOpen(false);
  };

  const activeSlug = location.pathname.startsWith("/category/") ? location.pathname.split("/")[2] : "";
  const topCategories = categories.filter((c) => !c.parent);
  const activeCatObj = categories.find((c) => c.slug === activeSlug);
  const activeParentId = activeCatObj ? (activeCatObj.parent || activeCatObj.id) : null;
  const activeParentObj = activeParentId ? categories.find((c) => c.id === activeParentId) : null;
  const activeSubCategories = activeParentId
    ? categories.filter((c) => c.parent === activeParentId)
    : [];

  const toggleExpand = (id) =>
    setExpandedParents((prev) => ({ ...prev, [id]: !prev[id] }));

  const square = "relative flex h-11 w-11 items-center justify-center rounded border text-primary hover:bg-muted";

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card shadow-sm">
      <CmsAnnouncementBar items={cmsBanners.announcements} />
      <div className="h-1 bg-warning" />

      {/* Single clean main header */}
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-8 sm:py-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {/* Products dropdown button on left side of logo */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Toggle products menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-10 items-center gap-1.5 rounded border border-primary/20 bg-primary/5 px-3 text-sm font-semibold text-primary hover:bg-primary/10 sm:h-11 sm:px-3.5"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              <span>Products</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${menuOpen ? "rotate-180" : ""}`} />
            </button>

            {menuOpen && (
              <div className="absolute left-0 top-full z-[70] mt-2 w-72 max-w-[85vw] rounded-lg border bg-card p-2 shadow-xl">
                {/* Mobile search inside dropdown */}
                <form className="mb-2 flex md:hidden" onSubmit={(e) => { e.preventDefault(); submitSearch(); }}>
                  <Input
                    ref={mobileInput}
                    aria-label="Search"
                    placeholder="Search products, brands, SKUs..."
                    value={searchQuery}
                    onChange={(e) => handleSearch(e.target.value, true)}
                    className="h-9 rounded-r-none text-sm"
                  />
                  <Button type="submit" size="sm" className="h-9 rounded-l-none" aria-label="Search">
                    <Search className="h-4 w-4" />
                  </Button>
                </form>

                <div className="max-h-[70vh] overflow-y-auto">
                  <Link
                    to="/products"
                    onClick={() => setMenuOpen(false)}
                    className={`mb-1 flex items-center justify-between rounded-md px-3 py-2 text-sm font-semibold ${location.pathname === "/products" ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}
                  >
                    All Products
                  </Link>
                  <Link
                    to="/rfq"
                    onClick={() => setMenuOpen(false)}
                    className="mb-1 flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-muted sm:hidden"
                  >
                    <FileText className="h-4 w-4" /> Request Quote
                  </Link>

                  <div className="my-1.5 border-t" />
                  <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Categories
                  </p>

                  <div className="space-y-0.5">
                    {topCategories.map((cat) => {
                      const subs = categories.filter((c) => c.parent === cat.id);
                      const isExpanded = Boolean(expandedParents[cat.id]) || activeParentId === cat.id;
                      const isActive = activeSlug === cat.slug;
                      return (
                        <div key={cat.id}>
                          <div className="flex items-center rounded-md hover:bg-muted">
                            <Link
                              to={`/category/${cat.slug}`}
                              onClick={() => setMenuOpen(false)}
                              className={`flex flex-1 items-center justify-between px-3 py-1.5 text-sm ${isActive ? "font-semibold text-primary" : ""}`}
                            >
                              <span>{cat.name}</span>
                              {subs.length === 0 && (
                                <span className="text-xs text-muted-foreground">{cat.count}</span>
                              )}
                            </Link>
                            {subs.length > 0 && (
                              <button
                                type="button"
                                aria-label={`Toggle ${cat.name} sub-categories`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpand(cat.id);
                                }}
                                className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </div>
                          {subs.length > 0 && isExpanded && (
                            <div className="my-0.5 ml-4 space-y-0.5 border-l pl-2">
                              {subs.map((sub) => (
                                <Link
                                  key={sub.id}
                                  to={`/category/${sub.slug}`}
                                  onClick={() => setMenuOpen(false)}
                                  className={`flex items-center justify-between rounded-md px-3 py-1.5 text-sm hover:bg-muted ${activeSlug === sub.slug ? "bg-primary/5 font-semibold text-primary" : "text-muted-foreground"}`}
                                >
                                  <span>{sub.name}</span>
                                  <span className="text-xs">{sub.count}</span>
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          <Link to="/" className="shrink-0 p-0">
            <img src={cmsSettings?.header_logo_url || logo} alt="Vidhyum" className="h-9 w-auto sm:h-12 md:h-14 object-contain" />
          </Link>
        </div>

        {/* Desktop Search with merged Filter button & dropdown */}
        <div className="relative mx-auto hidden max-w-2xl flex-1 md:block" ref={filterRef}>
          <form className="flex w-full" onSubmit={(e) => { e.preventDefault(); submitSearch(); }}>
            <Input
              ref={desktopInput}
              aria-label="Search"
              placeholder="Search products, brands, SKUs..."
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              className="h-11 rounded-r-none border-r-0 focus-visible:ring-0"
            />
            {filter && (
              <button
                type="button"
                onClick={filter.onToggle}
                aria-expanded={filter.open}
                className={`inline-flex h-11 shrink-0 items-center gap-1.5 border border-l border-r-0 px-3 text-sm font-semibold transition-colors ${filter.open ? "bg-primary/10 text-primary" : "bg-card text-primary hover:bg-muted"}`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Filter{filter.count > 0 ? ` (${filter.count})` : ""}</span>
              </button>
            )}
            <Button type="submit" className="h-11 w-14 rounded-l-none" aria-label="Search">
              <Search className="h-4 w-4" />
            </Button>
          </form>

          {filter?.open && filter?.panel && (
            <div className="absolute right-0 top-full z-[70] mt-2 max-h-[75vh] w-80 max-w-[90vw] overflow-y-auto rounded-lg border bg-card p-3 shadow-xl">
              {filter.panel}
            </div>
          )}
        </div>

        {/* Right actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            to="/rfq"
            className="hidden h-11 items-center gap-1.5 rounded border border-primary/25 bg-primary/5 px-3 text-sm font-semibold text-primary hover:bg-primary/10 sm:inline-flex"
          >
            <FileText className="h-4 w-4" />
            <span>Request Quote</span>
          </Link>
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

      {/* Sub-category strip when viewing a parent or sub-category */}
      {activeParentObj && activeSubCategories.length > 0 && (
        <div className="border-t bg-muted/40">
          <div className="mx-auto flex max-w-[1600px] items-center gap-2 overflow-x-auto px-3 py-1.5 sm:px-8">
            <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {activeParentObj.name}:
            </span>
            <Link
              to={`/category/${activeParentObj.slug}`}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${activeSlug === activeParentObj.slug ? "bg-primary font-semibold text-primary-foreground" : "border bg-card hover:bg-muted"}`}
            >
              All {activeParentObj.name}
            </Link>
            {activeSubCategories.map((sub) => (
              <Link
                key={sub.id}
                to={`/category/${sub.slug}`}
                className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${activeSlug === sub.slug ? "bg-primary font-semibold text-primary-foreground" : "border bg-card hover:bg-muted"}`}
              >
                {sub.name}
              </Link>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}