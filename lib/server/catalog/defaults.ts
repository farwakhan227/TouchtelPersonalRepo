import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { isDuplicateKey } from "@/db/result";
import { brands, categories } from "@/db/schema";
import { defaultBrands, defaultCategories } from "@/lib/catalog/defaults";

function now() {
  return new Date().toISOString();
}

export async function seedCatalogDefaults() {
  const db = getDb();
  const timestamp = now();
  const existingCategories = await db
    .select({ id: categories.id, slug: categories.slug, sortOrder: categories.sortOrder })
    .from(categories);
  const categoriesBySlug = new Map(existingCategories.map((row) => [row.slug, row]));
  const laptop = categoriesBySlug.get("laptop");
  if (laptop && !categoriesBySlug.has("laptops")) {
    const sortOrder = laptop.sortOrder === 0 ? 2 : laptop.sortOrder;
    await db
      .update(categories)
      .set({ name: "Laptops", slug: "laptops", sortOrder, updatedAt: timestamp })
      .where(eq(categories.id, laptop.id));
    categoriesBySlug.delete("laptop");
    categoriesBySlug.set("laptops", { ...laptop, slug: "laptops", sortOrder });
  }

  for (const item of defaultCategories) {
    const existing = categoriesBySlug.get(item.slug);
    if (!existing) {
      try {
        await db.insert(categories).values({
          id: crypto.randomUUID(),
          name: item.name,
          slug: item.slug,
          imageUrl: null,
          sortOrder: item.sortOrder,
          active: true,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
      }
      continue;
    }
    if (existing.sortOrder === 0) {
      await db.update(categories).set({ sortOrder: item.sortOrder }).where(eq(categories.id, existing.id));
      existing.sortOrder = item.sortOrder;
    }
  }

  const existingBrands = await db.select({ slug: brands.slug }).from(brands);
  const brandSlugs = new Set(existingBrands.map((row) => row.slug));
  for (const [name, slug] of defaultBrands) {
    if (brandSlugs.has(slug)) continue;
    try {
      await db.insert(brands).values({
        id: crypto.randomUUID(),
        name,
        slug,
        active: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      brandSlugs.add(slug);
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  }
}

let inflight: Promise<void> | null = null;

export function ensureCatalogDefaults() {
  if (inflight) return inflight;
  inflight = seedCatalogDefaults().finally(() => {
    inflight = null;
  });
  return inflight;
}
