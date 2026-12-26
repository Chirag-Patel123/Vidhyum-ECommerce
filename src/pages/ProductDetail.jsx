import { useParams, Link } from "react-router-dom";
import { useState, useEffect } from "react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { ProductCard } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getProductById, products } from "@/data/products";
import { ImageMagnifier } from "@/components/product/ImageMagnifier";
import { VariantSelector } from "@/components/product/VariantSelector";
import { useCart } from "@/contexts/CartContext";
import { ShoppingCart, Heart, Star, Download, Minus, Plus, Truck, Shield, FileText } from "lucide-react";

export default function ProductDetail() {
  const { id } = useParams();
  const product = getProductById(id || "");
  const { addItem, wishlist, toggleWishlist, addToRecentlyViewed } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [selectedImage, setSelectedImage] = useState(0);

  const maxAvailable = product ? Math.max(0, Number(product.stockQuantity ?? 0)) : 0;
  const isAvailable = Boolean(product?.inStock) && maxAvailable > 0;

  useEffect(() => {
    if (product) {
      addToRecentlyViewed(product);
      setQuantity((q) => (maxAvailable > 0 ? Math.min(Math.max(1, q), maxAvailable) : 1));
    }
  }, [product, maxAvailable, addToRecentlyViewed]);

  if (!product) return (
    <div className="min-h-screen">
      <Header />
      <div className="container mx-auto flex flex-col items-center justify-center px-4 py-20">
        <h1 className="text-2xl font-bold">Product Not Found</h1>
        <Link to="/products"><Button className="mt-4">Browse Products</Button></Link>
      </div>
      <Footer />
    </div>
  );

  const related = products.filter(p => p.category === product.category && p.id !== product.id).slice(0, 4);
  const frequentlyBought = products.filter(p => p.category !== product.category).slice(0, 3);
  const isWishlisted = wishlist.includes(product.id);

  return (
    <div className="min-h-screen">
      <Header />
      <div className="container mx-auto px-4 py-6">
        {/* Breadcrumb */}
        <div className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Link to="/" className="hover:text-foreground">Home</Link>
          <span>/</span>
          <Link to={`/category/${product.category}`} className="hover:text-foreground capitalize">{product.category.replace(/-/g, " ")}</Link>
          <span>/</span>
          <span className="text-foreground">{product.name}</span>
        </div>

        <div className="grid gap-8 lg:grid-cols-2">
          {/* Images */}
          <div>
            <div className="mb-3 w-full h-[360px] sm:h-[400px] lg:h-[440px] border bg-white ">
              <ImageMagnifier src={product.images[selectedImage]} alt={product.name} />
            </div>
            
            {/* The Thumbnails underneath */}
            <div className="flex gap-2">
              {product.images.map((img, i) => (
                <button 
                  key={i} 
                  onClick={() => setSelectedImage(i)} 
                  className={`flex h-16 w-16 sm:h-18 sm:w-18 items-center justify-center rounded-md border bg-white p-2 transition-all ${selectedImage === i ? "border-primary ring-1 ring-primary" : "hover:border-primary/50"}`}
                >
                  <img src={img} alt="" className="h-full w-full object-contain" />
                </button>
              ))}
            </div>
          </div>

          {/* Info */}
          <div>
            <p className="mb-1 text-sm text-muted-foreground">{product.brand}</p>
            <h1 className="mb-2 text-2xl font-bold">{product.name}</h1>
            <p className="mb-2 text-xs text-muted-foreground">SKU: {product.sku}</p>

            {/* Rating */}
            <div className="mb-4 flex items-center gap-2">
              {product.reviewCount > 0 ? (
                <>
                  <div className="flex">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className={`h-4 w-4 ${i < Math.floor(product.rating) ? "fill-warning text-warning" : "text-muted"}`} />
                    ))}
                  </div>
                  <span className="text-sm text-muted-foreground">{product.rating.toFixed(1)} ({product.reviewCount} reviews)</span>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">No reviews yet</span>
              )}
            </div>

            {/* Price */}
            <div className="mb-4">
              <span className="text-3xl font-bold">₹{product.price.toLocaleString("en-IN")}</span>
              {product.originalPrice && (
                <>
                  <span className="ml-3 text-lg text-muted-foreground line-through">₹{product.originalPrice.toLocaleString("en-IN")}</span>
                  <Badge variant="destructive" className="ml-2">{Math.round((1 - product.price / product.originalPrice) * 100)}% OFF</Badge>
                </>
              )}
              <p className="mt-1 text-xs text-muted-foreground">Inclusive of all taxes</p>
            </div>

            {/* Stock */}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge variant={isAvailable ? "default" : "destructive"} className={isAvailable ? "bg-success" : ""}>
                {isAvailable ? "In Stock" : "Out of Stock"}
              </Badge>
              {isAvailable && (
                <span className="text-sm text-muted-foreground">
                  Available: {maxAvailable} {maxAvailable === 1 ? "piece" : "pieces"}
                </span>
              )}
            </div>

            <VariantSelector product={product} products={products} />

            {/* Quantity */}
            <div className="mb-4 flex flex-wrap items-center gap-4">
              <span className="text-sm font-medium">Quantity:</span>
              <div className="flex items-center rounded-md border">
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={!isAvailable || quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-4 w-4" />
                </Button>
                <span className="w-12 text-center text-sm font-medium">{isAvailable ? quantity : 0}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={!isAvailable || quantity >= maxAvailable}
                  onClick={() => setQuantity((q) => Math.min(maxAvailable, q + 1))}
                  aria-label="Increase quantity"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {isAvailable && (
                <span className="text-sm font-medium">
                  Total: ₹{(Number(product.price || 0) * quantity).toLocaleString("en-IN")}
                </span>
              )}
            </div>

            {/* Actions */}
            <div className="mb-6 flex flex-wrap gap-3">
              <Button variant="cart" size="lg" disabled={!isAvailable} onClick={() => addItem(product, Math.min(quantity, maxAvailable))}>
                <ShoppingCart className="h-4 w-4" /> Add to Cart
              </Button>
              {isAvailable ? (
                <Link to="/checkout">
                  <Button size="lg" onClick={() => addItem(product, Math.min(quantity, maxAvailable))}>
                    Buy Now
                  </Button>
                </Link>
              ) : (
                <Button size="lg" disabled>
                  Buy Now
                </Button>
              )}
              <Button variant="outline" size="lg" onClick={() => toggleWishlist(product.id)}>
                <Heart className="h-4 w-4" fill={isWishlisted ? "currentColor" : "none"} />
              </Button>
            </div>

            <Link to="/rfq">
              <Button variant="outline" className="mb-6 w-full"><FileText className="h-4 w-4 mr-2" /> Request Bulk Quote</Button>
            </Link>

            {/* Trust */}
            <div className="grid grid-cols-3 gap-3 rounded-lg border p-4">
              {[
                { icon: Truck, label: "Free shipping on ₹5000+" },
                { icon: Shield, label: "Genuine products" },
                { icon: Download, label: "Datasheet available" },
              ].map((item, i) => (
                <div key={i} className="flex flex-col items-center gap-1 text-center">
                  <item.icon className="h-5 w-5 text-accent" />
                  <span className="text-[10px] text-muted-foreground">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Tabs section */}
        <div className="mt-12 space-y-8">
          {/* Specs */}
          <div>
            <h2 className="mb-4 text-xl font-bold">Technical Specifications</h2>
            <div className="overflow-hidden rounded-lg border">
              <table className="w-full">
                <tbody>
                  {Object.entries({ ...product.specs, ...product.attributes }).map(([key, val], i) => (
                    <tr key={key} className={i % 2 === 0 ? "bg-muted/50" : ""}>
                      <td className="px-4 py-2.5 text-sm font-medium capitalize">{key.replace(/([A-Z])/g, " $1").trim()}</td>
                      <td className="px-4 py-2.5 text-sm">{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Description */}
          <div>
            <h2 className="mb-4 text-xl font-bold">Description</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">{product.description}</p>
          </div>

          {/* Applications */}
          <div>
            <h2 className="mb-4 text-xl font-bold">Applications</h2>
            <div className="flex flex-wrap gap-2">
              {product.applications.map(app => <Badge key={app} variant="secondary">{app}</Badge>)}
            </div>
          </div>

          {/* Datasheet */}
          <div>
            <Button
              variant="outline"
              onClick={() => {
                if (product.datasheetUrl && product.datasheetUrl !== "#") {
                  window.open(product.datasheetUrl, "_blank", "noopener,noreferrer");
                  return;
                }
                const specRows = Object.entries(product.specs || {})
                  .map(([k, v]) => `<tr><th style="text-align:left;padding:8px 12px;border:1px solid #e2e8f0;background:#f8fafc;width:38%">${k}</th><td style="padding:8px 12px;border:1px solid #e2e8f0">${v}</td></tr>`)
                  .join("");
                const w = window.open("", "_blank", "width=820,height=900");
                if (!w) return;
                w.document.write(`<!doctype html><html><head><title>${product.sku} Datasheet</title></head><body style="font-family:Arial,sans-serif;padding:32px;color:#0f172a;max-width:760px;margin:0 auto">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:14px;margin-bottom:20px">
                    <div><h1 style="margin:0;font-size:22px">${product.name}</h1><p style="margin:6px 0 0;color:#475569;font-size:13px">SKU: <strong>${product.sku}</strong> · Brand: <strong>${product.brand}</strong></p></div>
                    <div style="text-align:right"><div style="font-weight:700;font-size:16px">Vidhyum</div><div style="font-size:12px;color:#64748b">Product Datasheet</div></div>
                  </div>
                  <p style="font-size:14px;line-height:1.6;margin:0 0 18px">${product.description || ""}</p>
                  <p style="font-size:16px;margin:0 0 22px"><strong>Price:</strong> ₹${Number(product.price || 0).toLocaleString("en-IN")}${product.originalPrice ? ` <span style="color:#94a3b8;text-decoration:line-through;font-size:13px">₹${Number(product.originalPrice).toLocaleString("en-IN")}</span>` : ""}</p>
                  <h2 style="font-size:16px;margin:0 0 10px">Technical Specifications</h2>
                  <table style="width:100%;border-collapse:collapse;font-size:13px">${specRows || `<tr><td style="padding:10px;border:1px solid #e2e8f0;color:#64748b">No specifications listed.</td></tr>`}</table>
                  <script>setTimeout(()=>window.print(),300);</script>
                </body></html>`);
                w.document.close();
              }}
            >
              <Download className="mr-2 h-4 w-4" /> Download Datasheet (PDF)
            </Button>
          </div>

          {/* Frequently bought together */}
          {frequentlyBought.length > 0 && (
            <div>
              <h2 className="mb-4 text-xl font-bold">Frequently Bought Together</h2>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                {frequentlyBought.map(p => <ProductCard key={p.id} product={p} />)}
              </div>
            </div>
          )}

          {/* Related */}
          {related.length > 0 && (
            <div>
              <h2 className="mb-4 text-xl font-bold">Related Products</h2>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {related.map(p => <ProductCard key={p.id} product={p} />)}
              </div>
            </div>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
}