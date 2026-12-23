import { useSearchParams } from "react-router-dom";
import { ProductListing } from "@/components/product/ProductListing";
import { products, searchProducts, useLiveProducts } from "@/data/products";

export default function ProductCatalog() {
  useLiveProducts();
  const [searchParams] = useSearchParams();
  const searchQuery = searchParams.get("search") || "";
  const list = searchQuery ? searchProducts(searchQuery.trim()) : products;

  return (
    <ProductListing
      products={list}
      title={searchQuery ? `Results for "${searchQuery}"` : "All Products"}
      searchQuery={searchQuery}
      initialSort={searchParams.get("sort")}
    />
  );
}