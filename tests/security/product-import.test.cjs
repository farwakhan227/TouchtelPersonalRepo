const test = require('node:test');
const assert = require('node:assert/strict');
const {createLoader} = require('./loader.cjs');
const load = createLoader();
const {CSV_FIELDS, parseCsv, validateImport, importForm} = load('@/lib/catalog/product-import');
const {isPublicImageAddress, imageRequestLookup, downloadImportImage} = load('@/lib/server/catalog/import-image');
const {importFailureReason} = load('@/lib/server/catalog/product-import');
const {CatalogError} = load('@/lib/server/catalog/errors');
const header = CSV_FIELDS.join(',');
const csvRow = (overrides = {}) => CSV_FIELDS.map(key => {
  const value = String(({name: 'Phone', sku: 'SKU-1', slug: 'phone', category: 'Phones', brand: 'apple', condition: 'used', price: '12.99', compare_at_price: '', stock: '4', description: '', published: 'true', featured: '0', images: '', ...overrides})[key]);
  return /[,"\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}).join(',');
const categories = [{id: 'cat', name: 'Phones', slug: 'phones'}];
const brands = [{id: 'brand', name: 'Apple', slug: 'apple'}];
const validate = (rows, existing = []) => validateImport(header + '\r\n' + rows.join('\r\n'), categories, brands, existing);

test('CSV handles BOM, CRLF, commas, escaped quotes and multiline descriptions', () => {
  const description = 'A phone, "tested"\r\nSecond line';
  const preview = validate([csvRow({description})]);
  assert.equal(preview.valid, 1);
  assert.equal(preview.rows[0].values.description, description);
  assert.equal(parseCsv('\uFEFF' + header + '\n' + csvRow()).length, 2);
  assert.throws(() => parseCsv('"unclosed'), /Unclosed/);
  assert.throws(() => parseCsv('"a"x,b'), /Malformed/);
});

test('preview matches names/slugs, maps existing product fields, and rejects invalid data', () => {
  const row = validate([csvRow({category: 'PHONES', brand: 'Apple'})]).rows[0];
  assert.equal(row.categoryId, 'cat'); assert.equal(row.brandId, 'brand');
  const form = importForm(row);
  assert.equal(form.get('stockQuantity'), '4'); assert.equal(form.get('published'), '1');
  for (const bad of [{price: '-1'}, {price: '1.999'}, {price: '9999999999'}, {stock: '1.5'}, {stock: '-1'}, {stock: '1e2'}, {category: 'Missing'}, {condition: 'refurbished'}, {published: 'maybe'}, {sku: ''}]) {
    assert.equal(validate([csvRow(bad)]).invalid, 1, JSON.stringify(bad));
  }
  assert.throws(() => validateImport('name,sku\nPhone,1', [], [], []), /headers/);
  assert.throws(() => validate(Array.from({length: 101}, (_, i) => csvRow({sku: 'S'+i, slug: 'p'+i}))), /100/);
});

test('existing/within-file SKUs are skipped case-insensitively; conflicting slugs are invalid', () => {
  const preview = validate([csvRow(), csvRow({sku: 'sku-1', slug: 'phone-2'}), csvRow({sku: 'other'})]);
  assert.equal(preview.valid, 1); assert.equal(preview.duplicates, 1); assert.equal(preview.invalid, 1);
  assert.equal(validate([csvRow()], [{sku: 'sku-1', slug: 'old'}]).duplicates, 1);
});

test('bad image URLs are warnings rather than product validation errors', () => {
  const row = validate([csvRow({images: 'https://example.com/a.png|file:///etc/passwd|https://example.com/b.jpg'})]).rows[0];
  assert.equal(row.status, 'valid'); assert.equal(row.imageUrls.length, 2); assert.equal(row.imageWarnings.length, 1);
});

test('image downloader rejects loopback, private, mapped and special-use addresses', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1', '2001:db8::1', '2002:7f00:1::']) assert.equal(isPublicImageAddress(address), false, address);
  assert.equal(isPublicImageAddress('8.8.8.8'), true);
  assert.equal(isPublicImageAddress('2606:4700:4700::1111'), true);
});

test('pinned DNS lookup returns an address list when Node asks for all results', () => {
  const lookup = imageRequestLookup('151.101.130.208', 4);
  lookup('images.unsplash.com', {all: true, verbatim: true}, (error, addresses) => {
    assert.equal(error, null);
    assert.deepEqual(addresses, [{address: '151.101.130.208', family: 4}]);
    assert.equal(addresses[0].address, '151.101.130.208');
  });
  lookup('images.unsplash.com', (error, address, family) => {
    assert.equal(error, null);
    assert.equal(address, '151.101.130.208');
    assert.equal(family, 4);
  });
});

test('import reports a safe reason and hides SQL', () => {
  assert.match(importFailureReason(new CatalogError('duplicate-sku', '/admin/products/import')), /Duplicate SKU/);
  assert.match(importFailureReason(new CatalogError('duplicate-slug', '/admin/products/import')), /Duplicate slug/);
  assert.match(importFailureReason(new CatalogError('invalid-category', '/admin/products/import')), /Category/);
  assert.match(importFailureReason(new CatalogError('invalid-brand', '/admin/products/import')), /Brand/);
  assert.match(importFailureReason(Object.assign(new Error('dup'), {code: 'ER_DUP_ENTRY'})), /Duplicate SKU or slug/);
  const sqlError = Object.assign(new Error('Failed query: insert into products (sku) values (?)\nparams: secret'), {cause: {code: 'ER_DATA_TOO_LONG'}});
  const reason = importFailureReason(sqlError);
  assert.match(reason, /invalid database value/);
  assert.doesNotMatch(reason, /insert into|secret/);
  assert.match(importFailureReason(Object.assign(new Error('fk'), {cause: {code: 'ER_NO_REFERENCED_ROW_2'}})), /Category or brand/);
  assert.match(importFailureReason(Object.assign(new Error('busy'), {code: 'ER_CON_COUNT_ERROR'})), /Database connection failure/);
  assert.equal(importFailureReason(new Error('syntax error near')), 'Product could not be created.');
});

test('blocked and public image URLs are handled before the file is stored', async () => {
  await assert.rejects(() => downloadImportImage('http://127.0.0.1/secret.png'), /public internet address/);
  await assert.rejects(() => downloadImportImage('https://localhost/a.png'), /public internet address/);
  await assert.rejects(() => downloadImportImage('file:///etc/passwd'), /public HTTP\(S\)/);
  const file = await downloadImportImage('https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=64&q=40');
  assert.ok(file.size > 100);
  assert.match(file.type, /^image\//);
});

test('confirmed import preserves products on image failure and makes first successful image primary', async () => {
  const created = [], saved = [];
  const local = createLoader({
    '@/db': {withDbConnection: async work => work(), getDb: () => ({select: () => ({from: table => {
      const name = table[Symbol.for('drizzle:Name')];
      const rows = name === 'categories' ? categories : name === 'brands' ? brands : [{sku: 'EXISTING', slug: 'existing'}];
      return {where: async () => rows, then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject)};
    }})})},
    '@/lib/server/catalog/defaults': {ensureCatalogDefaults: async () => {}},
    '@/lib/server/catalog/products': {createProduct: async form => {created.push(form); return '/admin/products/new-id';}},
    '@/lib/server/catalog/import-image': {downloadImportImage: async url => {if (url.includes('fail')) throw new Error('HTTP 404'); return new File(['image'], 'image.png', {type: 'image/png'});}},
    '@/lib/server/catalog/images': {applyProductImages: async options => {saved.push(options);}},
  });
  const result = await local('@/lib/server/catalog/product-import').importProducts(header + '\n' + [csvRow({images: 'https://example.com/fail.png|https://example.com/ok.png'}), csvRow({sku: 'EXISTING', slug: 'other'})].join('\n'), 'admin');
  assert.equal(result.imported, 1); assert.equal(result.skipped, 1); assert.equal(result.imagesCreated, 1);
  assert.equal(created[0].get('stockQuantity'), '4');
  assert.match(result.rows[0].messages[0], /404/);
  assert.equal(JSON.parse(saved[0].formData.get('imagePlan'))[0].isPrimary, true);
  assert.equal(saved[0].productId, 'new-id');
});

test('each CSV row reports its own safe failure and pipe-separated images still save', async () => {
  const local = createLoader({
    '@/db': {withDbConnection: async work => work(), getDb: () => ({select: () => ({from: table => {
      const name = table[Symbol.for('drizzle:Name')];
      const rows = name === 'categories' ? categories : name === 'brands' ? brands : [];
      return {where: async () => rows, then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject)};
    }})})},
    '@/lib/server/catalog/defaults': {ensureCatalogDefaults: async () => {}},
    '@/lib/server/catalog/products': {createProduct: async form => {
      const sku = form.get('sku');
      if (sku === 'DUP') throw Object.assign(new Error('dup'), {code: 'ER_DUP_ENTRY'});
      if (sku === 'LONG') throw Object.assign(new Error('Failed query: insert into products\nparams: secret'), {cause: {code: 'ER_DATA_TOO_LONG'}});
      if (sku === 'BUSY') throw Object.assign(new Error('busy'), {code: 'ER_CON_COUNT_ERROR'});
      return '/admin/products/ok-id';
    }},
    '@/lib/server/catalog/import-image': {downloadImportImage: async () => new File(['image'], 'image.png', {type: 'image/png'})},
    '@/lib/server/catalog/images': {applyProductImages: async () => {}},
  });
  const csv = header + '\n' + [
    csvRow({sku: 'DUP', slug: 'dup'}),
    csvRow({sku: 'LONG', slug: 'long'}),
    csvRow({sku: 'BUSY', slug: 'busy'}),
    csvRow({sku: 'OK', slug: 'ok', images: 'https://example.com/a.png|https://example.com/b.png'}),
  ].join('\n');
  const result = await local('@/lib/server/catalog/product-import').importProducts(csv, 'admin');
  assert.equal(result.imported, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.failed, 2);
  assert.equal(result.imagesCreated, 2);
  assert.match(result.rows[0].messages.join(' '), /Duplicate SKU or slug/);
  assert.match(result.rows[1].messages.join(' '), /invalid database value/);
  assert.doesNotMatch(result.rows[1].messages.join(' '), /insert into|secret/);
  assert.match(result.rows[2].messages.join(' '), /Database connection failure/);
});
