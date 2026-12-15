import { parseProductAdminMetadata } from '@/lib/server/catalog/product-admin-fields';
import { MAX_PRODUCT_IMAGES } from '@/lib/catalog/image-rules';
import { parseDollarsToCents, parseWholeNumber, slugify } from '@/lib/server/catalog/text';

export const CSV_FIELDS = ['name', 'sku', 'slug', 'category', 'brand', 'condition', 'price', 'compare_at_price', 'stock', 'description', 'published', 'featured', 'images'] as const;
const OPTIONAL_CSV_FIELDS = ['device', 'supplier', 'supplier_skus', 'upc', 'cost_price', 'retail_price', 'online_price', 'promotional_price', 'minimum_price', 'serial_tracking', 'physical_location', 'warranty', 'warranty_time_frame', 'reorder_level', 'stock_warning', 'display_on_pos', 'commission_percentage', 'commission_amount', 'tax_class', 'tax_included', 'short_description'] as const;
const ALL_CSV_FIELDS = [...CSV_FIELDS, ...OPTIONAL_CSV_FIELDS] as const;
type CsvField = typeof ALL_CSV_FIELDS[number];
const CLIENT_ALIASES: Record<string, CsvField> = {
  item_name: 'name', manufacturer: 'brand', multiple_supplier_skus: 'supplier_skus',
  upc_barcode: 'upc', new_inventory_item_cost: 'cost_price', manage_serials: 'serial_tracking',
  re_order_level: 'reorder_level', display_on_point_of_sale: 'display_on_pos',
  tax_inclusive: 'tax_included', long_description: 'description',
  manage_inventory_level: 'stock', inventory_level: 'stock', default_image_url: 'images',
};
const OPTIONAL_FORM_FIELDS = {
  device: 'device', supplier: 'supplier', supplier_skus: 'supplierSkus', upc: 'upcBarcode',
  cost_price: 'costPrice', retail_price: 'retailPrice', online_price: 'onlinePrice',
  promotional_price: 'promotionalPrice', minimum_price: 'minimumPrice', serial_tracking: 'serialTracking',
  physical_location: 'physicalLocation', warranty: 'warranty', warranty_time_frame: 'warrantyTimeFrame',
  reorder_level: 'reorderLevel', stock_warning: 'stockWarning', display_on_pos: 'displayOnPos',
  commission_percentage: 'commissionPercent', commission_amount: 'commissionAmount', tax_class: 'taxClass',
  tax_included: 'taxIncluded', short_description: 'shortDescription',
} as const;

export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 100;
type Choice = {id: string; name: string; slug: string};
export type ImportRow = {
  row: number; values: Record<CsvField, string>;
  categoryId: string | null; brandId: string | null; imageUrls: string[];
  status: 'valid' | 'duplicate' | 'invalid'; errors: string[]; imageWarnings: string[];
};
export type ImportPreview = {rows: ImportRow[]; total: number; valid: number; duplicates: number; invalid: number; imageWarnings: number};
export type ImportResult = {imported: number; skipped: number; failed: number; imagesCreated: number; rows: {row: number; sku: string; status: string; messages: string[]}[]};

// CSV quoting supports commas, escaped quotes and multiline descriptions.
export function parseCsv(source: string): string[][] {
  if (Buffer.byteLength(source, 'utf8') > MAX_CSV_BYTES) throw new Error('CSV must be at most 2 MB.');
  const records: string[][] = [];
  let record: string[] = [], field = '', quoted = false, closed = false;
  const text = source.replace(/^\uFEFF/, '');
  function finishField() { record.push(field); field = ''; closed = false; }
  function finishRecord() {
    finishField();
    if (record.some(value => value.trim())) records.push(record);
    record = [];
    if (records.length > MAX_IMPORT_ROWS + 1) throw new Error('Import at most 100 rows at a time.');
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else field += char;
    } else if (char === ',') finishField();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      finishRecord();
    } else if (char === '"' && !field && !closed) quoted = true;
    else {
      if (closed || char === '"') throw new Error('Malformed CSV quoting.');
      field += char;
    }
  }
  if (quoted) throw new Error('Unclosed CSV quote.');
  if (field || record.length || closed) finishRecord();
  return records;
}

export function imageUrlAllowed(value: string) {
  try {
    const url = new URL(value);
    return value.length <= 2048 && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && (!url.port || ['80', '443'].includes(url.port));
  } catch { return false; }
}

const key = (value: string) => value.trim().toLowerCase();
export function validateImport(source: string, categories: Choice[], brands: Choice[], existing: {sku: string; slug: string}[]): ImportPreview {
  const [headers, ...records] = parseCsv(source);
  if (!headers) throw new Error('CSV has no headers.');
  const normalized = headers.map(header => key(header).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''));
  const mapped = normalized.map(header => CLIENT_ALIASES[header] ?? (ALL_CSV_FIELDS.includes(header as CsvField) ? header as CsvField : null));
  const positions = new Map<CsvField, number>();
  mapped.forEach((field, index) => {
    if (!field) return; // Unsupported Excel columns are intentionally ignored.
    const previous = positions.get(field);
    if (previous != null) {
      if (field === 'description' && (normalized[index] === 'long_description' || normalized[previous] === 'long_description') && normalized[index] !== normalized[previous]) {
        if (normalized[index] === 'long_description') positions.set(field, index);
        return;
      }
      throw new Error('CSV headers map to the same field: ' + field);
    }
    positions.set(field, index);
  });
  if (['name', 'sku', 'condition', 'stock'].some(field => !positions.has(field as CsvField)) || !['price', 'online_price', 'retail_price', 'promotional_price'].some(field => positions.has(field as CsvField))) {
    throw new Error('CSV headers must include name/Item Name, SKU, Condition, stock/inventory level and price or Online/Retail/Promotional Price.');
  }
  if (!records.length) throw new Error('CSV has no product rows.');
  const skus = new Set(existing.map(row => key(row.sku)));
  const slugs = new Set(existing.map(row => key(row.slug)));
  const rows = records.map((cells, index): ImportRow => {
    const values = Object.fromEntries(ALL_CSV_FIELDS.map(field => [field, positions.has(field) ? (cells[positions.get(field)!] ?? '').trim() : ''])) as ImportRow['values'];
    // Client exports have separate price columns rather than the legacy required price.
    if (!positions.has('price')) values.price = values.online_price || values.retail_price || values.promotional_price;
    const errors: string[] = [], imageWarnings: string[] = [];
    if (cells.length !== headers.length) errors.push('Incorrect number of fields.');
    for (const [field, limit] of [['name', 200], ['sku', 40], ['slug', 80], ['description', 5000], ['short_description', 240]] as const) {
      if (values[field].length > limit) errors.push(`${field} exceeds ${limit} characters.`);
    }
    if (!values.name) errors.push('Name is required.');
    if (!values.sku) errors.push('SKU is required.');
    values.slug = slugify(values.slug || values.name);
    if (!values.slug) errors.push('A usable slug is required.');
    else {
      const root = values.slug;
      if (slugs.has(key(root))) {
        for (let n = 2; n < 10_000; n++) {
          const suffix = `-${n}`;
          const candidate = `${root.slice(0, Math.max(1, 80 - suffix.length))}${suffix}`;
          if (!slugs.has(key(candidate))) {
            values.slug = candidate;
            break;
          }
        }
      }
    }
    values.condition = key(values.condition);
    if (!['new', 'used', 'open-box', 'mint', 'refurbished', 'for-parts'].includes(values.condition)) {
      errors.push('Condition must be new, used, open-box, mint, refurbished, or for-parts.');
    }
    for (const field of ['price', 'compare_at_price'] as const) {
      if (field === 'compare_at_price' && !values[field]) continue;
      try {
        if (values[field].length > 12 || parseDollarsToCents(values[field], 'invalid-price', '') > 2147483647) throw new Error();
      } catch { errors.push(`${field} must be a nonnegative amount with at most two decimals.`); }
    }
    try {
      if (values.stock.length > 8 || parseWholeNumber(values.stock, 'invalid-stock', '') > 2147483647) throw new Error();
    } catch { errors.push('Stock must be a nonnegative whole number (at most 8 digits).'); }
    for (const field of ['published', 'featured'] as const) {
      const value = key(values[field]);
      if (!['', '0', '1', 'true', 'false', 'yes', 'no'].includes(value)) errors.push(`${field} must be true/false, yes/no or 1/0.`);
      values[field] = ['1', 'true', 'yes'].includes(value) ? '1' : '0';
    }
    for (const field of ['serial_tracking', 'stock_warning', 'display_on_pos', 'tax_included'] as const) {
      const flag = key(values[field]);
      if (!['', '0', '1', 'true', 'false', 'yes', 'no'].includes(flag)) errors.push(field + ' must be true/false, yes/no or 1/0.');
      values[field] = flag === '' ? '' : ['1', 'true', 'yes'].includes(flag) ? '1' : '0';
    }
    try {
      parseProductAdminMetadata(optionalImportForm(values), '');
    } catch {
      errors.push('Client product details contain an invalid amount, commission percentage, reorder level or overlong text.');
    }
    function match(value: string, choices: Choice[], field: string) {
      if (!value) return null;
      const normalized = key(value);
      let matches = choices.filter(choice => key(choice.name) === normalized || key(choice.slug) === normalized);
      // Exact names/slugs win. Only known category pairs get a plural fallback.
      if (!matches.length && field === 'Category') {
        const pairs: Record<string, string> = { laptop: 'laptops', laptops: 'laptop', phone: 'phones', phones: 'phone' };
        const alternate = pairs[normalized];
        if (alternate) matches = choices.filter(choice => key(choice.name) === alternate || key(choice.slug) === alternate);
      }
      if (matches.length !== 1) errors.push(`${field} must match one active existing name or slug.`);
      return matches.length === 1 ? matches[0].id : null;
    }
    const categoryId = match(values.category, categories, 'Category');
    const brandId = match(values.brand, brands, 'Brand');
    const duplicate = Boolean(values.sku && skus.has(key(values.sku)));
    if (duplicate) errors.push('Duplicate SKU; this row will be skipped.');
    const urls = values.images ? values.images.split('|').map(value => value.trim()).filter(Boolean) : [];
    if (urls.length > MAX_PRODUCT_IMAGES) imageWarnings.push(`Only the first ${MAX_PRODUCT_IMAGES} images will be imported.`);
    const imageUrls = urls.slice(0, MAX_PRODUCT_IMAGES).filter(url => {
      if (imageUrlAllowed(url)) return true;
      imageWarnings.push(`Invalid image URL: ${url}`); return false;
    });
    const status = duplicate ? 'duplicate' : errors.length ? 'invalid' : 'valid';
    if (values.sku) skus.add(key(values.sku));
    if (status === 'valid') slugs.add(key(values.slug));
    return {row: index + 2, values, categoryId, brandId, imageUrls, status, errors, imageWarnings};
  });
  return {rows, total: rows.length, valid: rows.filter(r => r.status === 'valid').length, duplicates: rows.filter(r => r.status === 'duplicate').length, invalid: rows.filter(r => r.status === 'invalid').length, imageWarnings: rows.reduce((count, r) => count + r.imageWarnings.length, 0)};
}

function optionalImportForm(values: ImportRow['values']) {
  const form = new FormData();
  for (const [field, name] of Object.entries(OPTIONAL_FORM_FIELDS)) {
    const value = values[field as keyof typeof OPTIONAL_FORM_FIELDS];
    if (value) form.set(name, value);
  }
  return form;
}

export function importForm(row: ImportRow) {
  const form = optionalImportForm(row.values);
  for (const field of ['name', 'sku', 'slug', 'condition', 'price', 'description', 'published', 'featured'] as const) form.set(field, row.values[field]);
  form.set('compareAtPrice', row.values.compare_at_price);
  form.set('stockQuantity', row.values.stock);
  form.set('lowStockThreshold', '5');
  form.set('categoryId', row.categoryId ?? '');
  form.set('brandId', row.brandId ?? '');
  return form;
}
