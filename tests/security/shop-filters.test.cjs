const test = require('node:test');
const assert = require('node:assert/strict');
const {createLoader} = require('./loader.cjs');
const {readShopFilters, updateShopFilters} = createLoader()('@/lib/catalog/shop-filters');

test('shop pagination preserves every applied filter and can restore previous URLs', () => {
  const original = 'q=phone&category=phones&condition=Used&max=500&sort=price-low&page=2';
  const next = updateShopFilters(original, {page: 3});
  assert.deepEqual(readShopFilters(next), {...readShopFilters(original), page: 3});
  assert.deepEqual(readShopFilters(original), {query: 'phone', category: 'phones', condition: 'Used', max: '500', sort: 'price-low', page: 2});
  const changed = readShopFilters(updateShopFilters(next, {q: 'laptop', page: 1}));
  assert.equal(changed.query, 'laptop'); assert.equal(changed.page, 1);
  assert.equal(changed.condition, 'Used'); assert.equal(changed.sort, 'price-low');
  assert.equal(updateShopFilters(original, {q: '', category: 'All', condition: 'All', max: '', sort: 'featured', page: 1}), '');
});

test('shop filters reject invalid pages and enum values', () => {
  for (const page of ['-1', '0', '1.5', 'NaN', '9007199254740992']) assert.equal(readShopFilters(`page=${page}`).page, 1);
  assert.equal(readShopFilters('condition=invalid&sort=invalid').condition, 'All');
  assert.equal(readShopFilters('sort=invalid').sort, 'featured');
});
