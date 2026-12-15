import { and, asc, count, eq, gte, isNull, lt, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { categories, products } from "@/db/schema";
import { extensionForUpload, isSafeProductFilename, MAX_IMAGE_BYTES, sniffImage, type ImageExtension } from "@/lib/catalog/image-rules";
import {
  isHiddenPublicCategory,
  presentPublicCategory,
  type PublicCategory,
} from "@/lib/catalog/public-categories";
import { CatalogError } from "@/lib/server/catalog/errors";
import { ensureCatalogDefaults } from "@/lib/server/catalog/defaults";
import {
  cleanText,
  flagValue,
  likeColumn,
  likePattern,
  parseWholeNumber,
  allocateUniqueSlug,
  slugify,
} from "@/lib/server/catalog/text";
import { deleteStorageFile, writeStorageFile } from "@/lib/server/storage";

function now() {
  return new Date().toISOString();
}

const CATEGORY_MEDIA_PREFIX = "/media/categories/";

async function inspectCategoryImage(file: File, redirectTo: string) {
  if (file.size > MAX_IMAGE_BYTES) throw new CatalogError("image-too-large", redirectTo);
  const declared = extensionForUpload(file.type.toLowerCase(), file.name);
  if (!declared) throw new CatalogError("image-type", redirectTo);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new CatalogError("image-too-large", redirectTo);
  const sniffed = sniffImage(bytes);
  if (!sniffed || sniffed !== declared) throw new CatalogError("image-type", redirectTo);
  return { bytes, extension: sniffed };
}

function categoryFilename(slug: string, extension: ImageExtension) {
  const safeSlug = slugify(slug).slice(0, 48) || "category";
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
  const filename = `${safeSlug}-01-${Date.now()}-${suffix}.${extension}`;
  if (!isSafeProductFilename(filename)) throw new CatalogError("image-type", "/admin/categories");
  return filename;
}

async function storeCategoryImage(slug: string, file: File, redirectTo: string) {
  const { bytes, extension } = await inspectCategoryImage(file, redirectTo);
  const filename = categoryFilename(slug, extension);
  try {
    await writeStorageFile("categories", [filename], bytes);
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    throw new CatalogError("image-storage", redirectTo);
  }
  return `${CATEGORY_MEDIA_PREFIX}${filename}`;
}

async function removeStoredCategoryImage(imageUrl: string | null) {
  if (!imageUrl?.startsWith(CATEGORY_MEDIA_PREFIX)) return;
  const filename = imageUrl.slice(CATEGORY_MEDIA_PREFIX.length);
  if (!isSafeProductFilename(filename)) return;
  await deleteStorageFile("categories", [filename]);
}

function uploadedFile(formData: FormData) {
  const value = formData.get("image");
  if (!(value instanceof File) || value.size < 1) return null;
  return value;
}

export async function listCategories(
  query = "",
  range: { startIso?: string | null; endIso?: string | null } = {},
) {
  await ensureCatalogDefaults();
  const filters = [isNull(categories.archivedAt)];
  if (query) filters.push(likeColumn(categories.name, likePattern(query)));
  if (range.startIso) filters.push(gte(categories.updatedAt, range.startIso));
  if (range.endIso) filters.push(lt(categories.updatedAt, range.endIso));
  return getDb()
    .select()
    .from(categories)
    .where(and(...filters))
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

export async function listPublicCategories(): Promise<PublicCategory[]> {
  await ensureCatalogDefaults();
  const rows = await getDb()
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      imageUrl: categories.imageUrl,
      productCount: count(products.id),
    })
    .from(categories)
    .leftJoin(
      products,
      and(eq(products.categoryId, categories.id), eq(products.published, true), isNull(products.archivedAt)),
    )
    .where(and(eq(categories.active, true), isNull(categories.archivedAt)))
    .groupBy(categories.id, categories.name, categories.slug, categories.imageUrl, categories.sortOrder)
    .orderBy(asc(categories.sortOrder), asc(categories.name));

  return rows
    .filter((row) => Number(row.productCount) > 0 && !isHiddenPublicCategory(row.name, row.slug))
    .map((row) => presentPublicCategory({ id: row.id, name: row.name, slug: row.slug, imageUrl: row.imageUrl }));
}

export async function listCategoryOptions(includeId?: string | null) {
  await ensureCatalogDefaults();
  const rows = await getDb()
    .select({ id: categories.id, name: categories.name, archivedAt: categories.archivedAt, active: categories.active })
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.name));
  return rows.filter((row) => row.id === includeId || (!row.archivedAt && row.active));
}

export async function getCategory(id: string) {
  const [row] = await getDb().select().from(categories).where(eq(categories.id, id)).limit(1);
  return row ?? null;
}

async function uniqueCategorySlug(base: string, exceptId?: string) {
  return allocateUniqueSlug(base, async (candidate) => {
    const filters = [eq(categories.slug, candidate)];
    if (exceptId) filters.push(ne(categories.id, exceptId));
    const [existing] = await getDb().select({ id: categories.id }).from(categories).where(and(...filters)).limit(1);
    return Boolean(existing);
  });
}

function categoryInput(formData: FormData, redirectTo: string) {
  const name = cleanText(formData.get("name"), 80);
  if (!name) throw new CatalogError("missing-name", redirectTo);
  const slug = slugify(cleanText(formData.get("slug"), 80) || name);
  if (!slug) throw new CatalogError("missing-name", redirectTo);
  const sortOrder = parseWholeNumber(cleanText(formData.get("sortOrder"), 6) || "0", "invalid-sort", redirectTo);
  return { name, slug, sortOrder, active: flagValue(formData, "active") };
}

export async function createCategory(formData: FormData) {
  const redirectTo = "/admin/categories/new";
  const input = categoryInput(formData, redirectTo);
  const slug = await uniqueCategorySlug(input.slug);
  const file = uploadedFile(formData);
  const imageUrl = file ? await storeCategoryImage(slug, file, redirectTo) : null;
  const id = crypto.randomUUID();
  const timestamp = now();
  await getDb().insert(categories).values({ ...input, slug, imageUrl, id, createdAt: timestamp, updatedAt: timestamp });
  return "/admin/categories";
}

export async function updateCategory(formData: FormData) {
  const id = cleanText(formData.get("id"), 80);
  const redirectTo = `/admin/categories/${id}`;
  const current = await getCategory(id);
  if (!current || current.archivedAt) throw new CatalogError("not-found", "/admin/categories");
  const input = categoryInput(formData, redirectTo);
  const slug = await uniqueCategorySlug(input.slug, id);
  const file = uploadedFile(formData);
  const imageUrl = file ? await storeCategoryImage(slug, file, redirectTo) : current.imageUrl;
  await getDb().update(categories).set({ ...input, slug, imageUrl, updatedAt: now() }).where(eq(categories.id, id));
  if (file && current.imageUrl && current.imageUrl !== imageUrl) await removeStoredCategoryImage(current.imageUrl);
  return "/admin/categories";
}

export async function archiveCategory(formData: FormData) {
  const id = cleanText(formData.get("id"), 80);
  const current = await getCategory(id);
  if (!current || current.archivedAt) throw new CatalogError("not-found", "/admin/categories");
  const timestamp = now();
  await getDb()
    .update(categories)
    .set({ archivedAt: timestamp, active: false, updatedAt: timestamp })
    .where(eq(categories.id, id));
  return "/admin/categories";
}
