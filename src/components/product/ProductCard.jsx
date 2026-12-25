import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ShoppingCart, Heart, Star, GitCompare } from "lucide-react";
import { useCart } from "@/contexts/CartContext";

export function ProductCard({ product }) {
  const { addItem, wishlist, toggleWishlist, toggleCompare, compareList } = useCart();
  const isWishlisted = wishlist.includes(product.id);
  const isComparing = compareList.includes(product.id);

  return (
    <Card className="group relative overflow-hidden rounded-md transition-shadow hover:shadow-md">
      {/* Quick actions */}
      <div className="absolute right-2 top-2 z-10 flex flex-col gap-1 ">
        <button onClick={() => toggleWishlist(product.id)} className={`rounded border p-2 ${isWishlisted ? "bg-destructive text-destructive-foreground" : "bg-card"}`}>
          <Heart className="h-4 w-4" fill={isWishlisted ? "currentColor" : "none"} />
        </button>
        {/* Compare button hidden until /compare page is implemented
        <button onClick={() => toggleCompare(product.id)} className={`rounded-full p-1.5 shadow-sm ${isComparing ? "bg-accent text-accent-foreground" : "bg-card"}`}>
          <GitCompare className="h-3.5 w-3.5" />
        </button>
        */}
      </div>

      {product.originalPrice && (
        <Badge variant="destructive" className="absolute left-2 top-2 z-10 text-[10px]">
          {Math.round((1 - product.price / product.originalPrice) * 100)}% OFF
        </Badge>
      )}

      <Link to={`/product/${product.id}`}>
        <div className="flex aspect-square items-center justify-center bg-white p-4">
          <img src={product.image} alt={product.name} className="h-full w-full object-contain transition-transform group-hover:scale-105" />
        </div>
      </Link>

      <CardContent className="p-3">
        <p className="mb-1 text-xs text-muted-foreground">{product.brand}</p>
        <Link to={`/product/${product.id}`}>
          <h3 className="mb-1 line-clamp-2 text-sm font-medium leading-tight hover:text-accent">{product.name}</h3>
        </Link>

        {/* Rating */}
        <div className="mb-2 flex items-center gap-1">
          {product.reviewCount > 0 ? (
            <>
              <div className="flex">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className={`h-3 w-3 ${i < Math.floor(product.rating) ? "fill-warning text-warning" : "text-muted"}`} />
                ))}
              </div>
              <span className="text-xs text-muted-foreground">{product.reviewCount} reviews</span>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">No reviews yet</span>
          )}
        </div>

        {/* Specs preview */}
        <div className="mb-2 flex flex-wrap gap-1">
          {Object.entries(product.specs).slice(0, 2).map(([k, v]) => (
            <span key={k} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{v}</span>
          ))}
        </div>

        {/* Price */}
        <div className="mb-2">
          <span className="text-lg font-bold">₹{product.price.toLocaleString("en-IN")}</span>
          {product.originalPrice && (
            <span className="ml-2 text-xs text-muted-foreground line-through">₹{product.originalPrice.toLocaleString("en-IN")}</span>
          )}
        </div>

        {/* Stock */}
        <p className={`mb-2 text-xs font-medium ${product.inStock ? "text-success" : "text-destructive"}`}>
          {product.inStock ? `In Stock (${product.stockQuantity})` : "Out of Stock"}
        </p>

        <Button variant="cart" size="sm" className="w-full" disabled={!product.inStock} onClick={() => addItem(product)}>
          <ShoppingCart className="h-3.5 w-3.5" /> Add to Cart
        </Button>
      </CardContent>
    </Card>
  );
}