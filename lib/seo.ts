import type { Metadata } from "next";
import { contact } from "@/lib/contact";

/** Preferred public origin for Search Console, sitemap, and canonical tags. */
export const SEO_ORIGIN = "https://touchtel.ca";
export const SEO_HOST = "touchtel.ca";

/** Default social share image (1200×630). */
export const OG_IMAGE_PATH = "/assets/og-share.png";
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_IMAGE_ALT = `${contact.businessName} — cell phone and laptop repair in Scarborough`;

const STAGING_HOSTS = new Set(["prod.touchtel.ca", "www.prod.touchtel.ca"]);

export function isSeoStagingHost(host: string | null | undefined) {
  const normalized = host?.split(":")[0]?.toLowerCase() ?? "";
  return STAGING_HOSTS.has(normalized);
}

export function normalizeSeoPath(pathname: string) {
  if (!pathname || pathname === "/") return "/";
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return withSlash.replace(/\/+$/, "") || "/";
}

export function absoluteSeoUrl(pathname: string) {
  const path = normalizeSeoPath(pathname);
  return path === "/" ? `${SEO_ORIGIN}/` : `${SEO_ORIGIN}${path}`;
}

/** Relative canonical path for Next.js metadata (resolved against metadataBase). */
export function canonicalMetadata(pathname: string): Pick<Metadata, "alternates"> {
  return { alternates: { canonical: normalizeSeoPath(pathname) } };
}

/** Private / transactional pages should not appear in search results. */
export const noIndexMetadata: Pick<Metadata, "robots"> = {
  robots: { index: false, follow: false, nocache: true },
};

type PublicPageMetaInput = {
  title: string;
  description: string;
  pathname: string;
  /** Optional absolute or site-relative image; defaults to the shared OG banner. */
  image?: string;
  type?: "website" | "article";
};

/** Canonical + Open Graph + Twitter tags for a public page. */
export function publicPageMetadata({
  title,
  description,
  pathname,
  image = OG_IMAGE_PATH,
  type = "website",
}: PublicPageMetaInput): Metadata {
  const path = normalizeSeoPath(pathname);
  const url = absoluteSeoUrl(path);
  const imageUrl = image.startsWith("http") ? image : image;

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type,
      locale: "en_CA",
      url,
      siteName: contact.businessName,
      title,
      description,
      images: [
        {
          url: imageUrl,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          alt: OG_IMAGE_ALT,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}
