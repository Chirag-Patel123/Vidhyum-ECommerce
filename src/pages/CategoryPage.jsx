import { useParams } from "react-router-dom";
import { ProductListing } from "@/components/product/ProductListing";
import { products, categories, useLiveProducts } from "@/data/products";

export default function CategoryPage() {
  useLiveProducts();
  const { slug } = useParams();
  const category = categories.find((c) => c.slug === slug);

  // key: opening another category starts with fresh filters.
  return <ProductListing key={slug} products={products} title={category?.name || "Category"} initialCategory={slug} />;
}