import { FALLBACK_PRODUCT_REGION, regionFromImageUrl, stockLimit, type StorefrontImage, type StorefrontProduct } from "@/lib/catalog/storefront-types";

export const CART_STORAGE_KEY = "touchtel-cart-v1";

export interface CartItem {
  id: string;
  slug: string;
  name: string;
  sku: string;
  priceCents: number;
  originalPriceCents?: number | null;
  taxRate?: number;
  taxIncluded?: boolean;
  imageUrl: string;
  quantity: number;
  stockQuantity: number;
}

export function formatCents(cents: number) {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  }).format(cents / 1000);
}

export function primaryImageUrl(product: StorefrontProduct) {
  const image = product.images[0];
  if (image?.url) return image.url;
  const region = image?.region ?? product.image ?? FALLBACK_PRODUCT_REGION;
  return `/assets/home-reference.png?x=${region[0]}&y=${region[1]}&w=${region[2]}&h=${region[3]}`;
}

export function cartImage(item: Pick<CartItem, "imageUrl" | "name">): StorefrontImage {
  const region = regionFromImageUrl(item.imageUrl);
  if (region || !item.imageUrl) return { url: item.imageUrl, alt: item.name, region: region ?? FALLBACK_PRODUCT_REGION };
  return { url: item.imageUrl, alt: item.name, region: null };
}

export function toCartItem(product: StorefrontProduct, quantity: number): CartItem {
  const stockQuantity = stockLimit(product);
  const safeQuantity = Math.max(1, Math.floor(quantity) || 1);
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    sku: product.sku,
    priceCents: product.priceCents,
    originalPriceCents: product.previousPrice != null && product.previousPrice > product.price ? Math.round(product.previousPrice * 1000) : null,
    taxRate: product.taxRate,
    taxIncluded: product.taxIncluded,
    imageUrl: primaryImageUrl(product),
    quantity: stockQuantity > 0 ? Math.min(safeQuantity, stockQuantity) : safeQuantity,
    stockQuantity,
  };
}

function whole(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<CartItem>;
  return typeof item.id === "string" && item.id.length > 0 && item.id.length <= 80
    && typeof item.slug === "string"
    && typeof item.name === "string" && item.name.length > 0
    && typeof item.sku === "string"
    && whole(item.priceCents)
    && typeof item.imageUrl === "string"
    && typeof item.quantity === "number" && item.quantity >= 1
    && whole(item.stockQuantity);
}

export function reconcileCart(items: CartItem[], catalog: StorefrontProduct[]) {
  return items.map((item) => {
    const product = catalog.find((entry) => entry.id === item.id || entry.slug === item.slug || entry.id === item.slug);
    if (!product) return { ...item, stockQuantity: 0 };
    return toCartItem(product, item.quantity);
  });
}

export function readCart(raw: unknown, catalog: StorefrontProduct[]): CartItem[] {
  if (Array.isArray(raw)) return reconcileCart(raw.filter(isCartItem), catalog);
  if (!raw || typeof raw !== "object") return [];
  const migrated: CartItem[] = [];
  for (const [key, quantity] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity < 1) continue;
    const product = catalog.find((entry) => entry.id === key || entry.slug === key);
    if (!product || stockLimit(product) <= 0) continue;
    migrated.push(toCartItem(product, quantity));
  }
  return migrated;
}
