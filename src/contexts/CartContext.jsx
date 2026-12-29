import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";

const CartContext = createContext(undefined);

const CART_KEY = "vidhyum-cart";
const WISHLIST_KEY = "vidhyum-wishlist";
const COUPON_KEY = "vidhyum-coupon";

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function CartProvider({ children }) {
  const { user } = useAuth();
  const scope = user?.id || user?.email || "guest";
  const cartKey = `${CART_KEY}-${scope}`;
  const wishlistKey = `${WISHLIST_KEY}-${scope}`;
  const couponKey = `${COUPON_KEY}-${scope}`;

  const [items, setItems] = useState(() => readStorage(cartKey, []));
  const [wishlist, setWishlist] = useState(() => readStorage(wishlistKey, []));
  const [appliedCoupon, setAppliedCoupon] = useState(() => readStorage(couponKey, null));
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [compareList, setCompareList] = useState([]);

  // Reload cart & wishlist whenever the logged-in account changes
  useEffect(() => {
    setItems(readStorage(cartKey, []));
    setWishlist(readStorage(wishlistKey, []));
    setAppliedCoupon(readStorage(couponKey, null));
  }, [cartKey, wishlistKey, couponKey]);

  useEffect(() => {
    try {
      if (appliedCoupon) localStorage.setItem(couponKey, JSON.stringify(appliedCoupon));
      else localStorage.removeItem(couponKey);
    } catch {
      // ignore storage quota errors
    }
  }, [couponKey, appliedCoupon]);

  useEffect(() => {
    try {
      localStorage.setItem(cartKey, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, [cartKey, items]);

  useEffect(() => {
    try {
      localStorage.setItem(wishlistKey, JSON.stringify(wishlist));
    } catch {
      // ignore storage quota errors
    }
  }, [wishlistKey, wishlist]);

  const requireAuth = useCallback((actionLabel) => {
    if (user) return true;
    toast({
      title: "Sign in required",
      description: `Please sign in to ${actionLabel}.`,
      variant: "destructive",
    });
    window.location.href = "/login";
    return false;
  }, [user]);

  const addItem = useCallback((product, quantity = 1) => {
    if (!requireAuth("add items to your cart")) return;
    const maxStock = typeof product.stockQuantity === "number" ? product.stockQuantity : Infinity;
    setItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      const nextQty = (existing ? existing.quantity : 0) + quantity;
      if (nextQty > maxStock) {
        toast({
          title: "Stock limit reached",
          description: `Only ${maxStock} unit(s) of ${product.name} available in stock.`,
          variant: "destructive",
        });
        return prev;
      }
      toast({ title: "Added to cart", description: `${product.name} added to your cart.` });
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: nextQty } : i
        );
      }
      return [...prev, { product, quantity }];
    });
  }, [requireAuth]);

  const addMultipleItems = useCallback((entries) => {
    if (!requireAuth("add items to your cart")) return;
    setItems((prev) => {
      const next = [...prev];
      const skipped = [];
      for (const { product, quantity } of entries) {
        const maxStock = typeof product.stockQuantity === "number" ? product.stockQuantity : Infinity;
        const idx = next.findIndex((i) => i.product.id === product.id);
        const existingQty = idx >= 0 ? next[idx].quantity : 0;
        const desiredQty = existingQty + quantity;
        if (desiredQty > maxStock) {
          skipped.push(`${product.name} (max ${maxStock})`);
          continue;
        }
        if (idx >= 0) {
          next[idx] = { ...next[idx], quantity: desiredQty };
        } else {
          next.push({ product, quantity });
        }
      }
      if (skipped.length > 0) {
        toast({
          title: "Stock limit reached",
          description: `Could not add full quantity for: ${skipped.join(", ")}.`,
          variant: "destructive",
        });
      }
      return next;
    });
  }, [requireAuth]);

  const removeItem = useCallback((productId) => {
    setItems((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const updateQuantity = useCallback((productId, quantity) => {
    if (quantity < 1) return;
    setItems((prev) =>
      prev.map((i) => {
        if (i.product.id !== productId) return i;
        const maxStock = typeof i.product.stockQuantity === "number" ? i.product.stockQuantity : Infinity;
        if (quantity > maxStock) {
          toast({
            title: "Stock limit reached",
            description: `Only ${maxStock} unit(s) of ${i.product.name} available in stock.`,
            variant: "destructive",
          });
          return { ...i, quantity: maxStock };
        }
        return { ...i, quantity };
      })
    );
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setAppliedCoupon(null);
  }, []);

  const removeCoupon = useCallback(() => setAppliedCoupon(null), []);

  const totalItems = items.length;
  const subtotal = items.reduce((sum, i) => sum + i.product.price * i.quantity, 0);
  const discountAmount = appliedCoupon
    ? Math.min(
        subtotal,
        appliedCoupon.discountType === "percent"
          ? (() => {
              const raw = Math.round(((subtotal * appliedCoupon.discountValue) / 100) * 100) / 100;
              return appliedCoupon.maxDiscountAmount != null ? Math.min(raw, appliedCoupon.maxDiscountAmount) : raw;
            })()
          : Number(appliedCoupon.discountValue || 0)
      )
    : 0;

  const toggleWishlist = useCallback((productId) => {
    if (!requireAuth("save items to your wishlist")) return;
    setWishlist((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  }, [requireAuth]);

  const addToRecentlyViewed = useCallback((product) => {
    setRecentlyViewed((prev) => {
      const filtered = prev.filter((p) => p.id !== product.id);
      return [product, ...filtered].slice(0, 10);
    });
  }, []);

  const toggleCompare = useCallback((productId) => {
    setCompareList((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 4) {
        toast({ title: "Compare limit", description: "You can compare up to 4 products." });
        return prev;
      }
      return [...prev, productId];
    });
  }, []);

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        addMultipleItems,
        removeItem,
        updateQuantity,
        clearCart,
        totalItems,
        subtotal,
        appliedCoupon,
        setAppliedCoupon,
        removeCoupon,
        discountAmount,
        wishlist,
        toggleWishlist,
        recentlyViewed,
        addToRecentlyViewed,
        compareList,
        toggleCompare,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
