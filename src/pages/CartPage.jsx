import { Link } from "react-router-dom";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { useCart } from "@/contexts/CartContext";
import { CouponBox } from "@/components/cart/CouponBox";
import { Minus, Plus, Trash2, ShoppingBag } from "lucide-react";

export default function CartPage() {
  const { items, updateQuantity, removeItem, subtotal, discountAmount, appliedCoupon, setAppliedCoupon, removeCoupon, clearCart } = useCart();
  const shipping = subtotal > 5000 ? 0 : 250;
  const total = Math.max(0, subtotal - discountAmount + shipping);

  if (items.length === 0) {
    return (
      <div className="min-h-screen">
        <Header />
        <div className="container mx-auto flex flex-col items-center justify-center px-4 py-20">
          <ShoppingBag className="mb-4 h-16 w-16 text-muted-foreground" />
          <h1 className="mb-2 text-2xl font-bold">Your cart is empty</h1>
          <p className="mb-6 text-muted-foreground">Browse our products and add items to your cart.</p>
          <Link to="/products"><Button>Continue Shopping</Button></Link>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header />
      <div className="container mx-auto px-4 py-6">
        <h1 className="mb-6 text-2xl font-bold">Shopping Cart ({items.length} items)</h1>
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4">
            {items.map(({ product, quantity }) => (
              <div key={product.id} className="flex gap-4 rounded-lg border bg-card p-4">
                <Link to={`/product/${product.id}`} className="flex h-24 w-24 flex-shrink-0 items-center justify-center rounded bg-muted p-2">
                  <img src={product.image} alt={product.name} className="h-full w-full object-contain" />
                </Link>
                <div className="flex-1">
                  <Link to={`/product/${product.id}`} className="font-medium hover:text-accent">{product.name}</Link>
                  <p className="text-sm text-muted-foreground">{product.brand}</p>
                  <p className="mt-1 font-bold">₹{product.price.toLocaleString("en-IN")}</p>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex items-center rounded border">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => updateQuantity(product.id, quantity - 1)}><Minus className="h-3 w-3" /></Button>
                      <span className="w-8 text-center text-sm">{quantity}</span>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => updateQuantity(product.id, quantity + 1)}><Plus className="h-3 w-3" /></Button>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => removeItem(product.id)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-bold">₹{(product.price * quantity).toLocaleString("en-IN")}</p>
                </div>
              </div>
            ))}
            <div className="flex justify-between">
              <Link to="/products"><Button variant="outline">Continue Shopping</Button></Link>
              <Button variant="ghost" onClick={clearCart} className="text-destructive">Clear Cart</Button>
            </div>
          </div>

          {/* Summary */}
          <div className="h-fit rounded-lg border bg-card p-6">
            <h2 className="mb-4 text-lg font-bold">Order Summary</h2>
            <div className="mb-4">
              <CouponBox
                subtotal={subtotal}
                appliedCoupon={appliedCoupon}
                onApply={setAppliedCoupon}
                onRemove={removeCoupon}
              />
            </div>
            <div className="space-y-3 border-t pt-4 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><span>₹{subtotal.toLocaleString("en-IN")}</span></div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Discount ({appliedCoupon?.code})</span>
                  <span>−₹{discountAmount.toLocaleString("en-IN")}</span>
                </div>
              )}
              <div className="flex justify-between"><span>Shipping</span><span>{shipping === 0 ? "FREE" : `₹${shipping}`}</span></div>
              {shipping > 0 && <p className="text-xs text-muted-foreground">Free shipping on orders above ₹5,000</p>}
              <div className="border-t pt-3 flex justify-between font-bold text-base">
                <span>Total</span><span>₹{total.toLocaleString("en-IN")}</span>
              </div>
            </div>
            <Link to="/checkout"><Button className="mt-6 w-full" size="lg">Proceed to Checkout</Button></Link>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}