const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MySqlDialect } = require('drizzle-orm/mysql-core');
const { createLoader } = require('./loader.cjs');

function catalogLoader(rows, failure) {
  const conditions = [];
  let schema;
  const db = { select() {
    let table;
    const query = {
      from(value) { table = value; return query; },
      leftJoin() { return query; },
      where(value) { conditions.push(new MySqlDialect().sqlToQuery(value)); return query; },
      orderBy() { return query; },
      limit() { return query; },
      then(resolve, reject) {
        return (failure ? Promise.reject(failure) : Promise.resolve(table === schema.products ? rows : [])).then(resolve, reject);
      },
    };
    return query;
  } };
  const load = createLoader({ '@/db': { getDb: () => db }, react: { ...require('react'), cache: fn => fn } });
  schema = load('@/db/schema');
  return { load, conditions };
}

test('listing keeps active products with and without discounts; public query requires published and unarchived', async () => {
  const base = { id: 'plain', name: 'Plain product', slug: 'plain', priceCents: 10000,
    onlinePriceCents: null, promotionalPriceCents: null, compareAtPriceCents: null,
    shortDescription: '', description: '', specificationsJson: '{}', condition: 'new' };
  const rows = [base, { ...base, id: 'sale', promotionalPriceCents: 9000 },
    { ...base, id: 'compare', compareAtPriceCents: 12000 }];
  const { load, conditions } = catalogLoader(rows);
  assert.equal((await load('@/lib/server/catalog/products').listProducts({})).length, 3);
  assert.match(conditions[0].sql, /`products`\.`archived_at` is null/);
  assert.doesNotMatch(conditions[0].sql, /published|promotional_price|compare_at_price/);
  const catalog = await load('@/lib/catalog/storefront').getStorefrontCatalog(false);
  assert.deepEqual(catalog.map(p => [p.priceCents, p.previousPrice]), [[10000, undefined], [9000, 100], [10000, 120]]);
  assert.match(conditions[1].sql, /`products`\.`published` = \?/);
  assert.match(conditions[1].sql, /`products`\.`archived_at` is null/);
  assert.deepEqual(conditions[1].params, [true]);
});

test('admin and public listing propagate query failure instead of returning empty products', async () => {
  const failure = new Error('Query failed');
  const { load } = catalogLoader([], failure);
  await assert.rejects(load('@/lib/server/catalog/products').listProducts({}), error => error === failure);
  await assert.rejects(load('@/lib/catalog/storefront').getStorefrontCatalog(false), error => error === failure);
});
