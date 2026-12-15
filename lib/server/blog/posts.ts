import { and, desc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { isDuplicateKey } from "@/db/result";
import { blogPosts } from "@/db/schema";
import { posts as starterPosts } from "@/lib/blog/posts";
import { blogHtmlHasText, sanitizeBlogHtml } from "@/lib/blog/html";
import { extensionForUpload, isSafeProductFilename, MAX_IMAGE_BYTES, sniffImage, type ImageExtension } from "@/lib/catalog/image-rules";
import { CatalogError } from "@/lib/server/catalog/errors";
import { allocateUniqueSlug, cleanText, flagValue, slugify } from "@/lib/server/catalog/text";
import { deleteStorageFile, writeStorageFile } from "@/lib/server/storage";

const BLOG_MEDIA_PREFIX = "/media/blog/";

function now() {
  return new Date().toISOString();
}

function escapeText(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

let starterReady = false;

export async function ensureStarterBlogPosts() {
  if (starterReady) return;
  const database = getDb();
  const [existing] = await database.select({ id: blogPosts.id }).from(blogPosts).limit(1);
  if (!existing) {
    const createdAt = "2026-10-01T12:00:00.000Z";
    try {
      await database.insert(blogPosts).values(
        starterPosts.map((post, index) => ({
          id: crypto.randomUUID(),
          title: post.title,
          slug: post.slug,
          category: post.category,
          excerpt: post.intro,
          imageUrl: post.image,
          bodyHtml: post.sections.map(([title, body]) => `<h2>${escapeText(title)}</h2><p>${escapeText(body)}</p>`).join(""),
          published: true,
          publishedAt: new Date(Date.parse(createdAt) - index * 1000).toISOString(),
          createdAt,
          updatedAt: createdAt,
        })),
      );
    } catch (error) {
      const [row] = await database.select({ id: blogPosts.id }).from(blogPosts).limit(1);
      if (!row) throw error;
    }
  }
  starterReady = true;
}

export async function listBlogPosts() {
  await ensureStarterBlogPosts();
  return getDb().select().from(blogPosts).orderBy(desc(blogPosts.updatedAt));
}

export async function listPublishedBlogPosts() {
  await ensureStarterBlogPosts();
  return getDb()
    .select()
    .from(blogPosts)
    .where(eq(blogPosts.published, true))
    .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt));
}

export async function getBlogPost(id: string) {
  const [row] = await getDb().select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
  return row ?? null;
}

export async function getPublishedBlogPost(slug: string) {
  await ensureStarterBlogPosts();
  const [row] = await getDb()
    .select()
    .from(blogPosts)
    .where(and(eq(blogPosts.slug, slug), eq(blogPosts.published, true)))
    .limit(1);
  return row ?? null;
}

async function uniqueBlogSlug(base: string, exceptId?: string) {
  return allocateUniqueSlug(base, async (candidate) => {
    const filters = [eq(blogPosts.slug, candidate)];
    if (exceptId) filters.push(ne(blogPosts.id, exceptId));
    const [existing] = await getDb().select({ id: blogPosts.id }).from(blogPosts).where(and(...filters)).limit(1);
    return Boolean(existing);
  });
}

function blogInput(formData: FormData, redirectTo: string) {
  const title = cleanText(formData.get("title"), 200);
  if (!title) throw new CatalogError("missing-title", redirectTo);
  const slug = slugify(cleanText(formData.get("slug"), 80) || title);
  if (!slug) throw new CatalogError("missing-address", redirectTo);
  const category = cleanText(formData.get("category"), 80);
  if (!category) throw new CatalogError("missing-category", redirectTo);
  const excerpt = cleanText(formData.get("excerpt"), 500);
  if (!excerpt) throw new CatalogError("missing-excerpt", redirectTo);
  const bodyHtml = sanitizeBlogHtml(String(formData.get("body") ?? ""));
  if (!blogHtmlHasText(bodyHtml)) throw new CatalogError("missing-body", redirectTo);
  return { title, slug, category, excerpt, bodyHtml, published: flagValue(formData, "published") };
}

function uploadedFile(formData: FormData) {
  const value = formData.get("image");
  if (!(value instanceof File) || value.size < 1) return null;
  return value;
}

async function inspectBlogImage(file: File, redirectTo: string) {
  if (file.size > MAX_IMAGE_BYTES) throw new CatalogError("image-too-large", redirectTo);
  const declared = extensionForUpload(file.type.toLowerCase(), file.name);
  if (!declared) throw new CatalogError("image-type", redirectTo);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new CatalogError("image-too-large", redirectTo);
  const sniffed = sniffImage(bytes);
  if (!sniffed || sniffed !== declared) throw new CatalogError("image-type", redirectTo);
  return { bytes, extension: sniffed };
}

function blogFilename(slug: string, extension: ImageExtension) {
  const safeSlug = slugify(slug).slice(0, 48) || "article";
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
  const filename = `${safeSlug}-01-${Date.now()}-${suffix}.${extension}`;
  if (!isSafeProductFilename(filename)) throw new CatalogError("image-type", "/admin/blog");
  return filename;
}

async function storeBlogImage(slug: string, file: File, redirectTo: string) {
  const { bytes, extension } = await inspectBlogImage(file, redirectTo);
  const filename = blogFilename(slug, extension);
  try {
    await writeStorageFile("blog", [filename], bytes);
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    throw new CatalogError("image-storage", redirectTo);
  }
  return `${BLOG_MEDIA_PREFIX}${filename}`;
}

async function removeStoredBlogImage(imageUrl: string | null) {
  if (!imageUrl?.startsWith(BLOG_MEDIA_PREFIX)) return;
  const filename = imageUrl.slice(BLOG_MEDIA_PREFIX.length);
  if (!isSafeProductFilename(filename)) return;
  await deleteStorageFile("blog", [filename]);
}

export async function createBlogPost(formData: FormData) {
  await ensureStarterBlogPosts();
  const redirectTo = "/admin/blog/new";
  const input = blogInput(formData, redirectTo);
  const slug = await uniqueBlogSlug(input.slug);
  const file = uploadedFile(formData);
  const imageUrl = file ? await storeBlogImage(slug, file, redirectTo) : null;
  const timestamp = now();
  try {
    await getDb().insert(blogPosts).values({
      ...input,
      slug,
      imageUrl,
      id: crypto.randomUUID(),
      publishedAt: input.published ? timestamp : null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw new CatalogError("duplicate-address", redirectTo);
    throw error;
  }
  return "/admin/blog";
}

export async function updateBlogPost(formData: FormData) {
  const id = cleanText(formData.get("id"), 80);
  const redirectTo = `/admin/blog/${id}`;
  const current = await getBlogPost(id);
  if (!current) throw new CatalogError("not-found", "/admin/blog");
  const input = blogInput(formData, redirectTo);
  const slug = await uniqueBlogSlug(input.slug, id);
  const file = uploadedFile(formData);
  const removeImage = flagValue(formData, "removeImage");
  const imageUrl = file ? await storeBlogImage(slug, file, redirectTo) : removeImage ? null : current.imageUrl;
  const timestamp = now();
  try {
    await getDb()
      .update(blogPosts)
      .set({
        ...input,
        slug,
        imageUrl,
        publishedAt: input.published ? current.publishedAt || timestamp : null,
        updatedAt: timestamp,
      })
      .where(eq(blogPosts.id, id));
  } catch (error) {
    if (isDuplicateKey(error)) throw new CatalogError("duplicate-address", redirectTo);
    throw error;
  }
  if (current.imageUrl && current.imageUrl !== imageUrl) await removeStoredBlogImage(current.imageUrl);
  return "/admin/blog";
}

export async function deleteBlogPost(formData: FormData) {
  const id = cleanText(formData.get("id"), 80);
  const current = await getBlogPost(id);
  if (!current) throw new CatalogError("not-found", "/admin/blog");
  await getDb().delete(blogPosts).where(eq(blogPosts.id, id));
  await removeStoredBlogImage(current.imageUrl);
  return "/admin/blog";
}
