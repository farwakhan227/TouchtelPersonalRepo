/** Apple / product title helpers for unique storefront names. */

import { productConditionPrefix } from "./product-condition";

const COLOURS = [
  "Midnight Green",
  "Pacific Blue",
  "Alpine Green",
  "Sierra Blue",
  "Deep Purple",
  "Space Black",
  "Space Gray",
  "Space Grey",
  "Graphite",
  "Midnight",
  "Starlight",
  "Natural Titanium",
  "Blue Titanium",
  "Black Titanium",
  "White Titanium",
  "Desert Titanium",
  "Rose Gold",
  "Product Red",
  "Product(RED)",
  "Purple",
  "Yellow",
  "Orange",
  "Green",
  "Blue",
  "Red",
  "Pink",
  "Gold",
  "Silver",
  "White",
  "Black",
  "Gray",
  "Grey",
  "Rose",
  "Coral",
  "Cream",
  "Lavender",
  "Teal",
  "Ultramarine",
] as const;

export type ProductTitleInput = {
  name: string;
  condition?: string | null;
  detail?: string | null;
  description?: string | null;
  specifications?: { name: string; value: string }[] | null;
  /** When false (e.g. services), do not prefix New/Used. Defaults to true. */
  includeCondition?: boolean;
};

function collapseSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function stripHtml(value: string) {
  return value.replace(/<[^>]+>/g, " ");
}

/** Fix common Apple / device casing mistakes without changing the rest of the string. */
export function normalizeAppleCasing(value: string) {
  let next = collapseSpaces(value);
  if (!next) return next;

  next = next
    .replace(/\bPro\s*Max\b/gi, "Pro Max")
    .replace(/\bProMax\b/gi, "Pro Max")
    .replace(/\bi\s*Phone\b/gi, "iPhone")
    .replace(/\bIPhone\b/g, "iPhone")
    .replace(/\bIphone\b/g, "iPhone")
    .replace(/\bi\s*Pad\b/gi, "iPad")
    .replace(/\bIPad\b/g, "iPad")
    .replace(/\bIpad\b/g, "iPad")
    .replace(/\bi\s*Mac\b/gi, "iMac")
    .replace(/\bIMac\b/g, "iMac")
    .replace(/\bImac\b/g, "iMac")
    .replace(/\bMac\s*Book\b/gi, "MacBook")
    .replace(/\bMacbook\b/g, "MacBook")
    .replace(/\bAir\s*Pods\b/gi, "AirPods")
    .replace(/\bAirpods\b/g, "AirPods")
    .replace(/\bApple\s+Watch\b/gi, "Apple Watch");

  // Keep leading brand word capitalized when it is Apple/Samsung/etc.
  next = next.replace(/^apple\b/i, "Apple").replace(/^samsung\b/i, "Samsung");

  return next;
}

function sourceText(input: ProductTitleInput) {
  const specText = (input.specifications ?? [])
    .map((row) => `${row.name}: ${row.value}`)
    .join(" ");
  return collapseSpaces(
    [
      input.name,
      input.detail ?? "",
      stripHtml(input.description ?? ""),
      specText,
    ].join(" "),
  );
}

function extractStorage(text: string) {
  const match = text.match(/\b(\d+)\s*(TB|GB)\b/i);
  if (!match) return null;
  return `${match[1]}${match[2].toUpperCase()}`;
}

/** Whole-word match so "Red" does not match "Required", "Powered", "Ordered", etc. */
function colourPattern(colour: string) {
  const escaped = colour.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z])${escaped}(?![A-Za-z])`, "i");
}

function extractColour(text: string) {
  for (const colour of COLOURS) {
    if (!colourPattern(colour).test(text)) continue;
    // Avoid matching "Red" inside "Product Red" twice; prefer longer names first (list is ordered).
    return colour.replace(/\bProduct\(RED\)\b/i, "Product Red");
  }
  return null;
}

/** Description, short description and specs only. The product name is not evidence for a colour. */
function supportTextFor(input: ProductTitleInput) {
  const specText = (input.specifications ?? []).map((row) => `${row.name}: ${row.value}`).join(" ");
  return collapseSpaces([input.detail ?? "", stripHtml(input.description ?? ""), specText].join(" "));
}

/**
 * Remove a colour word at the end of a name (e.g. a stale "... 32GB Red") when
 * the description/specs do not mention that colour. No colour is shown unless the
 * product text supports it.
 */
function stripUnsupportedTrailingColour(model: string, supportText: string) {
  let next = model;
  let changed = true;
  while (changed) {
    changed = false;
    for (const colour of COLOURS) {
      const escaped = colour.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const trailing = new RegExp(`\\s+${escaped}$`, "i");
      if (!trailing.test(next) || colourPattern(colour).test(supportText)) continue;
      const stripped = next.replace(trailing, "").trim();
      if (!stripped) continue;
      next = stripped;
      changed = true;
    }
  }
  return next;
}

function extractUnlocked(text: string) {
  return /\b(factory\s+)?unlocked\b/i.test(text);
}

function hasStorage(text: string) {
  return /\b\d+\s*(TB|GB)\b/i.test(text);
}

function hasColour(text: string) {
  return extractColour(text) != null;
}

const LEADING_CONDITION =
  /^(new|used|open\s*box|mint(?:\s*condition)?|refurbished|for\s*parts|pre-?owned)\b[\s:-]*/i;

function stripLeadingCondition(name: string) {
  return name.replace(LEADING_CONDITION, "").trim();
}

/** True when a stored title already starts with a known condition prefix. */
export function titleHasLeadingCondition(name: string) {
  return LEADING_CONDITION.test(collapseSpaces(name));
}

function stripTrailingLocationNoise(name: string) {
  return name
    .replace(/\s*[|–-]\s*(TouchTel|Touchtel|Scarborough|Toronto|CAD).*$/i, "")
    .replace(/\s*\((CAD|Good|Excellent|Fair)\)\s*$/i, "")
    .trim();
}

/**
 * Build a unique product title: Condition + model + storage + colour + (Unlocked).
 * Example: Used iPhone 14 128GB Blue (Unlocked)
 * Pass includeCondition: false for services so New/Used is not prefixed.
 */
export function buildProductTitle(input: ProductTitleInput) {
  const rawName = collapseSpaces(input.name ?? "");
  if (!rawName) return "";

  const includeCondition = input.includeCondition !== false;
  const condition = includeCondition ? productConditionPrefix(collapseSpaces(String(input.condition ?? ""))) : null;

  let model = normalizeAppleCasing(stripTrailingLocationNoise(stripLeadingCondition(rawName)));
  model = model.replace(/^Apple\s+/i, "").trim();
  model = stripUnsupportedTrailingColour(model, supportTextFor(input));

  const corpus = sourceText(input);
  const parts: string[] = [];

  if (condition && !new RegExp(`^${condition.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(model)) {
    parts.push(condition);
  }

  parts.push(model);

  if (!hasStorage(model)) {
    const storage = extractStorage(corpus);
    if (storage) parts.push(storage);
  }

  if (!hasColour(model)) {
    const colour = extractColour(supportTextFor(input));
    if (colour) parts.push(colour);
  }

  const unlocked = extractUnlocked(corpus) || extractUnlocked(model);
  let title = collapseSpaces(parts.join(" "));
  title = normalizeAppleCasing(title);

  if (unlocked && !/\(Unlocked\)\s*$/i.test(title) && !/\bunlocked\b/i.test(title)) {
    title = `${title} (Unlocked)`;
  }

  return title.slice(0, 200);
}

/** Normalize casing for device / brand helper fields shown beside titles. */
export function normalizeDeviceLabel(value: string | null | undefined) {
  if (!value) return value ?? null;
  return normalizeAppleCasing(value).slice(0, 120);
}
