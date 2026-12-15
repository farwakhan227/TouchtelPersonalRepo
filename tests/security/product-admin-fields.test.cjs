const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createLoader } = require('./loader.cjs');
const load = createLoader();
const { parseProductAdminMetadata: parse } = load('@/lib/server/catalog/product-admin-fields');
const fields = load('@/lib/catalog/product-admin-fields');
const form = entries => { const data = new FormData(); for (const [key, value] of Object.entries(entries)) data.set(key, value); return data; };

test('all client fields parse without altering identifiers or existing selling fields', () => {
  const entries = Object.fromEntries(fields.productAdminTextFields.map(([key]) => [key, 'value']));
  entries.upcBarcode = '000123456789'; entries.supplierSkus = 'SKU-A, SKU-B';
  for (const [key] of fields.productAdminMoneyFields) entries[key] = '12.34';
  for (const [key] of fields.productAdminFlagFields) entries[key] = '1';
  entries.reorderLevel = '7'; entries.commissionPercent = '12.34';
  const output = parse(form(entries), '/admin/products/new');
  assert.equal(Object.keys(output).length, 19);
  assert.equal(output.upcBarcode, '000123456789');
  assert.equal(output.supplierSkus, 'SKU-A, SKU-B');
  for (const [key] of fields.productAdminMoneyFields) assert.equal(output[key + 'Cents'], 1234);
  for (const [key] of fields.productAdminFlagFields) assert.equal(output[key], true);
  assert.equal(output.commissionPercentBps, 1234); assert.equal(output.reorderLevel, 7);
  for (const key of ['priceCents', 'taxRate', 'taxIncluded', 'stockQuantity', 'lowStockThreshold', 'published', 'featured']) assert.equal(Object.hasOwn(output, key), false);
});

test('omitted fields remain untouched; blank fields clear; zero and false remain explicit', () => {
  assert.deepEqual(parse(form({}), ''), {});
  assert.deepEqual(parse(form({device: '', costPrice: '', serialTracking: '', reorderLevel: '', commissionPercent: ''}), ''), {device: null, costPriceCents: null, serialTracking: null, reorderLevel: null, commissionPercentBps: null});
  assert.deepEqual(parse(form({costPrice: '0', serialTracking: '0', reorderLevel: '0', commissionPercent: '100'}), ''), {costPriceCents: 0, serialTracking: false, reorderLevel: 0, commissionPercentBps: 10000});
  assert.equal(parse(form({minimumPrice: '21474836.47'}), '').minimumPriceCents, 2147483647);
});

test('invalid amounts, percentages, flags, quantities, uploads and overlong text fail safely', () => {
  for (const entries of [{costPrice: '-1'}, {onlinePrice: '1.001'}, {minimumPrice: '21474836.48'}, {retailPrice: 'NaN'}, {commissionPercent: '100.01'}, {commissionPercent: '-1'}, {reorderLevel: '1.2'}, {reorderLevel: '2147483648'}, {serialTracking: 'yes'}, {device: 'a'.repeat(121)}]) {
    assert.throws(() => parse(form(entries), '/editor'), error => error.code === 'invalid-product-metadata' && error.redirectTo === '/editor');
  }
  const data = form({}); data.set('device', new Blob(['bad']), 'upload.txt');
  assert.throws(() => parse(data, ''), error => error.code === 'invalid-product-metadata');
});

function adminHarness(current) {
  const writes = [], imageCalls = [];
  const db = {
    select(selection) { return {from(table) { const rows = !selection && table === schema.products ? [current] : []; return {where() {return {limit: async () => rows, orderBy: async () => rows};}}; }}; },
    insert(table) { return { values: async values => { writes.push({table, values}); } }; },
    update(table) { return {set(values) {return {where: async () => {writes.push({table, values}); return {affectedRows: 1};}};}}; },
    transaction: async callback => callback(db),
  };
  const loader = createLoader({'@/db': {getDb: () => db}, '@/lib/server/catalog/settings': {defaultTaxRate: async () => 1300}, '@/lib/server/catalog/images': {applyProductImages: async args => imageCalls.push(args)}});
  const schema = loader('@/db/schema');
  return {api: loader('@/lib/server/catalog/products'), schema, writes, imageCalls};
}
const base = {id: 'old-product', name: 'Example', slug: 'example', sku: 'SKU', condition: 'new', price: '19.99', compareAtPrice: '', stockQuantity: '0', stockBaseline: '0', lowStockThreshold: '5', specifications: '{}', featured: '1', published: '1', taxRate: '13', taxIncluded: '1'};

test('admin create persists client details while preserving existing price/tax/image/publish behavior', async () => {
  const h = adminHarness(null);
  await h.api.createProduct(form({...base, costPrice: '2.55', onlinePrice: '10.01', taxClass: 'Standard', stockWarning: '0'}), 'admin');
  const row = h.writes.find(write => write.table === h.schema.products).values;
  assert.equal(row.costPriceCents, 255); assert.equal(row.onlinePriceCents, 1001);
  assert.equal(row.taxClass, 'Standard'); assert.equal(row.stockWarning, false);
  assert.equal(row.priceCents, 1999); assert.equal(row.taxRate, 1300); assert.equal(row.taxIncluded, true);
  assert.equal(row.featured, true); assert.equal(row.published, true); assert.equal(row.stockQuantity, 0);
  assert.equal(h.imageCalls.length, 1);
});

test('admin edit saves/clears metadata and legacy submissions preserve omitted metadata and tax', async () => {
  const current = {id: base.id, archivedAt: null, stockQuantity: 0, taxRate: 725, taxIncluded: true, categoryId: null, brandId: null, costPriceCents: 1234, supplier: 'Old Supplier'};
  const h = adminHarness(current);
  const legacy = {...base}; delete legacy.taxRate; delete legacy.taxIncluded;
  await h.api.updateProduct(form(legacy), 'admin');
  const row = h.writes[0].values;
  assert.equal(Object.hasOwn(row, 'costPriceCents'), false); assert.equal(Object.hasOwn(row, 'supplier'), false);
  assert.equal(row.taxRate, 725); assert.equal(row.taxIncluded, true); assert.equal(row.priceCents, 1999);
  assert.equal(Object.hasOwn(row, 'stockQuantity'), false); assert.equal(h.imageCalls.length, 1);
  await h.api.updateProduct(form({...base, supplier: 'New Supplier', costPrice: '', serialTracking: '0'}), 'admin');
  assert.equal(h.writes[1].values.supplier, 'New Supplier'); assert.equal(h.writes[1].values.costPriceCents, null); assert.equal(h.writes[1].values.serialTracking, false);
});

test('migration is additive, nullable and restricted to products', () => {
  const sql = fs.readFileSync('drizzle/0007_product_admin_fields.sql', 'utf8');
  const statements = sql.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean);
  assert.equal(statements.length, 19);
  for (const statement of statements) {
    assert.match(statement, /^ALTER TABLE `products` ADD /);
    assert.doesNotMatch(statement, /NOT NULL|UPDATE|DELETE|DROP|RENAME/i);
  }
});

const mysql = require('mysql2/promise');
const { poolOptions, skipReason, assertTestDatabase } = require('./mysql.cjs');
const { after } = require('node:test');
after(async () => { await load('@/db').closeDb(); });

test('MySQL migration keeps legacy product values and initializes new columns to null', {skip: skipReason()}, async () => {
  assertTestDatabase();
  const connection = await mysql.createConnection(poolOptions());
  try {
    await connection.query('CREATE TEMPORARY TABLE metadata_migration_test (id varchar(80) PRIMARY KEY, price_cents int NOT NULL, tax_rate int NOT NULL, stock_quantity int NOT NULL, published boolean NOT NULL)');
    await connection.query("INSERT INTO metadata_migration_test VALUES ('legacy', 1999, 1300, 7, 1)");
    for (const statement of fs.readFileSync('drizzle/0007_product_admin_fields.sql', 'utf8').split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)) {
      await connection.query(statement.replace('`products`', '`metadata_migration_test`'));
    }
    const [rows] = await connection.query('SELECT * FROM metadata_migration_test');
    assert.equal(rows.length, 1);
    const {id, price_cents, tax_rate, stock_quantity, published, ...metadata} = rows[0];
    assert.deepEqual({id, price_cents, tax_rate, stock_quantity, published}, {id: 'legacy', price_cents: 1999, tax_rate: 1300, stock_quantity: 7, published: 1});
    assert.equal(Object.keys(metadata).length, 19);
    assert.ok(Object.values(metadata).every(value => value === null));
  } finally { await connection.end(); }
});

test('MySQL admin create/edit round trip retains cents, barcodes, flags and omitted metadata', {skip: skipReason()}, async () => {
  assertTestDatabase();
  const connection = await mysql.createConnection(poolOptions());
  const api = load('@/lib/server/catalog/products');
  const unique = require('node:crypto').randomUUID();
  let id;
  try {
    const data = {...base, slug: 'metadata-' + unique, sku: unique, supplier: 'Supplier One', upcBarcode: '000012345', costPrice: '1.01', onlinePrice: '20.99', commissionPercent: '2.25', serialTracking: '1', displayOnPos: '0', stockWarning: '1', warranty: 'Parts and labour', warrantyTimeFrame: '90 days', taxClass: 'Standard', reorderLevel: '3'};
    const url = await api.createProduct(form(data), 'unused-admin');
    id = url.split('/').pop();
    let [rows] = await connection.query('SELECT * FROM products WHERE id = ?', [id]);
    assert.equal(rows[0].cost_price_cents, 101); assert.equal(rows[0].online_price_cents, 2099);
    assert.equal(rows[0].commission_percent_bps, 225); assert.equal(rows[0].upc_barcode, '000012345');
    assert.equal(rows[0].serial_tracking, 1); assert.equal(rows[0].display_on_pos, 0);
    assert.equal(rows[0].price_cents, 1999); assert.equal(rows[0].tax_rate, 1300); assert.equal(rows[0].tax_included, 1);
    await api.updateProduct(form({...base, id, slug: data.slug, sku: unique, supplier: 'Supplier Two', costPrice: '', displayOnPos: '1'}), 'unused-admin');
    [rows] = await connection.query('SELECT * FROM products WHERE id = ?', [id]);
    assert.equal(rows[0].supplier, 'Supplier Two'); assert.equal(rows[0].cost_price_cents, null);
    assert.equal(rows[0].online_price_cents, 2099); assert.equal(rows[0].upc_barcode, '000012345');
    assert.equal(rows[0].display_on_pos, 1); assert.equal(rows[0].stock_quantity, 0);
    const editor = await api.getProductEditor(id);
    assert.equal(editor.product.commissionPercentBps, 225); assert.equal(editor.product.warrantyTimeFrame, '90 days');
  } finally {
    if (id) await connection.query('DELETE FROM products WHERE id = ?', [id]);
    await connection.end();
  }
});
