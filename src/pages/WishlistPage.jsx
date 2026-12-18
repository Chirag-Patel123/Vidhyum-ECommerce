import { Header } from "../components/layout/Header";
import { Footer } from "../components/layout/Footer";
import { ProductCard } from "../components/product/ProductCard";
import { useCart } from "../contexts/CartContext";
import { products } from "../data/products";
import { Heart } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";

export default function WishlistPage() {
  const { wishlist } = useCart();
  const wishlistProducts = products.filter(p => wishlist.includes(p.id));

  return (
    <div className="min-h-screen">
      <Header />
      <div className="container mx-auto px-4 py-6">
        <h1 className="mb-6 text-2xl font-bold">My Wishlist</h1>
        {wishlistProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Heart className="mb-4 h-16 w-16 text-muted-foreground" />
            <p className="mb-2 text-lg font-medium">Your wishlist is empty</p>
            <p className="mb-6 text-sm text-muted-foreground">Save products you like by clicking the heart icon.</p>
            <Link to="/products"><Button>Browse Products</Button></Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {wishlistProducts.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
}