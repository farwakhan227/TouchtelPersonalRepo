import { unlink } from "node:fs/promises";
import path from "node:path";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { productImages } from "@/db/schema";
import { extensionForUpload, isSafeProductFilename, MAX_IMAGE_BYTES, MAX_PRODUCT_IMAGES, sniffImage, type ImageExtension } from "@/lib/catalog/image-rules";
import { CatalogError } from "@/lib/server/catalog/errors";
import { slugify } from "@/lib/server/catalog/text";
import { deleteStorageFile, writeStorageFile } from "@/lib/server/storage";

export { MAX_IMAGE_BYTES, MAX_PRODUCT_IMAGES };

const PUBLIC_PREFIX = "/media/products/";
const LEGACY_PREFIX = "/assets/product/";
const LEGACY_DIRECTORY = path.resolve(process.cwd(), "public", "assets", "product");

type ExistingPlan = { kind: "existing"; id: string; altText: string; isPrimary: boolean; cropped: boolean };
type NewPlan = { kind: "new"; altText: string; isPrimary: boolean };
type PlanItem = ExistingPlan | NewPlan;

async function inspectUpload(file: File, redirectTo: string) {
  if (file.size > MAX_IMAGE_BYTES) throw new CatalogError("image-too-large", redirectTo);
  const declared = extensionForUpload(file.type.toLowerCase(), file.name);
  if (!declared) throw new CatalogError("image-type", redirectTo);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new CatalogError("image-too-large", redirectTo);
  const sniffed = sniffImage(bytes);
  if (!sniffed || sniffed !== declared) throw new CatalogError("image-type", redirectTo);
  return { bytes, extension: sniffed };
}

function safeFilename(slug: string, index: number, extension: ImageExtension) {
  const safeSlug = slugify(slug).slice(0, 48) || "product";
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
  const filename = `${safeSlug}-${String(index + 1).padStart(2, "0")}-${Date.now()}-${suffix}.${extension}`;
  if (!isSafeProductFilename(filename)) throw new Error("unsafe filename");
  return filename;
}

async function writeBytes(filename: string, bytes: Uint8Array) {
  if (!isSafeProductFilename(filename)) throw new Error("unsafe filename");
  await writeStorageFile("products", [filename], bytes);
  return `${PUBLIC_PREFIX}${filename}`;
}

async function removeLegacyProductImage(filename: string) {
  const fullPath = path.resolve(LEGACY_DIRECTORY, filename);
  if (path.dirname(fullPath) !== LEGACY_DIRECTORY) return;
  await unlink(fullPath).catch(() => undefined);
}

export async function removeStoredProductImage(imageUrl: string) {
  const prefix = imageUrl.startsWith(PUBLIC_PREFIX) ? PUBLIC_PREFIX : imageUrl.startsWith(LEGACY_PREFIX) ? LEGACY_PREFIX : "";
  if (!prefix) return;
  const filename = imageUrl.slice(prefix.length);
  if (!isSafeProductFilename(filename)) return;
  if (prefix === PUBLIC_PREFIX) {
    await deleteStorageFile("products", [filename]);
    return;
  }
  await removeLegacyProductImage(filename);
}

function cleanAlt(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
}

function parsePlan(raw: string, redirectTo: string): PlanItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new CatalogError("invalid-images", redirectTo);
  }
  if (!Array.isArray(parsed)) throw new CatalogError("invalid-images", redirectTo);
  if (parsed.length > MAX_PRODUCT_IMAGES) throw new CatalogError("too-many-images", redirectTo);
  return parsed.map((item) => {
    if (!item || typeof item !== "object") throw new CatalogError("invalid-images", redirectTo);
    const record = item as Record<string, unknown>;
    const altText = cleanAlt(record.altText);
    const isPrimary = record.isPrimary === true;
    if (record.kind === "existing") {
      const id = String(record.id ?? "");
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new CatalogError("invalid-images", redirectTo);
      return { kind: "existing", id, altText, isPrimary, cropped: record.cropped === true };
    }
    if (record.kind === "new") return { kind: "new", altText, isPrimary };
    throw new CatalogError("invalid-images", redirectTo);
  });
}

function withOnePrimary<T extends { isPrimary: boolean }>(items: T[]) {
  let seen = false;
  const next = items.map((item) => {
    const isPrimary = item.isPrimary && !seen;
    if (isPrimary) seen = true;
    return { ...item, isPrimary };
  });
  if (next.length > 0 && !seen) next[0] = { ...next[0], isPrimary: true };
  return next;
}

export async function applyProductImages(options: {
  productId: string;
  slug: string;
  formData: FormData;
  redirectTo: string;
  fallbackAlt: string;
}) {
  const raw = options.formData.get("imagePlan");
  if (typeof raw !== "string") return;

  const plan = withOnePrimary(parsePlan(raw, options.redirectTo).map((item, index) => ({ ...item, sortOrder: index })));
  const uploads = options.formData
    .getAll("uploads")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  const uploadItems = plan.filter((item) => item.kind === "new" || (item.kind === "existing" && item.cropped));
  if (uploadItems.length !== uploads.length) throw new CatalogError("invalid-images", options.redirectTo);

  const inspected = [];
  for (const file of uploads) inspected.push(await inspectUpload(file, options.redirectTo));

  const db = getDb();
  const existing = await db
    .select()
    .from(productImages)
    .where(eq(productImages.productId, options.productId))
    .orderBy(asc(productImages.sortOrder));
  const existingById = new Map(existing.map((row) => [row.id, row]));
  for (const item of plan) {
    if (item.kind === "existing" && !existingById.has(item.id)) throw new CatalogError("invalid-images", options.redirectTo);
  }

  const written: string[] = [];
  const newUrls: string[] = [];
  try {
    for (let index = 0; index < inspected.length; index += 1) {
      const file = inspected[index];
      const filename = safeFilename(options.slug, uploadItems[index]?.sortOrder ?? index, file.extension);
      const url = await writeBytes(filename, file.bytes);
      written.push(url);
      newUrls.push(url);
    }
  } catch (error) {
    for (const url of written) await removeStoredProductImage(url);
    if (error instanceof CatalogError) throw error;
    console.error("Product image save failed");
    throw new CatalogError("image-storage", options.redirectTo);
  }

  try {
    const keepIds = new Set(plan.filter((item) => item.kind === "existing").map((item) => item.id));
    const replacedUrls: string[] = [];
    let newIndex = 0;
    for (const item of plan) {
      const altText = item.altText || options.fallbackAlt;
      if (item.kind === "existing") {
        const current = existingById.get(item.id);
        const imageUrl = item.cropped ? newUrls[newIndex] : current?.imageUrl;
        if (!current || !imageUrl) throw new CatalogError("invalid-images", options.redirectTo);
        if (item.cropped) {
          newIndex += 1;
          if (imageUrl !== current.imageUrl) replacedUrls.push(current.imageUrl);
        }
        await db
          .update(productImages)
          .set({ altText, sortOrder: item.sortOrder, isPrimary: item.isPrimary, imageUrl })
          .where(eq(productImages.id, item.id));
        continue;
      }
      const imageUrl = newUrls[newIndex];
      if (!imageUrl) throw new CatalogError("invalid-images", options.redirectTo);
      newIndex += 1;
      await db.insert(productImages).values({
        id: crypto.randomUUID(),
        productId: options.productId,
        imageUrl,
        altText,
        sortOrder: item.sortOrder,
        isPrimary: item.isPrimary,
        createdAt: new Date().toISOString(),
      });
    }
    for (const row of existing) {
      if (keepIds.has(row.id)) continue;
      await db.delete(productImages).where(eq(productImages.id, row.id));
      await removeStoredProductImage(row.imageUrl);
    }
    for (const imageUrl of replacedUrls) await removeStoredProductImage(imageUrl);
  } catch (error) {
    if (written.length) {
      await db.delete(productImages).where(and(eq(productImages.productId, options.productId), inArray(productImages.imageUrl, written)));
    }
    for (const url of written) await removeStoredProductImage(url);
    if (error instanceof CatalogError) throw error;
    throw error;
  }
}
