/** Catalog product condition values (DB) and storefront labels. */

import type { ProductCondition } from "@/lib/catalog/products";

export const productConditionValues = [
  "new",
  "used",
  "open-box",
  "mint",
  "refurbished",
  "for-parts",
] as const;

export type ProductConditionValue = (typeof productConditionValues)[number];

export const productConditionLabels: Record<ProductConditionValue, ProductCondition> = {
  new: "New",
  used: "Used",
  "open-box": "Open Box",
  mint: "Mint Condition",
  refurbished: "Refurbished",
  "for-parts": "For Parts",
};

/** Prefix used in product titles when “Add New/Used…” is checked. */
export const productConditionTitlePrefix: Record<ProductConditionValue, string> = {
  new: "New",
  used: "Used",
  "open-box": "Open Box",
  mint: "Mint",
  refurbished: "Refurbished",
  "for-parts": "For Parts",
};

export const storefrontConditionLabels = Object.values(productConditionLabels);

export function isProductConditionValue(value: string): value is ProductConditionValue {
  return (productConditionValues as readonly string[]).includes(value);
}

function normalizeConditionValue(value: string): ProductConditionValue | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isProductConditionValue(trimmed)) return trimmed;
  const lowered = trimmed.toLowerCase();
  const byLabel = (Object.entries(productConditionLabels) as [ProductConditionValue, string][]).find(
    ([, label]) => label.toLowerCase() === lowered,
  );
  if (byLabel) return byLabel[0];
  const slug = lowered.replace(/\s+/g, "-");
  if (slug === "mint-condition") return "mint";
  if (isProductConditionValue(slug)) return slug;
  return null;
}

export function productConditionLabel(value: string): ProductCondition {
  const normalized = normalizeConditionValue(value);
  return normalized ? productConditionLabels[normalized] : productConditionLabels.new;
}

export function productConditionPrefix(value: string) {
  const normalized = normalizeConditionValue(value);
  return normalized ? productConditionTitlePrefix[normalized] : null;
}

/** CSS-safe class suffix for badges (e.g. open-box, mint-condition). */
export function productConditionClass(label: string) {
  return label.trim().toLowerCase().replace(/\s+/g, "-");
}

/** Conditions that should show the “actual product may vary” image disclaimer. */
export function showsUsedImageDisclaimer(label: string) {
  return label !== productConditionLabels.new;
}

export function schemaOrgItemCondition(label: string) {
  if (label === productConditionLabels.new) return "https://schema.org/NewCondition";
  if (label === productConditionLabels.refurbished) return "https://schema.org/RefurbishedCondition";
  return "https://schema.org/UsedCondition";
}
