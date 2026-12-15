import type { ImageRegion, ProductCondition } from "@/lib/catalog/products";

export interface StorefrontImage {
  url: string;
  alt: string;
  region: ImageRegion | null;
}

export interface StorefrontProduct {
  id: string;
  slug: string;
  name: string;
  sku: string;
  priceCents: number;
  taxRate: number;
  taxIncluded: boolean;
  detail: string;
  description: string;
  price: number;
  previousPrice?: number;
  condition: ProductCondition;
  category: string;
  categorySlug: string | null;
  brand: string | null;
  device?: string | null;
  warranty?: string | null;
  warrantyTimeFrame?: string | null;
  image: ImageRegion;
  images: StorefrontImage[];
  stock: number | null;
  lowStockThreshold: number;
  featured: boolean;
  specifications: { name: string; value: string }[];
  /** ISO timestamp from the catalog DB; used for sitemap lastmod. */
  updatedAt?: string;
}

export const FALLBACK_PRODUCT_REGION: ImageRegion = [51, 1000, 99, 116];

export function regionFromImageUrl(url: string | null | undefined): ImageRegion | null {
  if (!url || !url.includes("home-reference.png")) return null;
  const query = url.split("?")[1] ?? "";
  const params = new URLSearchParams(query);
  const values = ["x", "y", "w", "h"].map((key) => Number(params.get(key)));
  if (values.some((value) => !Number.isFinite(value))) return null;
  return values as unknown as ImageRegion;
}

export function availabilityLabel(product: Pick<StorefrontProduct, "stock" | "lowStockThreshold">) {
  if (product.stock == null) return "Contact to confirm";
  if (product.stock <= 0) return "Out of Stock";
  return "In Stock";
}

export function stockLimit(product: Pick<StorefrontProduct, "stock">) {
  if (product.stock == null) return 99;
  return Math.max(0, product.stock);
}

export function warrantyLabel(product: Pick<StorefrontProduct, 'warranty' | 'warrantyTimeFrame'>) {
  return [product.warranty, product.warrantyTimeFrame].filter(Boolean).join(' · ');
}
