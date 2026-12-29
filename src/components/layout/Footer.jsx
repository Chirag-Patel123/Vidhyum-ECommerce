import { Link } from "react-router-dom";
import { categories, useLiveProducts } from "../../data/products";
import { useCmsSiteSettings } from "../cms/CmsBlocks";
import logo from "../../assets/logo.svg";

const DEFAULT_LINKS = [
  { label: "All Products", href: "/products" },
  { label: "Request Quote", href: "/rfq" },
  { label: "Shopping Cart", href: "/cart" },
  { label: "My Account", href: "/account" },
];

export function Footer() {
  useLiveProducts();
  const cms = useCmsSiteSettings();
  const footerLogo = cms?.footer_logo_url || logo;
  const description =
    cms?.footer_description ||
    "India's trusted supplier of industrial electrical components for engineers, contractors, and panel builders.";
  const catLimit = Number(cms?.footer_categories_limit || 6);
  const quickLinks =
    Array.isArray(cms?.quick_links) && cms.quick_links.length > 0
      ? cms.quick_links
      : DEFAULT_LINKS;
  const email = cms?.contact_email || "anuj@vidhyum.com";
  const phone = cms?.contact_phone || "+91 98209 15065";
  const hours = cms?.contact_hours || "Mon-Sat: 9:00 AM - 6:00 PM";
  const copyright = cms?.copyright_text || `© ${new Date().getFullYear()} Vidhyum. All rights reserved.`;

  return (
    <footer className="border-t bg-white text-foreground">
      <div className="container mx-auto px-4 py-12">
        <div className="grid gap-8 md:grid-cols-4">
          
          {/* Brand & About */}
          <div>
            <img src={footerLogo} alt="Vidhyum" className="mb-6 h-14 object-contain" />
            <p className="text-sm text-muted-foreground leading-relaxed">
              {description}
            </p>
          </div>

          {/* Categories */}
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-foreground">Categories</h4>
            <div className="space-y-2">
              {categories.slice(0, catLimit).map(cat => (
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
              {quickLinks.map((link, idx) => (
                <Link
                  key={`${link.href}-${idx}`}
                  to={link.href}
                  className="block text-sm text-muted-foreground transition-colors hover:text-primary"
                >
                  {link.label}
                </Link>
              ))}
              {!quickLinks.some((l) => l.href === "/returns-policy") && (
                <Link
                  to="/returns-policy"
                  className="block text-sm text-muted-foreground transition-colors hover:text-primary"
                >
                  Return & Refund Policy
                </Link>
              )}
            </div>
          </div>

          {/* Contact Info */}
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-foreground">Contact</h4>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>{email}</p>
              <p>{phone}</p>
              <p>{hours}</p>
            </div>
          </div>

        </div>

        {/* Copyright */}
        <div className="mt-8 border-t pt-6 text-center text-sm text-muted-foreground">
          {copyright}
        </div>
      </div>
    </footer>
  );
}