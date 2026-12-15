import { productPricing } from "@/lib/catalog/pricing";
import { cache } from "react";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { brands, categories, productImages, products } from "@/db/schema";
import { products as staticProducts, type ImageRegion } from "@/lib/catalog/products";
import {
  FALLBACK_PRODUCT_REGION,
  regionFromImageUrl,
  type StorefrontImage,
  type StorefrontProduct,
} from "@/lib/catalog/storefront-types";
import { productConditionLabel } from "@/lib/catalog/product-condition";
import { buildProductTitle, normalizeDeviceLabel, titleHasLeadingCondition } from "@/lib/catalog/product-title";
import { displayCategoryName, publicCategorySlug } from "@/lib/catalog/public-categories";

export type { StorefrontProduct } from "@/lib/catalog/storefront-types";

function staticCatalog(): StorefrontProduct[] {
  return staticProducts.map((product) => ({
    id: product.id,
    slug: product.id,
    name: buildProductTitle({
      name: product.name,
      condition: product.condition,
      includeCondition: titleHasLeadingCondition(product.name),
      detail: product.detail,
    }),
    sku: product.id.toUpperCase(),
    priceCents: Math.round(product.price * 1000),
    taxRate: 0,
    taxIncluded: false,
    detail: product.detail,
    description: "",
    price: product.price,
    previousPrice: product.previousPrice,
    condition: product.condition,
    category: displayCategoryName(product.category),
    categorySlug: publicCategorySlug(product.category),
    brand: null,
    image: product.image,
    images: [{ url: "", alt: product.name, region: product.image }],
    stock: null,
    lowStockThreshold: 0,
    featured: true,
    specifications: [],
  }));
}

function specificationsFrom(raw: string) {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    return Object.entries(parsed)
      .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[0].trim().length > 0 && entry[1].trim().length > 0)
      .map(([name, value]) => ({ name: name.trim(), value: value.trim() }));
  } catch {
    return [];
  }
}

function orderedImages(rows: { imageUrl: string; altText: string | null; sortOrder: number; isPrimary: boolean; createdAt: string }[], name: string): StorefrontImage[] {
  const sorted = [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  const primaryAt = sorted.findIndex((row) => row.isPrimary);
  const primary = primaryAt >= 0 ? sorted[primaryAt] : sorted[0];
  const ordered = primary ? [primary, ...sorted.filter((row) => row !== primary)] : [];
  return ordered.map((row) => ({
    url: row.imageUrl,
    alt: row.altText?.trim() || name,
    region: regionFromImageUrl(row.imageUrl),
  }));
}

function displayRegion(images: StorefrontImage[]): ImageRegion {
  return images.find((image) => image.region)?.region ?? FALLBACK_PRODUCT_REGION;
}

export const getStorefrontCatalog = cache(async function getStorefrontCatalog(allowDevelopmentFallback = true): Promise<StorefrontProduct[]> {
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: products.id,
        name: products.name,
        slug: products.slug,
        shortDescription: products.shortDescription,
        description: products.description,
        condition: products.condition,
        sku: products.sku,
        priceCents: products.priceCents,
        onlinePriceCents: products.onlinePriceCents,
        promotionalPriceCents: products.promotionalPriceCents,
        device: products.device,
        warranty: products.warranty,
        warrantyTimeFrame: products.warrantyTimeFrame,
        taxRate: products.taxRate,
        taxIncluded: products.taxIncluded,
        compareAtPriceCents: products.compareAtPriceCents,
        stockQuantity: products.stockQuantity,
        lowStockThreshold: products.lowStockThreshold,
        featured: products.featured,
        specificationsJson: products.specificationsJson,
        updatedAt: products.updatedAt,
        createdAt: products.createdAt,
        categoryName: categories.name,
        categorySlug: categories.slug,
        brandName: brands.name,
      })
      .from(products)
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .leftJoin(brands, eq(brands.id, products.brandId))
      .where(and(eq(products.published, true), isNull(products.archivedAt)))
      .orderBy(desc(products.featured), asc(products.name));

    const ids = rows.map((row) => row.id);
    const images = ids.length
      ? await db
          .select({
            productId: productImages.productId,
            imageUrl: productImages.imageUrl,
            altText: productImages.altText,
            sortOrder: productImages.sortOrder,
            isPrimary: productImages.isPrimary,
            createdAt: productImages.createdAt,
          })
          .from(productImages)
          .where(inArray(productImages.productId, ids))
      : [];

    return rows.map((row) => {
      const detail = row.shortDescription.trim() || row.description.trim();
      const specifications = specificationsFrom(row.specificationsJson);
      const condition = productConditionLabel(row.condition);
      const name = buildProductTitle({
        name: row.name,
        condition: row.condition,
        // Respect admin choice: only keep condition prefix when the saved title already includes it.
        includeCondition: titleHasLeadingCondition(row.name),
        detail: row.shortDescription,
        description: row.description,
        specifications,
      });
      const gallery = orderedImages(
        images.filter((image) => image.productId === row.id),
        name,
      );
      const pricing = productPricing(row);
      return {
        id: row.id,
        slug: row.slug,
        name,
        sku: row.sku,
        priceCents: pricing.priceCents,
        taxRate: row.taxRate,
        taxIncluded: row.taxIncluded,
        detail,
        description: row.description,
        // Checkout uses the same final discounted price in integer cents.
        price: pricing.priceCents / 1000,
        previousPrice: pricing.originalPriceCents == null ? undefined : pricing.originalPriceCents / 1000,
        condition,
        category: displayCategoryName(row.categoryName ?? "Other", row.categorySlug ?? ""),
        categorySlug: publicCategorySlug(row.categoryName ?? "Other", row.categorySlug ?? ""),
        brand: row.brandName,
        device: normalizeDeviceLabel(row.device),
        warranty: row.warranty,
        warrantyTimeFrame: row.warrantyTimeFrame,
        image: displayRegion(gallery),
        images: gallery.length ? gallery : [{ url: "", alt: name, region: FALLBACK_PRODUCT_REGION }],
        stock: row.stockQuantity,
        lowStockThreshold: row.lowStockThreshold,
        featured: row.featured,
        specifications,
        updatedAt: row.updatedAt || row.createdAt || undefined,
      } satisfies StorefrontProduct;
    });
  } catch (error) {
    console.error("Storefront catalog unavailable", error);
    if (allowDevelopmentFallback && process.env.NODE_ENV === "development") return staticCatalog();
    // A failed query is not an empty catalog: preserve the error for the page boundary.
    throw error;
  }
});

export async function getPublicProduct(slug: string) {
  const catalog = await getStorefrontCatalog();
  return catalog.find((product) => product.slug === slug) ?? null;
}

export async function getFeaturedStorefrontProducts() {
  // Use the full database catalog, already ordered Featured first. Never substitute samples on Home.
  return getStorefrontCatalog(false);
}
