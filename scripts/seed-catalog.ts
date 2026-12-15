import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { closePool, getPool } from "../db/connection.ts";
import { products } from "../lib/catalog/products.ts";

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
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === "") process.env[key] = value;
  }
}

function brandName(productName: string) {
  const name = productName.toLowerCase();
  if (name.includes("iphone") || name.includes("airpods") || name.includes("macbook")) return "Apple";
  if (name.includes("samsung") || name.includes("galaxy")) return "Samsung";
  if (name.includes("playstation")) return "Sony";
  return null;
}

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

loadEnvFile(".env");
loadEnvFile(".env.local");

const now = new Date().toISOString();
const categoryNames = [...new Set(products.map((product) => product.category))];
const brandNames = [...new Set(products.map((product) => brandName(product.name)).filter((name): name is string => Boolean(name)))];

try {
  const pool = getPool();
  for (const [index, name] of categoryNames.entries()) {
    const slug = slugify(name);
    await pool.execute(
      `INSERT IGNORE INTO categories (id, name, slug, image_url, sort_order, active, created_at, updated_at)
       VALUES (?, ?, ?, NULL, ?, 1, ?, ?)`,
      [`cat-${slug}`, name, slug, index, now, now],
    );
  }

  for (const name of brandNames) {
    const slug = slugify(name);
    await pool.execute(
      `INSERT IGNORE INTO brands (id, name, slug, active, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?)`,
      [`brand-${slug}`, name, slug, now, now],
    );
  }

  for (const product of products) {
    const brand = brandName(product.name);
    const categorySlug = slugify(product.category);
    const specifications = JSON.stringify({ summary: product.detail });
    const priceCents = Math.round(product.price * 1000);
    const compareCents = product.previousPrice == null ? null : Math.round(product.previousPrice * 1000);
    const [x, y, width, height] = product.image;
    const imageUrl = `/assets/home-reference.png?x=${x}&y=${y}&w=${width}&h=${height}`;
    await pool.execute(
      `INSERT IGNORE INTO products (
         id, name, slug, short_description, description, \`condition\`, price_cents, compare_at_price_cents,
         sku, stock_quantity, low_stock_threshold, featured, published, specifications_json,
         category_id, brand_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 5, 1, 1, ?, ?, ?, ?, ?)`,
      [
        product.id,
        product.name,
        product.id,
        product.detail,
        product.detail,
        product.condition.toLowerCase(),
        priceCents,
        compareCents,
        product.id.toUpperCase(),
        specifications,
        `cat-${categorySlug}`,
        brand ? `brand-${slugify(brand)}` : null,
        now,
        now,
      ],
    );
    await pool.execute(
      `INSERT IGNORE INTO product_images (id, product_id, image_url, alt_text, sort_order, is_primary, created_at)
       VALUES (?, ?, ?, ?, 0, 1, ?)`,
      [`img-${product.id}`, product.id, imageUrl, product.name, now],
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Catalog seed failed.");
  process.exitCode = 1;
} finally {
  await closePool();
}

if (process.exitCode) process.exit(process.exitCode);
console.log(`Catalog import finished for ${products.length} static products.`);
