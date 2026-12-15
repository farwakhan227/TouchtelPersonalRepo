import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { CatalogError } from "@/lib/server/catalog/errors";

export function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Return `base` if free, otherwise `base-2`, `base-3`, … within maxLength.
 * `isTaken` should treat the current record as free when editing.
 */
export async function allocateUniqueSlug(
  base: string,
  isTaken: (candidate: string) => Promise<boolean>,
  maxLength = 80,
) {
  const root = slugify(base).slice(0, maxLength) || "item";
  if (!(await isTaken(root))) return root;

  for (let n = 2; n < 10_000; n++) {
    const suffix = `-${n}`;
    const candidate = `${root.slice(0, Math.max(1, maxLength - suffix.length))}${suffix}`;
    if (!(await isTaken(candidate))) return candidate;
  }

  throw new Error("Unable to allocate a unique slug");
}

export function cleanText(value: FormDataEntryValue | null, maxLength: number) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function flagValue(formData: FormData, name: string) {
  const values = formData.getAll(name);
  const last = values[values.length - 1];
  return last === "1" || last === "on";
}

export function requireTrimmed(value: string, code: string, redirectTo: string) {
  if (!value) throw new CatalogError(code, redirectTo);
  return value;
}

export function parseWholeNumber(value: string, code: string, redirectTo: string, minimum = 0) {
  if (!/^\d+$/.test(value)) throw new CatalogError(code, redirectTo);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < minimum) throw new CatalogError(code, redirectTo);
  return number;
}

export function parseDollarsToCents(value: string, code: string, redirectTo: string) {
  if (!/^\d+(\.\d{1,3})?$/.test(value)) throw new CatalogError(code, redirectTo);
  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
  if (!Number.isSafeInteger(cents) || cents < 0) throw new CatalogError(code, redirectTo);
  return cents;
}

export function optionalCents(value: string, code: string, redirectTo: string) {
  if (!value) return null;
  return parseDollarsToCents(value, code, redirectTo);
}

export function centsToInput(cents: number | null) {
  if (cents == null) return "";
  const n = Math.abs(Math.trunc(cents));
  const sign = cents < 0 ? "-" : "";
  return `${sign}${Math.floor(n / 1000)}.${String(n % 1000).padStart(3, "0")}`;
}

export function formatCents(cents: number) {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  }).format(cents / 1000);
}

export function parseSpecifications(raw: string, redirectTo: string) {
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new CatalogError("invalid-specs", redirectTo);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new CatalogError("invalid-specs", redirectTo);
  }
  const specifications: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    const name = key.trim().slice(0, 80);
    if (!name || typeof value !== "string" || value.length > 300) {
      throw new CatalogError("invalid-specs", redirectTo);
    }
    specifications[name] = value.trim().slice(0, 300);
  }
  if (Object.keys(specifications).length > 30) throw new CatalogError("invalid-specs", redirectTo);
  return specifications;
}

export function specificationRows(json: string) {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    return Object.entries(parsed).map(([key, value]) => ({ key, value: String(value) }));
  } catch {
    return [];
  }
}

export function optionalAssetUrl(value: string, redirectTo: string) {
  if (!value) return null;
  if (value.length > 500 || /\s/.test(value)) throw new CatalogError("invalid-image", redirectTo);
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return value;
  } catch {
    // Fall through to the validation error.
  }
  throw new CatalogError("invalid-image", redirectTo);
}

export function likePattern(value: string) {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

export function likeColumn(column: SQLWrapper, pattern: string): SQL {
  return sql`${column} LIKE ${pattern}`;
}
