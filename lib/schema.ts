import { contact } from "@/lib/contact";
import { schemaOrgItemCondition } from "@/lib/catalog/product-condition";
import type { StorefrontProduct } from "@/lib/catalog/storefront-types";
import { absoluteSeoUrl, OG_IMAGE_PATH, SEO_ORIGIN } from "@/lib/seo";

export type BreadcrumbItem = { name: string; path: string };

/** Store coordinates (Google Business / Maps). */
export const STORE_GEO = {
  latitude: 43.832711,
  longitude: -79.266534,
} as const;

function telephoneE164() {
  return contact.phoneHref.replace(/^tel:/, "");
}

/** ElectronicsStore for Home & Contact. No self-served AggregateRating. */
export function electronicsStoreJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "ElectronicsStore",
    "@id": `${SEO_ORIGIN}/#store`,
    name: contact.businessName,
    image: `${SEO_ORIGIN}${OG_IMAGE_PATH}`,
    url: SEO_ORIGIN,
    telephone: telephoneE164(),
    email: contact.email,
    priceRange: "$$",
    address: {
      "@type": "PostalAddress",
      streetAddress: contact.addressLine,
      addressLocality: "Scarborough",
      addressRegion: "ON",
      postalCode: "M1V 5P6",
      addressCountry: "CA",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: STORE_GEO.latitude,
      longitude: STORE_GEO.longitude,
    },
    hasMap: contact.mapsUrl,
    sameAs: [contact.googleBusinessUrl, "https://www.facebook.com/share/1J5zu5hr3M/"],
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        opens: "10:00",
        closes: "20:00",
      },
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: "Saturday",
        opens: "10:00",
        closes: "19:00",
      },
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: "Sunday",
        opens: "11:00",
        closes: "17:00",
      },
    ],
  };
}

/** Repair services as schema.org Service items, linked to the store on Home. */
export function repairServicesJsonLd(services: readonly { title: string; description: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Phone and laptop repair services",
    itemListElement: services.map((service, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "Service",
        name: service.title,
        description: service.description,
        provider: { "@id": `${SEO_ORIGIN}/#store` },
        areaServed: { "@type": "City", name: "Scarborough" },
        url: absoluteSeoUrl("/services"),
      },
    })),
  };
}

export function breadcrumbListJsonLd(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteSeoUrl(item.path),
    })),
  };
}

export function productJsonLd(product: StorefrontProduct) {
  const imageUrls = product.images.map((image) => image.url).filter(Boolean);
  const availability =
    product.stock != null && product.stock <= 0
      ? "https://schema.org/OutOfStock"
      : "https://schema.org/InStock";
  const itemCondition = schemaOrgItemCondition(product.condition);

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.detail || product.description || product.name,
    sku: product.sku,
    brand: product.brand ? { "@type": "Brand", name: product.brand } : undefined,
    image: imageUrls.length ? imageUrls : undefined,
    category: product.category,
    offers: {
      "@type": "Offer",
      url: absoluteSeoUrl(`/product/${product.slug}`),
      priceCurrency: "CAD",
      price: product.price.toFixed(2),
      availability,
      itemCondition,
      seller: {
        "@type": "Organization",
        name: contact.businessName,
      },
    },
  };
}

export function articleJsonLd(post: {
  title: string;
  excerpt: string;
  slug: string;
  imageUrl?: string | null;
  publishedAt?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
}) {
  const published = post.publishedAt || post.createdAt || undefined;
  const modified = post.updatedAt || published;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.excerpt,
    image: post.imageUrl || `${SEO_ORIGIN}${OG_IMAGE_PATH}`,
    datePublished: published || undefined,
    dateModified: modified || undefined,
    author: {
      "@type": "Organization",
      name: contact.businessName,
    },
    publisher: {
      "@type": "Organization",
      name: contact.businessName,
      logo: {
        "@type": "ImageObject",
        url: `${SEO_ORIGIN}/assets/logo.png`,
      },
    },
    mainEntityOfPage: absoluteSeoUrl(`/blog/${post.slug}`),
  };
}
