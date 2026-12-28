import { Link } from "react-router-dom";
import { categories, useLiveProducts } from "../../data/products";
import logo from "../../assets/logo.svg";

export function Footer() {
  useLiveProducts();
  return (
    <footer className="border-t bg-white text-foreground">
      <div className="container mx-auto px-4 py-12">
        <div className="grid gap-8 md:grid-cols-4">
          
          {/* Brand & About */}
          <div>
            <img src={logo} alt="Vidhyum" className="mb-6 h-14" />
            <p className="text-sm text-muted-foreground leading-relaxed">
              India's trusted supplier of industrial electrical components for engineers, contractors, and panel builders.
            </p>
          </div>

          {/* Categories */}
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-foreground">Categories</h4>
            <div className="space-y-2">
              {categories.slice(0, 6).map(cat => (
                <Link 
                  key={cat.id} 
                  to={`/category/${cat.slug}`} 
                  className="block text-sm text-muted-foreground transition-colors hover:text-primary"
                >
                  {cat.name}
                </Link>
              ))}
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-foreground">Quick Links</h4>
            <div className="space-y-2">
              <Link to="/products" className="block text-sm text-muted-foreground transition-colors hover:text-primary">All Products</Link>
              <Link to="/rfq" className="block text-sm text-muted-foreground transition-colors hover:text-primary">Request Quote</Link>
              <Link to="/cart" className="block text-sm text-muted-foreground transition-colors hover:text-primary">Shopping Cart</Link>
              <Link to="/account" className="block text-sm text-muted-foreground transition-colors hover:text-primary">My Account</Link>
            </div>
          </div>

          {/* Contact Info */}
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-foreground">Contact</h4>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>anuj@vidhyum.com</p>
              <p>+91 98209 15065</p>
              <p>Mon-Sat: 9:00 AM - 6:00 PM</p>
            </div>
          </div>

        </div>

        {/* Copyright */}
        <div className="mt-8 border-t pt-6 text-center text-sm text-muted-foreground">
          © {new Date().getFullYear()} Vidhyum. All rights reserved.
        </div>
      </div>
    </footer>
  );
}