import { and, eq, isNull } from 'drizzle-orm';
import { getDb, withDbConnection } from '@/db';
import { brands, categories, products } from '@/db/schema';
import { importForm, validateImport, type ImportResult } from '@/lib/catalog/product-import';
import { ensureCatalogDefaults } from '@/lib/server/catalog/defaults';
import { CatalogError } from '@/lib/server/catalog/errors';
import { applyProductImages } from '@/lib/server/catalog/images';
import { downloadImportImage } from '@/lib/server/catalog/import-image';
import { createProduct } from '@/lib/server/catalog/products';

export async function previewProductImport(csv: string) {
  await ensureCatalogDefaults();
  const db = getDb();
  const [categoryRows, brandRows, existing] = await Promise.all([
    db.select({id: categories.id, name: categories.name, slug: categories.slug}).from(categories).where(and(eq(categories.active, true), isNull(categories.archivedAt))),
    db.select({id: brands.id, name: brands.name, slug: brands.slug}).from(brands).where(and(eq(brands.active, true), isNull(brands.archivedAt))),
    db.select({sku: products.sku, slug: products.slug}).from(products),
  ]);
  return validateImport(csv, categoryRows, brandRows, existing);
}

function mysqlCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const record = error as {code?: unknown; cause?: unknown};
  if (typeof record.code === 'string') return record.code;
  return record.cause ? mysqlCode(record.cause) : null;
}

const catalogFailureMessages: Record<string, string> = {
  'duplicate-sku': 'Duplicate SKU; product was not overwritten.',
  'duplicate-slug': 'Duplicate slug; product was not overwritten.',
  'invalid-category': 'Category is missing or no longer active.',
  'invalid-brand': 'Brand is missing or no longer active.',
  'missing-name': 'Name is required.',
  'missing-sku': 'SKU is required.',
  'missing-slug': 'A usable slug is required.',
  'invalid-condition': 'Condition must be new, used, open-box, mint, refurbished, or for-parts.',
  'invalid-price': 'Price is not a valid amount.',
  'invalid-compare': 'Compare-at price is not a valid amount.',
  'invalid-stock': 'Stock is not a valid whole number.',
  'invalid-threshold': 'Low-stock threshold is not a valid whole number.',
};

export function importFailureReason(error: unknown) {
  if (error instanceof CatalogError) return catalogFailureMessages[error.code] ?? 'Product could not be created.';
  const code = mysqlCode(error);
  if (code === 'ER_DUP_ENTRY') return 'Duplicate SKU or slug; product was not overwritten.';
  if (code === 'ER_NO_REFERENCED_ROW' || code === 'ER_NO_REFERENCED_ROW_2' || code === 'ER_ROW_IS_REFERENCED' || code === 'ER_ROW_IS_REFERENCED_2') return 'Category or brand is no longer available.';
  if (code === 'ER_DATA_TOO_LONG' || code === 'ER_TRUNCATED_WRONG_VALUE' || code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD' || code === 'WARN_DATA_TRUNCATED' || code === 'ER_BAD_NULL_ERROR') return 'A field is too long or has an invalid database value.';
  if (code === 'ER_CON_COUNT_ERROR' || code === 'ER_TOO_MANY_USER_CONNECTIONS' || code === 'PROTOCOL_CONNECTION_LOST' || code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR') return 'Database connection failure. Try the import again.';
  return 'Product could not be created.';
}

function imageFailureReason(error: unknown) {
  if (!(error instanceof Error) || !error.message) return 'Download failed.';
  if (error.message.startsWith('Invalid IP address')) return 'Image URL must resolve to a public internet address.';
  if (error.name === 'AbortError') return 'Image download timed out.';
  if (/^getaddrinfo |ENOTFOUND|EAI_AGAIN/.test(error.message)) return 'Image host could not be resolved.';
  const message = error.message.replace(/\s+/g, ' ').trim();
  if (!message || message.length > 180 || /password|Failed query|mysql:\/\//i.test(message)) return 'Download failed.';
  return message;
}

export async function importProducts(csv: string, adminId: string): Promise<ImportResult> {
  // Revalidate against current catalog state at confirmation time.
  const preview = await previewProductImport(csv);
  const imageDeadline = Date.now() + 240000;
  const result: ImportResult = {imported: 0, skipped: 0, failed: 0, imagesCreated: 0, rows: []};
  for (const row of preview.rows) {
    const detail = {row: row.row, sku: row.values.sku, status: '', messages: [...row.errors, ...row.imageWarnings]};
    result.rows.push(detail);
    if (row.status !== 'valid') { result.skipped++; detail.status = 'Skipped'; continue; }
    let destination: string;
    try {
      destination = await withDbConnection(() => createProduct(importForm(row), adminId));
    } catch (error) {
      const reason = importFailureReason(error);
      const duplicate = reason.startsWith('Duplicate ');
      if (duplicate) {
        result.skipped++; detail.status = 'Skipped';
      } else {
        result.failed++; detail.status = 'Failed';
        console.error('CSV product creation failed', row.row, mysqlCode(error) ?? (error instanceof CatalogError ? error.code : 'unknown'));
      }
      detail.messages.push(reason);
      continue;
    }
    result.imported++; detail.status = 'Imported';
    const uploads: File[] = [];
    for (const [index, url] of row.imageUrls.entries()) {
      if (Date.now() >= imageDeadline) {
        detail.messages.push(`Image ${index + 1} (${url}): Import image time budget reached; add this image from the product editor.`);
        continue;
      }
      try { uploads.push(await downloadImportImage(url)); }
      catch (error) { detail.messages.push(`Image ${index + 1} (${url}): ${imageFailureReason(error)}`); }
    }
    if (!uploads.length) continue;
    const form = new FormData();
    form.set('imagePlan', JSON.stringify(uploads.map((_, index) => ({kind: 'new', altText: row.values.name, isPrimary: index === 0}))));
    for (const upload of uploads) form.append('uploads', upload);
    try {
      const productId = destination.split('/').pop()!;
      await withDbConnection(() => applyProductImages({productId, slug: row.values.slug, fallbackAlt: row.values.name, formData: form, redirectTo: '/admin/products/import'}));
      result.imagesCreated += uploads.length;
    } catch {
      detail.messages.push('Images could not be stored. Product and opening stock were imported.');
    }
  }
  return result;
}
