/**
 * One-time (or repeatable) rewrite of product names + device labels for unique,
 * correctly capitalized titles. Run with DB credentials loaded:
 *   node --experimental-strip-types scripts/fix-product-titles.ts
 * Optional dry run:
 *   DRY_RUN=1 node --experimental-strip-types scripts/fix-product-titles.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { closePool } from "../db/connection.ts";
import { getDb } from "../db/index.ts";
import { products } from "../db/schema.ts";
import { buildProductTitle, normalizeDeviceLabel, titleHasLeadingCondition } from "../lib/catalog/product-title.ts";

function loadEnvFile(filename: string) {
  const path = resolve(process.cwd(), filename);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === "") process.env[key] = value;
  }
}

loadEnvFile(".env");
loadEnvFile(".env.local");

const dryRun = process.env.DRY_RUN === "1" || process.env.DRY_RUN === "true";

function specsFrom(raw: string) {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    return Object.entries(parsed)
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .map(([name, value]) => ({ name, value }));
  } catch {
    return [];
  }
}

try {
  const db = getDb();
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      device: products.device,
      condition: products.condition,
      shortDescription: products.shortDescription,
      description: products.description,
      specificationsJson: products.specificationsJson,
    })
    .from(products);

  let changed = 0;
  for (const row of rows) {
    const nextName = buildProductTitle({
      name: row.name,
      condition: row.condition,
      includeCondition: titleHasLeadingCondition(row.name),
      detail: row.shortDescription,
      description: row.description,
      specifications: specsFrom(row.specificationsJson),
    });
    const nextDevice = normalizeDeviceLabel(row.device);
    if (nextName === row.name && nextDevice === row.device) continue;
    changed += 1;
    console.log(`${row.id}: "${row.name}" -> "${nextName}"`);
    if (row.device !== nextDevice) console.log(`  device: "${row.device}" -> "${nextDevice}"`);
    if (!dryRun) {
      await db
        .update(products)
        .set({
          name: nextName,
          device: nextDevice,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(products.id, row.id));
    }
  }
  console.log(dryRun ? `Dry run: ${changed} of ${rows.length} would change.` : `Updated ${changed} of ${rows.length} products.`);
} finally {
  await closePool();
}
