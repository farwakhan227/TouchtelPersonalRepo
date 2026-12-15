import { and, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { admins, brands, categories, inventoryAdjustments, productImages, products } from "@/db/schema";
import { CatalogError } from "@/lib/server/catalog/errors";
import { stockStatus } from "@/lib/server/catalog/products";
import { cleanText, likeColumn, likePattern } from "@/lib/server/catalog/text";

export const adjustmentReasons = ["received", "correction", "damaged", "return", "sold", "other"] as const;
export type AdjustmentReason = (typeof adjustmentReasons)[number];

export const adjustmentReasonLabels: Record<AdjustmentReason, string> = {
  received: "New shipment",
  correction: "Manual correction",
  damaged: "Damaged stock",
  return: "Return",
  sold: "Sold",
  other: "Other",
};

function now() {
  return new Date().toISOString();
}

export async function listInventory(
  query = "",
  status = "",
  range: { startIso?: string | null; endIso?: string | null } = {},
) {
  const conditions = [isNull(products.archivedAt)];
  if (query) {
    const pattern = likePattern(query);
    conditions.push(sql`(
      ${likeColumn(products.name, pattern)}
      OR ${likeColumn(products.sku, pattern)}
    )`);
  }
  if (status === "out") conditions.push(eq(products.stockQuantity, 0));
  if (status === "low") {
    conditions.push(sql`${products.stockQuantity} > 0 AND ${products.stockQuantity} <= ${products.lowStockThreshold}`);
  }
  if (status === "in") {
    conditions.push(sql`${products.stockQuantity} > ${products.lowStockThreshold}`);
  }
  if (range.startIso) conditions.push(gte(products.updatedAt, range.startIso));
  if (range.endIso) conditions.push(lt(products.updatedAt, range.endIso));

  const rows = await getDb()
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      stockQuantity: products.stockQuantity,
      lowStockThreshold: products.lowStockThreshold,
      categoryName: categories.name,
      brandName: brands.name,
      imageUrl: sql<string | null>`(
        select ${productImages.imageUrl}
        from ${productImages}
        where ${productImages.productId} = ${products.id} and ${productImages.isPrimary} = 1
        order by ${productImages.sortOrder} asc
        limit 1
      )`.as("image_url"),
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(brands, eq(brands.id, products.brandId))
    .where(and(...conditions))
    .orderBy(products.name)
    .limit(200);

  return rows.map((row) => ({ ...row, status: stockStatus(row.stockQuantity, row.lowStockThreshold) }));
}

export async function getInventoryProduct(id: string) {
  const [product] = await getDb()
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      stockQuantity: products.stockQuantity,
      lowStockThreshold: products.lowStockThreshold,
      archivedAt: products.archivedAt,
      imageUrl: sql<string | null>`(
        select ${productImages.imageUrl}
        from ${productImages}
        where ${productImages.productId} = ${products.id} and ${productImages.isPrimary} = 1
        order by ${productImages.sortOrder} asc
        limit 1
      )`.as("image_url"),
    })
    .from(products)
    .where(eq(products.id, id))
    .limit(1);
  if (!product || product.archivedAt) return null;
  const history = await getDb()
    .select({
      id: inventoryAdjustments.id,
      changeAmount: inventoryAdjustments.changeAmount,
      quantityAfter: inventoryAdjustments.quantityAfter,
      reason: inventoryAdjustments.reason,
      note: inventoryAdjustments.note,
      createdAt: inventoryAdjustments.createdAt,
      adminName: admins.name,
    })
    .from(inventoryAdjustments)
    .leftJoin(admins, eq(admins.id, inventoryAdjustments.adminId))
    .where(eq(inventoryAdjustments.productId, id))
    .orderBy(desc(inventoryAdjustments.createdAt))
    .limit(50);
  return { product: { ...product, status: stockStatus(product.stockQuantity, product.lowStockThreshold) }, history };
}

export async function adjustStock(formData: FormData, adminId: string) {
  const productId = cleanText(formData.get("productId"), 80);
  const redirectTo = productId ? `/admin/inventory/${productId}` : "/admin/inventory";
  const rawChange = cleanText(formData.get("changeAmount"), 8);
  if (!/^-?\d+$/.test(rawChange) || Number(rawChange) === 0) throw new CatalogError("invalid-adjustment", redirectTo);
  const changeAmount = Number(rawChange);
  if (!Number.isSafeInteger(changeAmount)) throw new CatalogError("invalid-adjustment", redirectTo);
  const reason = cleanText(formData.get("reason"), 40);
  if (!adjustmentReasons.includes(reason as AdjustmentReason)) throw new CatalogError("missing-reason", redirectTo);
  const note = cleanText(formData.get("note"), 500) || null;

  const db = getDb();
  const [current] = await db
    .select({ id: products.id, stockQuantity: products.stockQuantity, archivedAt: products.archivedAt })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!current || current.archivedAt) throw new CatalogError("not-found", "/admin/inventory");
  const quantityAfter = current.stockQuantity + changeAmount;
  if (quantityAfter < 0) throw new CatalogError("invalid-adjustment", redirectTo);

  const timestamp = now();
  const adjustmentId = crypto.randomUUID();
  try {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(products)
        .set({
          stockQuantity: sql`${products.stockQuantity} + ${changeAmount}`,
          updatedAt: timestamp,
        })
        .where(
          and(
            eq(products.id, productId),
            eq(products.stockQuantity, current.stockQuantity),
            isNull(products.archivedAt),
            sql`${products.stockQuantity} + ${changeAmount} >= 0`,
          ),
        );
      if (affectedRows(updated) !== 1) throw new CatalogError("invalid-adjustment", redirectTo);
      await tx.insert(inventoryAdjustments).values({
        id: adjustmentId,
        productId,
        adminId,
        changeAmount,
        quantityAfter,
        reason,
        note,
        createdAt: timestamp,
      });
    });
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    console.error("Stock adjustment failed");
    throw new CatalogError("unavailable", redirectTo);
  }

  const [fresh] = await db
    .select({ stockQuantity: products.stockQuantity })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  const [history] = await db
    .select({ id: inventoryAdjustments.id, adminId: inventoryAdjustments.adminId, quantityAfter: inventoryAdjustments.quantityAfter })
    .from(inventoryAdjustments)
    .where(eq(inventoryAdjustments.id, adjustmentId))
    .limit(1);
  if (!fresh || fresh.stockQuantity !== quantityAfter || !history || history.adminId !== adminId || history.quantityAfter !== quantityAfter) {
    throw new CatalogError("invalid-adjustment", redirectTo);
  }
  return redirectTo;
}
