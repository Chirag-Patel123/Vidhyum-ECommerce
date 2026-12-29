import React from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { categories, products, useLiveProducts } from "@/data/products";
import { ProductCard } from "@/components/product/ProductCard";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import {
  CmsAnnouncementBar,
  CmsHeroCarousel,
  CmsMidStrip,
  CmsPopup,
  CmsPromoSubBanners,
  useCmsBanners,
} from "@/components/cms/CmsBlocks";
import { ArrowRight, Zap, Shield, Headphones, ShieldCheck, Truck, Headset, PackageCheck } from "lucide-react";
import { motion } from "framer-motion";

const Index = () => {
  useLiveProducts();
  const cms = useCmsBanners();
  const popularProducts = products.filter(p => p.isPopular).slice(0, 8);
  const latestProducts = [...products].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 4);

  return (
    <div className="min-h-screen">
      <CmsAnnouncementBar items={cms.announcements} />
      <Header />
      <CmsHeroCarousel items={cms.heroes} />
      <CmsPromoSubBanners items={cms.subBanners} />
      <CmsPopup items={cms.popups} />

      {/* Hero */}
      <section className="bg-muted/30 py-20 relative overflow-hidden">
  <div className="container mx-auto px-4 grid lg:grid-cols-2 gap-12 items-center">
    
    {/* Left Column: Text & CTA */}
    <div className="max-w-2xl">
      <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-accent/10 px-3 py-1 text-sm font-medium text-accent">
        <Zap className="h-4 w-4" /> Modernizing Industrial Procurement
      </div>
      <h1 className="mb-6 text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl text-foreground">
        Source <span className="bg-gradient-to-r from-[hsl(180,64%,50%)] to-[hsl(258,100%,23%)] bg-clip-text text-transparent">Authentic Electrical Components</span> Faster
      </h1>
      <p className="mb-8 text-lg text-muted-foreground">
        Streamline your supply chain. We provide engineers and contractors with direct access to genuine contactors, MCBs, and switchgear from top global manufacturers.
      </p>
      <div className="flex flex-wrap gap-4">
        <Link to="/products">
          <Button size="lg" className="gap-2 bg-primary hover:bg-primary/90 text-white">
            Explore Catalog <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
        <Link to="/rfq">
          <Button size="lg" variant="outline" className="border-primary text-primary hover:bg-primary hover:text-primary-foreground">
            Request Custom Quote
          </Button>
        </Link>
      </div>
      
      {/* New Launch Trust Indicators */}
      <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-6 border-t pt-8">
        <div className="flex flex-col items-start">
          <ShieldCheck className="h-8 w-8 text-success mb-2" />
          <p className="font-bold text-foreground">100% Genuine</p>
          <p className="text-sm text-muted-foreground">Sourced from authorized channels</p>
        </div>
        <div className="flex flex-col items-start">
          <PackageCheck className="h-8 w-8 text-primary mb-2" />
          <p className="font-bold text-foreground">Ready Stock</p>
          <p className="text-sm text-muted-foreground">Fast dispatch on core items</p>
        </div>
        <div className="flex flex-col items-start">
          <Headset className="h-8 w-8 text-accent mb-2" />
          <p className="font-bold text-foreground">B2B Support</p>
          <p className="text-sm text-muted-foreground">Dedicated technical assistance</p>
        </div>
      </div>
    </div>

    {/* Right Column: Hero Image */}
    <div className="hidden lg:block relative">
      <div className="absolute inset-0 bg-primary/10 blur-3xl rounded-full"></div>
      <img 
        src="/hero.jpg" 
        alt="Premium Industrial Electrical Components" 
        className="relative z-10 w-full h-auto object-contain drop-shadow-xl"
      />
    </div>

  </div>
</section>

      {/* Categories */}
      <section className="container mx-auto px-4 py-12">
        <h2 className="mb-6 text-2xl font-bold">Shop by Category</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {categories.map(cat => (
            <Link key={cat.id} to={`/category/${cat.slug}`} className="group rounded-lg border bg-card p-4 text-center transition-colors hover:border-accent hover:shadow-sm">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                <Zap className="h-6 w-6 text-accent" />
              </div>
              <h3 className="text-sm font-medium">{cat.name}</h3>
              <p className="text-xs text-muted-foreground">{cat.count} products</p>
            </Link>
          ))}
        </div>
      </section>

      <CmsMidStrip items={cms.midStrips} />

      {/* Popular Products */}
      <section className="bg-muted/50">
        <div className="container mx-auto px-4 py-12">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-2xl font-bold">Popular Products</h2>
            <Link to="/products?sort=popular" className="text-sm text-accent hover:underline">View All →</Link>
          </div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {popularProducts.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        </div>
      </section>

      {/* Latest */}
      <section className="container mx-auto px-4 py-12">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-2xl font-bold">Latest Arrivals</h2>
          <Link to="/products?sort=latest" className="text-sm text-accent hover:underline">View All →</Link>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {latestProducts.map(p => <ProductCard key={p.id} product={p} />)}
        </div>
      </section>

      {/* Trust bar */}
      <section className="border-t bg-muted/30 py-8">
        <div className="container  mx-auto grid grid-cols-2 gap-6 px-4 md:grid-cols-4">
          {[
            { icon: Shield, title: "Genuine Products", desc: "100% authentic components" },
            { icon: Truck, title: "Fast Shipping", desc: "Pan-India delivery" },
            { icon: Headphones, title: "Expert Support", desc: "Technical assistance" },
            { icon: Zap, title: "Bulk Discounts", desc: "Volume pricing available" },
          ].map((item, i) => (
            <div key={i} className="flex items-start gap-3">
              <div className="rounded-lg bg-accent/10 p-2">
                <item.icon className="h-5 w-5 text-accent" />
              </div>
              <div>
                <h4 className="text-sm font-semibold">{item.title}</h4>
                <p className="text-xs text-muted-foreground">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Index;