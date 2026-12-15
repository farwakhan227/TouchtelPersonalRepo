import { promises as fs } from "fs";
import path from "path";
import type { MetadataRoute } from "next";
import { getStorefrontCatalog } from "@/lib/catalog/storefront";
import { listPublishedBlogPosts } from "@/lib/server/blog/posts";
import { SEO_ORIGIN } from "@/lib/seo";

export const dynamic = "force-dynamic";

const PUBLIC_PAGES = [
  { path: "/", source: "app/page.tsx" },
  { path: "/shop", source: "app/shop/page.tsx" },
  { path: "/book-a-repair", source: "app/book-a-repair/page.tsx" },
  { path: "/blog", source: "app/blog/page.tsx" },
  { path: "/services", source: "app/services/page.tsx" },
  { path: "/about-us", source: "app/about-us/page.tsx" },
  { path: "/contact-us", source: "app/contact-us/page.tsx" },
  { path: "/track", source: "app/track/page.tsx" },
] as const;

function entry(pagePath: string, lastModified: Date): MetadataRoute.Sitemap[number] {
  return {
    url: `${SEO_ORIGIN}${pagePath === "/" ? "/" : pagePath}`,
    lastModified,
  };
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function latestDate(values: Array<Date | string | null | undefined>, fallback: Date): Date {
  let latest = 0;
  for (const value of values) {
    const date = toDate(value);
    if (date && date.getTime() > latest) latest = date.getTime();
  }
  return latest ? new Date(latest) : fallback;
}

async function sourceMtime(relativePath: string): Promise<Date> {
  try {
    const stat = await fs.stat(path.join(process.cwd(), relativePath));
    return stat.mtime;
  } catch {
    return new Date();
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, posts] = await Promise.all([
    getStorefrontCatalog(false).catch(() => []),
    listPublishedBlogPosts().catch(() => []),
  ]);

  const productUpdatedAts = products.map((product) => product.updatedAt);
  const postUpdatedAts = posts.map((post) => post.updatedAt || post.publishedAt || post.createdAt);

  const pages = await Promise.all(
    PUBLIC_PAGES.map(async (page) => {
      const fileDate = await sourceMtime(page.source);

      if (page.path === "/shop") {
        return entry(page.path, latestDate([...productUpdatedAts, fileDate], fileDate));
      }
      if (page.path === "/blog") {
        return entry(page.path, latestDate([...postUpdatedAts, fileDate], fileDate));
      }
      if (page.path === "/") {
        return entry(page.path, latestDate([...productUpdatedAts, fileDate], fileDate));
      }

      return entry(page.path, fileDate);
    }),
  );

  const productPages = products.map((product) =>
    entry(`/product/${product.slug}`, latestDate([product.updatedAt], new Date())),
  );

  const postPages = posts.map((post) =>
    entry(`/blog/${post.slug}`, latestDate([post.updatedAt, post.publishedAt, post.createdAt], new Date())),
  );

  return [...pages, ...productPages, ...postPages];
}
