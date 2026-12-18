import { useParams, Link } from "react-router-dom";
import { useState, useEffect } from "react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { ProductCard } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getProductById, products } from "@/data/products";
import { ImageMagnifier } from "@/components/product/ImageMagnifier";
import { useCart } from "@/contexts/CartContext";
import { ShoppingCart, Heart, Star, Download, Minus, Plus, Truck, Shield, FileText } from "lucide-react";

export default function ProductDetail() {
  const { id } = useParams();
  const product = getProductById(id || "");
  const { addItem, wishlist, toggleWishlist, addToRecentlyViewed } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [selectedImage, setSelectedImage] = useState(0);

  useEffect(() => {
    if (product) addToRecentlyViewed(product);
  }, [product, addToRecentlyViewed]);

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
              <div className="flex">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className={`h-4 w-4 ${i < Math.floor(product.rating) ? "fill-warning text-warning" : "text-muted"}`} />
                ))}
              </div>
              <span className="text-sm text-muted-foreground">{product.rating.toFixed(1)} ({product.reviewCount} reviews)</span>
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
            <div className="mb-4">
              <Badge variant={product.inStock ? "default" : "destructive"} className={product.inStock ? "bg-success" : ""}>
                {product.inStock ? `In Stock (${product.stockQuantity} available)` : "Out of Stock"}
              </Badge>
            </div>

            {/* Quantity */}
            <div className="mb-4 flex items-center gap-3">
              <span className="text-sm font-medium">Quantity:</span>
              <div className="flex items-center rounded-md border">
                <Button variant="ghost" size="icon" onClick={() => setQuantity(q => Math.max(1, q - 1))}><Minus className="h-4 w-4" /></Button>
                <span className="w-12 text-center text-sm">{quantity}</span>
                <Button variant="ghost" size="icon" onClick={() => setQuantity(q => q + 1)}><Plus className="h-4 w-4" /></Button>
              </div>
            </div>

            {/* Actions */}
            <div className="mb-6 flex flex-wrap gap-3">
              <Button variant="cart" size="lg" disabled={!product.inStock} onClick={() => addItem(product, quantity)}>
                <ShoppingCart className="h-4 w-4" /> Add to Cart
              </Button>
              <Link to="/checkout">
                <Button size="lg" disabled={!product.inStock} onClick={() => addItem(product, quantity)}>
                  Buy Now
                </Button>
              </Link>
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
                  {Object.entries(product.specs).map(([key, val], i) => (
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
            <Button variant="outline" asChild>
              <a href={product.datasheetUrl}><Download className="mr-2 h-4 w-4" /> Download Datasheet (PDF)</a>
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