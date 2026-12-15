import { and, asc, eq, gte, isNull, lt, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { brands } from "@/db/schema";
import { CatalogError } from "@/lib/server/catalog/errors";
import { ensureCatalogDefaults } from "@/lib/server/catalog/defaults";
import { allocateUniqueSlug, cleanText, flagValue, likeColumn, likePattern, slugify } from "@/lib/server/catalog/text";

function now() {
  return new Date().toISOString();
}

export async function listBrands(
  query = "",
  range: { startIso?: string | null; endIso?: string | null } = {},
) {
  await ensureCatalogDefaults();
  const filters = [isNull(brands.archivedAt)];
  if (query) filters.push(likeColumn(brands.name, likePattern(query)));
  if (range.startIso) filters.push(gte(brands.updatedAt, range.startIso));
  if (range.endIso) filters.push(lt(brands.updatedAt, range.endIso));
  return getDb().select().from(brands).where(and(...filters)).orderBy(asc(brands.name));
}

export async function listBrandOptions(includeId?: string | null) {
  await ensureCatalogDefaults();
  const rows = await getDb()
    .select({ id: brands.id, name: brands.name, archivedAt: brands.archivedAt, active: brands.active })
    .from(brands)
    .orderBy(asc(brands.name));
  return rows.filter((row) => row.id === includeId || (!row.archivedAt && row.active));
}

export async function getBrand(id: string) {
  const [row] = await getDb().select().from(brands).where(eq(brands.id, id)).limit(1);
  return row ?? null;
}

async function uniqueBrandSlug(base: string, exceptId?: string) {
  return allocateUniqueSlug(base, async (candidate) => {
    const filters = [eq(brands.slug, candidate)];
    if (exceptId) filters.push(ne(brands.id, exceptId));
    const [existing] = await getDb().select({ id: brands.id }).from(brands).where(and(...filters)).limit(1);
    return Boolean(existing);
  });
}

function brandInput(formData: FormData, redirectTo: string) {
  const name = cleanText(formData.get("name"), 80);
  if (!name) throw new CatalogError("missing-name", redirectTo);
  const slug = slugify(cleanText(formData.get("slug"), 80) || name);
  if (!slug) throw new CatalogError("missing-name", redirectTo);
  return { name, slug, active: flagValue(formData, "active") };
}

export async function createBrand(formData: FormData) {
  const redirectTo = "/admin/brands/new";
  const input = brandInput(formData, redirectTo);
  const slug = await uniqueBrandSlug(input.slug);
  const id = crypto.randomUUID();
  const timestamp = now();
  await getDb().insert(brands).values({ ...input, slug, id, createdAt: timestamp, updatedAt: timestamp });
  return "/admin/brands";
}

export async function updateBrand(formData: FormData) {
  const id = cleanText(formData.get("id"), 80);
  const redirectTo = `/admin/brands/${id}`;
  const current = await getBrand(id);
  if (!current || current.archivedAt) throw new CatalogError("not-found", "/admin/brands");
  const input = brandInput(formData, redirectTo);
  const slug = await uniqueBrandSlug(input.slug, id);
  await getDb().update(brands).set({ ...input, slug, updatedAt: now() }).where(eq(brands.id, id));
  return "/admin/brands";
}

export async function archiveBrand(formData: FormData) {
  const id = cleanText(formData.get("id"), 80);
  const current = await getBrand(id);
  if (!current || current.archivedAt) throw new CatalogError("not-found", "/admin/brands");
  const timestamp = now();
  await getDb().update(brands).set({ archivedAt: timestamp, active: false, updatedAt: timestamp }).where(eq(brands.id, id));
  return "/admin/brands";
}
