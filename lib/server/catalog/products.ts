import {sanitizeDescription} from '@/lib/catalog/description';
import { productDiscount } from '@/lib/server/catalog/product-discounts';
import {productBulkChanges} from '@/lib/catalog/product-bulk';
import { parseProductAdminMetadata } from '@/lib/server/catalog/product-admin-fields';
import { parseTaxRate } from '@/lib/catalog/tax';
import { defaultTaxRate } from '@/lib/server/catalog/settings';
import { and, asc, desc, eq, gte, isNull, lt, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { brands, categories, inventoryAdjustments, productConditions, productImages, products, type ProductCondition } from "@/db/schema";
import { CatalogError } from "@/lib/server/catalog/errors";
import { applyProductImages } from "@/lib/server/catalog/images";
import {
  centsToInput,
  cleanText,
  flagValue,
  formatCents,
  likeColumn,
  likePattern,
  optionalCents,
  parseDollarsToCents,
  parseSpecifications,
  parseWholeNumber,
  allocateUniqueSlug,
  slugify,
} from "@/lib/server/catalog/text";
import { buildProductTitle, normalizeAppleCasing } from "@/lib/catalog/product-title";

export { centsToInput, formatCents };

function now() {
  return new Date().toISOString();
}

export type ProductFilters = {
  q?: string;
  categoryId?: string;
  brandId?: string;
  published?: string;
  status?: string;
  startIso?: string | null;
  endIso?: string | null;
};

export function stockStatus(quantity: number, threshold: number) {
  if (quantity <= 0) return "Out of Stock";
  if (quantity <= threshold) return "Low Stock";
  return "In Stock";
}

const primaryImageUrl = sql<string | null>`(
  select ${productImages.imageUrl}
  from ${productImages}
  where ${productImages.productId} = ${products.id} and ${productImages.isPrimary} = 1
  order by ${productImages.sortOrder} asc
  limit 1
)`.as("primary_image_url");

export async function listProducts(filters: ProductFilters) {
  const conditions = [isNull(products.archivedAt)];
  const query = filters.q?.trim() ?? "";
  if (query) {
    const pattern = likePattern(query);
    conditions.push(sql`(
      ${likeColumn(products.name, pattern)}
      OR ${likeColumn(products.sku, pattern)}
      OR ${likeColumn(products.slug, pattern)}
    )`);
  }
  if (filters.categoryId) conditions.push(eq(products.categoryId, filters.categoryId));
  if (filters.brandId) conditions.push(eq(products.brandId, filters.brandId));
  if (filters.published === "published") conditions.push(eq(products.published, true));
  if (filters.published === "unpublished") conditions.push(eq(products.published, false));
  if (filters.status === "out") conditions.push(eq(products.stockQuantity, 0));
  if (filters.status === "low") {
    conditions.push(sql`${products.stockQuantity} > 0 and ${products.stockQuantity} <= ${products.lowStockThreshold}`);
  }
  if (filters.status === "in") conditions.push(sql`${products.stockQuantity} > ${products.lowStockThreshold}`);
  if (filters.startIso) conditions.push(gte(products.updatedAt, filters.startIso));
  if (filters.endIso) conditions.push(lt(products.updatedAt, filters.endIso));

  return getDb()
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      sku: products.sku,
      priceCents: products.priceCents,
      shortDescription: products.shortDescription,
      description: products.description,
      specificationsJson: products.specificationsJson,
      promotionalPriceCents: products.promotionalPriceCents,
      categoryId: products.categoryId,
      brandId: products.brandId,
      stockQuantity: products.stockQuantity,
      lowStockThreshold: products.lowStockThreshold,
      featured: products.featured,
      trackInventory: products.trackInventory,
      published: products.published,
      categoryName: categories.name,
      brandName: brands.name,
      primaryImageUrl,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(brands, eq(brands.id, products.brandId))
    .where(and(...conditions))
    .orderBy(desc(products.updatedAt))
    .limit(200);
}

async function assertActiveChoice(
  table: typeof categories | typeof brands,
  id: string | null,
  code: string,
  redirectTo: string,
) {
  if (!id) return null;
  const [row] = await getDb()
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, id), isNull(table.archivedAt), eq(table.active, true)))
    .limit(1);
  if (!row) throw new CatalogError(code, redirectTo);
  return id;
}

async function ensureUniqueSku(value: string, redirectTo: string, exceptId?: string) {
  const filters = [eq(products.sku, value)];
  if (exceptId) filters.push(ne(products.id, exceptId));
  const [existing] = await getDb().select({ id: products.id }).from(products).where(and(...filters)).limit(1);
  if (existing) throw new CatalogError("duplicate-sku", redirectTo);
}

async function uniqueProductSlug(base: string, exceptId?: string) {
  return allocateUniqueSlug(base, async (candidate) => {
    const filters = [eq(products.slug, candidate)];
    if (exceptId) filters.push(ne(products.id, exceptId));
    const [existing] = await getDb().select({ id: products.id }).from(products).where(and(...filters)).limit(1);
    return Boolean(existing);
  });
}

function productInput(formData: FormData, redirectTo: string) {
  const rawName = cleanText(formData.get("name"), 200);
  if (!rawName) throw new CatalogError("missing-name", redirectTo);
  const condition = cleanText(formData.get("condition"), 20);
  if (!(productConditions as readonly string[]).includes(condition)) throw new CatalogError("invalid-condition", redirectTo);
  const includeConditionInTitle = formData.has("includeConditionInTitle")
    ? flagValue(formData, "includeConditionInTitle")
    : true;
  const shortDescription = cleanText(formData.get("shortDescription"), 240);
  const description = sanitizeDescription(String(formData.get("description") ?? ""));
  const specifications = parseSpecifications(String(formData.get("specifications") ?? ""), redirectTo);
  const name = buildProductTitle({
    name: rawName,
    condition,
    includeCondition: includeConditionInTitle,
    detail: shortDescription,
    description,
    specifications: Object.entries(specifications).map(([specName, value]) => ({ name: specName, value })),
  }) || normalizeAppleCasing(rawName);
  const slug = slugify(cleanText(formData.get("slug"), 80) || name);
  if (!slug) throw new CatalogError("missing-slug", redirectTo);
  const sku = cleanText(formData.get("sku"), 40);
  if (!sku) throw new CatalogError("missing-sku", redirectTo);
  const priceCents = parseDollarsToCents(cleanText(formData.get("price"), 12), "invalid-price", redirectTo);
  const compareAtPriceCents = optionalCents(cleanText(formData.get("compareAtPrice"), 12), "invalid-compare", redirectTo);
  const stockQuantity = parseWholeNumber(cleanText(formData.get("stockQuantity"), 8) || "0", "invalid-stock", redirectTo);
  const lowStockThreshold = parseWholeNumber(
    cleanText(formData.get("lowStockThreshold"), 8) || "0",
    "invalid-threshold",
    redirectTo,
  );
  let taxRate: number;
  try { taxRate = parseTaxRate(formData.get("taxRate")); } catch { throw new CatalogError("invalid-tax", redirectTo); }
  const adminMetadata = parseProductAdminMetadata(formData, redirectTo);
  if (adminMetadata.device) adminMetadata.device = normalizeAppleCasing(adminMetadata.device).slice(0, 120);
  const discount = productDiscount(formData, priceCents, adminMetadata.onlinePriceCents, compareAtPriceCents, adminMetadata.promotionalPriceCents, redirectTo);
  if (formData.has("discountMethod")) adminMetadata.promotionalPriceCents = discount.promotionalPriceCents ?? null;
  return {
    adminMetadata,
    taxRate,
    taxIncluded: flagValue(formData, "taxIncluded"),
    name,
    slug,
    sku,
    condition: condition as ProductCondition,
    shortDescription,
    description,
    priceCents,
    compareAtPriceCents: discount.compareAtPriceCents,
    stockQuantity,
    lowStockThreshold,
    featured: flagValue(formData, "featured"),
    trackInventory: formData.has("trackInventory") ? flagValue(formData, "trackInventory") : true,
    published: flagValue(formData, "published"),
    specificationsJson: JSON.stringify(specifications),
    categoryId: cleanText(formData.get("categoryId"), 80) || null,
    brandId: cleanText(formData.get("brandId"), 80) || null,
  };
}

export async function getProductEditor(id: string) {
  const [product] = await getDb().select().from(products).where(eq(products.id, id)).limit(1);
  if (!product) return null;
  const images = await getDb()
    .select()
    .from(productImages)
    .where(eq(productImages.productId, id))
    .orderBy(asc(productImages.sortOrder), asc(productImages.createdAt));
  return { product, images };
}

export async function createProduct(formData: FormData, adminId: string) {
  const redirectTo = "/admin/products/new";
  if (!formData.has("taxRate")) formData.set("taxRate", String((await defaultTaxRate()) / 100));
  const input = productInput(formData, redirectTo);
  const slug = await uniqueProductSlug(input.slug);
  await ensureUniqueSku(input.sku, redirectTo);
  const categoryId = await assertActiveChoice(categories, input.categoryId, "invalid-category", redirectTo);
  const brandId = await assertActiveChoice(brands, input.brandId, "invalid-brand", redirectTo);
  const id = crypto.randomUUID();
  const timestamp = now();
  await getDb().insert(products).values({
    ...input.adminMetadata,
    id,
    name: input.name,
    slug,
    sku: input.sku,
    condition: input.condition,
    shortDescription: input.shortDescription,
    description: input.description,
    priceCents: input.priceCents,
    taxRate: input.taxRate,
    taxIncluded: input.taxIncluded,
    compareAtPriceCents: input.compareAtPriceCents,
    stockQuantity: input.stockQuantity,
    lowStockThreshold: input.lowStockThreshold,
    featured: input.featured,
    trackInventory: input.trackInventory,
    published: input.published,
    specificationsJson: input.specificationsJson,
    categoryId,
    brandId,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  try {
    await applyProductImages({
      productId: id,
      slug,
      formData,
      redirectTo,
      fallbackAlt: input.name,
    });
  } catch (error) {
    await getDb().delete(products).where(eq(products.id, id));
    throw error;
  }
  if (input.stockQuantity > 0) {
    await getDb().insert(inventoryAdjustments).values({
      id: crypto.randomUUID(),
      productId: id,
      adminId,
      changeAmount: input.stockQuantity,
      quantityAfter: input.stockQuantity,
      reason: "received",
      note: "Opening stock",
      createdAt: timestamp,
    });
  }
  return `/admin/products/${id}`;
}

export async function updateProduct(formData: FormData, adminId: string) {
  const id = cleanText(formData.get("id"), 80);
  const redirectTo = `/admin/products/${id}`;
  const current = await getProductEditor(id);
  if (!current || current.product.archivedAt) throw new CatalogError("not-found", "/admin/products");
  if (!formData.has("taxRate")) {
    formData.set("taxRate", String(current.product.taxRate / 100));
    formData.set("taxIncluded", current.product.taxIncluded ? "1" : "0");
  }
  const input = productInput(formData, redirectTo);
  const slug = await uniqueProductSlug(input.slug, id);
  await ensureUniqueSku(input.sku, redirectTo, id);
  const categoryId =
    input.categoryId && input.categoryId === current.product.categoryId
      ? current.product.categoryId
      : await assertActiveChoice(categories, input.categoryId, "invalid-category", redirectTo);
  const brandId =
    input.brandId && input.brandId === current.product.brandId
      ? current.product.brandId
      : await assertActiveChoice(brands, input.brandId, "invalid-brand", redirectTo);
  const baseline = parseWholeNumber(cleanText(formData.get("stockBaseline"), 8), "invalid-stock", redirectTo);
  const delta = input.stockQuantity - baseline;
  const timestamp = now();
  await getDb().transaction(async (tx) => {
    await tx
      .update(products)
      .set({
        ...input.adminMetadata,
        name: input.name,
        slug,
        sku: input.sku,
        condition: input.condition,
        shortDescription: input.shortDescription,
        description: input.description,
        priceCents: input.priceCents,
    taxRate: input.taxRate,
    taxIncluded: input.taxIncluded,
        compareAtPriceCents: input.compareAtPriceCents,
        lowStockThreshold: input.lowStockThreshold,
        featured: input.featured,
        trackInventory: input.trackInventory,
        published: input.published,
        specificationsJson: input.specificationsJson,
        categoryId,
        brandId,
        updatedAt: timestamp,
      })
      .where(eq(products.id, id));
    if (delta === 0) return;
    const reserved = await tx
      .update(products)
      .set({
        stockQuantity: sql`${products.stockQuantity} + ${delta}`,
        updatedAt: timestamp,
      })
      .where(and(eq(products.id, id), eq(products.stockQuantity, baseline), sql`${products.stockQuantity} + ${delta} >= 0`));
    if (affectedRows(reserved) !== 1) throw new CatalogError("stock-changed", redirectTo);
    const [fresh] = await tx.select({ stockQuantity: products.stockQuantity }).from(products).where(eq(products.id, id)).limit(1);
    if (!fresh) throw new CatalogError("stock-changed", redirectTo);
    await tx.insert(inventoryAdjustments).values({
      id: crypto.randomUUID(),
      productId: id,
      adminId,
      changeAmount: delta,
      quantityAfter: fresh.stockQuantity,
      reason: "correction",
      note: "Updated from the product form",
      createdAt: timestamp,
    });
  });
  await applyProductImages({
    productId: id,
    slug,
    formData,
    redirectTo,
    fallbackAlt: input.name,
  });
  return redirectTo;
}

export async function archiveProduct(formData: FormData) {
  const id = cleanText(formData.get("id"), 80);
  const current = await getProductEditor(id);
  if (!current || current.product.archivedAt) throw new CatalogError("not-found", "/admin/products");
  const timestamp = now();
  await getDb()
    .update(products)
    .set({ archivedAt: timestamp, published: false, updatedAt: timestamp })
    .where(eq(products.id, id));
  return "/admin/products";
}

export async function bulkUpdateProduct(id: string, raw: unknown, adminId: string) {
  const changes = productBulkChanges.parse(raw);
  const redirectTo = '/admin/products';
  const db = getDb();
  await db.transaction(async tx => {
    const [current] = await tx.select().from(products).where(and(eq(products.id, id), isNull(products.archivedAt))).limit(1);
    if (!current) throw new CatalogError('not-found', redirectTo);
    const patch: Partial<typeof products.$inferInsert> = {updatedAt: now()};
    if (changes.price !== undefined) patch.priceCents = parseDollarsToCents(changes.price, 'invalid-price', redirectTo);
    if (changes.salePrice !== undefined) patch.promotionalPriceCents = changes.salePrice === null ? null : parseDollarsToCents(changes.salePrice, 'invalid-price', redirectTo);
    if (changes.categoryId !== undefined) patch.categoryId = await assertActiveChoice(categories, changes.categoryId, 'invalid-category', redirectTo);
    if (changes.brandId !== undefined) patch.brandId = await assertActiveChoice(brands, changes.brandId, 'invalid-brand', redirectTo);
    if (changes.published !== undefined) patch.published = changes.published;
    if (changes.featured !== undefined) patch.featured = changes.featured;
    if (changes.trackInventory !== undefined) patch.trackInventory = changes.trackInventory;
    if (changes.shortDescription !== undefined) patch.shortDescription = changes.shortDescription.trim();
    if (changes.description !== undefined) patch.description = sanitizeDescription(changes.description);
    if (changes.specifications !== undefined) patch.specificationsJson = JSON.stringify(parseSpecifications(JSON.stringify(changes.specifications), redirectTo));
    if (changes.stockQuantity !== undefined) patch.stockQuantity = changes.stockQuantity;
    const result = await tx.update(products).set(patch).where(and(eq(products.id, id), isNull(products.archivedAt),
      ...(changes.stockQuantity !== undefined ? [eq(products.stockQuantity, current.stockQuantity)] : [])));
    if (affectedRows(result) !== 1) throw new CatalogError('stock-changed', redirectTo);
    if (changes.stockQuantity !== undefined && changes.stockQuantity !== current.stockQuantity) {
      await tx.insert(inventoryAdjustments).values({id: crypto.randomUUID(), productId: id, adminId,
        changeAmount: changes.stockQuantity - current.stockQuantity, quantityAfter: changes.stockQuantity,
        reason: 'correction', note: 'Updated from bulk edit', createdAt: patch.updatedAt!});
    }
  });
}
