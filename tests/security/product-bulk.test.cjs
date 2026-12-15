const test = require('node:test');
const assert = require('node:assert/strict');
const {createLoader} = require('./loader.cjs');

function endpoint(admin, archiveProduct) {
  return createLoader({
    '@/lib/server/admin-auth': {getCurrentAdmin: async () => admin},
    '@/lib/server/catalog/products': {archiveProduct},
    '@/lib/server/public-url': {publicOrigin: () => 'https://admin.example.test'},
  })('@/app/api/admin/products/bulk/route').POST;
}
function request(ids, origin = 'https://admin.example.test') {
  return new Request('https://admin.example.test/api/admin/products/bulk', {method: 'POST', headers: {'Content-Type': 'application/json', origin}, body: JSON.stringify({ids})});
}

test('bulk archive enforces catalog access and same-origin requests before mutation', async () => {
  let writes = 0;
  const archive = async () => {writes++;};
  assert.equal((await endpoint(null, archive)(request(['one']))).status, 401);
  assert.equal((await endpoint({role: 'staff'}, archive)(request(['one']))).status, 403);
  assert.equal((await endpoint({role: 'owner'}, archive)(request(['one'], 'https://other.test'))).status, 403);
  assert.equal(writes, 0);
});

test('bulk archive validates selections before processing any products', async () => {
  let writes = 0;
  const post = endpoint({role: 'admin'}, async () => {writes++;});
  for (const ids of [[], ['bad/id'], [42], Array.from({length: 201}, (_, i) => String(i))]) assert.equal((await post(request(ids))).status, 400);
  assert.equal(writes, 0);
});

test('bulk archive calls existing archive once per ID and reports partial failures without stopping', async () => {
  const writes = [];
  const post = endpoint({role: 'admin'}, async form => {
    const id = form.get('id'); writes.push(id);
    if (id === 'failed') throw new Error('private database details');
  });
  const response = await post(request(['first', 'failed', 'last', 'first']));
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(writes, ['first', 'failed', 'last']);
  assert.deepEqual(result.deleted, ['first', 'last']);
  assert.equal(result.failed[0].id, 'failed');
  assert.doesNotMatch(result.failed[0].message, /private database/);
});

function editEndpoint(admin, bulkUpdateProduct) {
  return createLoader({
    '@/lib/server/admin-auth': {getCurrentAdmin: async () => admin},
    '@/lib/server/catalog/products': {bulkUpdateProduct},
    '@/lib/server/public-url': {publicOrigin: () => 'https://admin.example.test'},
  })('@/app/api/admin/products/bulk/route').PATCH;
}
function editRequest(updates, origin = 'https://admin.example.test') {
  return new Request('https://admin.example.test/api/admin/products/bulk', {method: 'PATCH', headers: {'Content-Type': 'application/json', origin}, body: JSON.stringify({updates})});
}
test('bulk edit checks permissions and origin before writing', async () => {
  let writes = 0;
  const update = async () => writes++;
  const updates = [{id: 'one', changes: {published: false}}];
  assert.equal((await editEndpoint(null, update)(editRequest(updates))).status, 401);
  assert.equal((await editEndpoint({role: 'staff'}, update)(editRequest(updates))).status, 403);
  assert.equal((await editEndpoint({role: 'owner'}, update)(editRequest(updates, 'https://other.test'))).status, 403);
  assert.equal(writes, 0);
});
test('bulk edit validates fields, preserves false/null, and sends only the patch', async () => {
  const writes = [];
  const patch = {price: '12.34', salePrice: null, categoryId: null, published: false, stockQuantity: 0, shortDescription: '', description: 'Long description', specifications: {Storage: '256GB'}};
  const post = editEndpoint({role: 'admin', id: 'admin-one'}, async (...args) => {
    if (args[0] === 'failed') throw new Error('private database details');
    writes.push(args);
  });
  const invalid = [{price: '-1'}, {price: '1.234'}, {price: '99999999'}, {stockQuantity: -1}, {stockQuantity: 1.5}, {published: 'false'}, {name: 'forbidden'}, {}, {shortDescription: 'x'.repeat(241)}, {description: 'x'.repeat(5001)}, {specifications: {'': 'blank name'}}, {specifications: {Storage: 'x'.repeat(301)}}, {specifications: Object.fromEntries(Array.from({length: 31}, (_, i) => [`Key${i}`, 'value']))}];
  const response = await post(editRequest([
    {id: 'one', changes: patch}, ...invalid.map((changes, i) => ({id: `invalid-${i}`, changes})),
    {id: 'failed', changes: {featured: true}}, {id: 'last', changes: {brandId: null}},
  ]));
  const result = await response.json();
  assert.deepEqual(result.updated, ['one', 'last']);
  assert.equal(result.failed.length, invalid.length + 1);
  assert.deepEqual(writes[0], ['one', patch, 'admin-one']);
  assert.doesNotMatch(JSON.stringify(result), /private database/);
  assert.equal((await post(editRequest([{id: 'one', changes: patch}, {id: 'one', changes: patch}]))).status, 400);
});

test('bulk descriptions and specifications write only changed columns', async () => {
  const patches = [];
  const db = {
    transaction: async run => run(db),
    select: () => ({from() {return this;}, where() {return this;}, limit: async () => [{id: 'one', stockQuantity: 10}]}),
    update: () => ({set(patch) {patches.push(patch); return this;}, where: async () => [{affectedRows: 1}]}),
  };
  const {bulkUpdateProduct} = createLoader({'@/db': {getDb: () => db}})('@/lib/server/catalog/products');
  await bulkUpdateProduct('one', {shortDescription: ' Short ', description: ' Long ', specifications: {Storage: ' 256GB '}}, 'admin');
  assert.equal(patches[0].shortDescription, 'Short');
  assert.equal(patches[0].description, ' Long ');
  assert.equal(patches[0].specificationsJson, '{"Storage":"256GB"}');
  assert.deepEqual(Object.keys(patches[0]).sort(), ['description', 'shortDescription', 'specificationsJson', 'updatedAt']);
  await bulkUpdateProduct('one', {specifications: {}}, 'admin');
  assert.equal(patches[1].specificationsJson, '{}');
});
