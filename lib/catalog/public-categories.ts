import type { ImageRegion } from "@/lib/catalog/products";

export type PublicCategory = {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
};

/** Internal / junk categories — never show in header dropdown or shop filters. */
const HIDDEN_CATEGORY_KEYS = new Set([
  "general-other-item",
  "generalotheritem",
  "other",
  "streaming-service",
  "streamingservice",
  "cell-phone-plans-and-services",
  "cellphoneplansandservices",
  "cell-phone-plans-and-service",
  "software-adjustment-services",
  "softwareadjustmentservices",
  "software-adjustment-service",
]);

/** Display names keyed by any known raw slug or slugified name. */
const DISPLAY_NAME_BY_KEY: Record<string, string> = {
  "ipad-tablet": "iPad/Tablet",
  ipadtablet: "iPad/Tablet",
  "ipad-tablets": "iPad/Tablet",
  "iphone-repair": "iPhone Repair",
  iphonerepair: "iPhone Repair",
  "ipad-tablet-accessories": "iPad/Tablet Accessories",
  ipadtabletaccessories: "iPad/Tablet Accessories",
  "ipad-tablets-accessories": "iPad/Tablet Accessories",
  "iphone-accessories": "iPhone Accessories",
  iphoneaccessories: "iPhone Accessories",
  phones: "Phones",
  laptops: "Laptops",
  laptop: "Laptops",
  accessories: "Accessories",
  gaming: "Gaming",
  "smart-watches": "Smart Watches",
  smartwatches: "Smart Watches",
  printer: "Printer",
  printers: "Printers",
};

const fallbackRegions: Record<string, ImageRegion> = {
  phones: [43, 599, 91, 88],
  laptops: [159, 599, 95, 88],
  accessories: [528, 599, 85, 88],
  gaming: [645, 599, 103, 88],
  "smart-watches": [776, 599, 85, 88],
};

function slugKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function compactKey(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function categoryKeys(name: string, slug: string) {
  return [slugKey(slug), compactKey(slug), slugKey(name), compactKey(name)].filter(Boolean);
}

export function isHiddenPublicCategory(name: string, slug: string) {
  return categoryKeys(name, slug).some((key) => HIDDEN_CATEGORY_KEYS.has(key));
}

export function displayCategoryName(name: string, slug = "") {
  for (const key of categoryKeys(name, slug)) {
    const override = DISPLAY_NAME_BY_KEY[key];
    if (override) return override;
  }
  // Light Apple casing for leftover names (iPhone / iPad).
  return name
    .replace(/\bIphones?\b/gi, (m) => (m.toLowerCase().endsWith("s") ? "iPhones" : "iPhone"))
    .replace(/\bIpads?\b/gi, (m) => (m.toLowerCase().endsWith("s") ? "iPads" : "iPad"))
    .replace(/\bPro\s*Max\b/gi, "Pro Max");
}

/** Public URL slug: always hyphenated (e.g. iphone-repair). */
export function publicCategorySlug(name: string, slug = "") {
  const display = displayCategoryName(name, slug);
  return slugKey(display) || slugKey(slug) || slugKey(name) || "category";
}

export function presentPublicCategory(category: PublicCategory): PublicCategory {
  const name = displayCategoryName(category.name, category.slug);
  return {
    ...category,
    name,
    slug: publicCategorySlug(category.name, category.slug),
  };
}

export function categoryFallbackRegion(slug: string): ImageRegion {
  return fallbackRegions[slug] ?? [51, 1000, 99, 116];
}

export function resolvePublicCategory(value: string | null | undefined, categories: PublicCategory[]) {
  if (!value || value.toLowerCase() === "all") return "All";
  const raw = value.trim();
  const hyphen = slugKey(raw);
  const compact = compactKey(raw);
  const match = categories.find((category) => {
    const keys = categoryKeys(category.name, category.slug);
    return (
      category.slug === raw ||
      category.slug === hyphen ||
      category.name.toLowerCase() === raw.toLowerCase() ||
      keys.includes(hyphen) ||
      keys.includes(compact) ||
      publicCategorySlug(category.name, category.slug) === hyphen
    );
  });
  return match ? publicCategorySlug(match.name, match.slug) : "All";
}
