const test = require('node:test');
const assert = require('node:assert/strict');
const {createLoader} = require('./loader.cjs');

test('bulk mutations allow same-origin development localhost and only the configured live origin in production', async () => {
  const previous = {NODE_ENV: process.env.NODE_ENV, APP_URL: process.env.APP_URL};
  let writes = 0;
  const routes = createLoader({
    '@/lib/server/admin-auth': {getCurrentAdmin: async () => ({id: 'admin', role: 'owner'})},
    '@/lib/server/catalog/products': {bulkUpdateProduct: async () => {writes++;}, archiveProduct: async () => {writes++;}},
  })('@/app/api/admin/products/bulk/route');
  async function check(url, origin, expected) {
    for (const method of ['PATCH', 'POST']) {
      const before = writes;
      const headers = {'Content-Type': 'application/json'};
      if (origin !== undefined) headers.origin = origin;
      const response = await routes[method](new Request(`${url}/api/admin/products/bulk`, {method, headers, body: JSON.stringify(method === 'PATCH' ? {updates: [{id: 'one', changes: {featured: true}}]} : {ids: ['one']})}));
      assert.equal(response.status, expected, `${process.env.NODE_ENV} ${method} ${url} ${origin}`);
      assert.equal(writes - before, expected === 200 ? 1 : 0);
    }
  }
  try {
    process.env.NODE_ENV = 'development';
    process.env.APP_URL = 'https://touchtel.ca';
    for (const local of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000']) await check(local, local, 200);
    process.env.APP_URL = 'https://localhost:3000';
    await check('http://localhost:3000', 'http://localhost:3000', 200);
    for (const origin of [undefined, 'null', 'https://evil.test', 'http://localhost:3001', 'https://localhost:3000', 'https://touchtel.ca']) await check('http://localhost:3000', origin, 403);
    process.env.NODE_ENV = 'production';
    for (const live of ['https://touchtel.ca', 'https://www.touchtel.ca']) {
      process.env.APP_URL = live;
      await check(live, live, 200);
      // A reverse proxy may expose its internal bind address to Next.js.
      await check('http://0.0.0.0:3000', live, 200);
      for (const origin of [undefined, 'null', 'http://localhost:3000', 'http://touchtel.ca', live === 'https://touchtel.ca' ? 'https://www.touchtel.ca' : 'https://touchtel.ca', 'https://touchtel.ca.evil.test', 'https://evil.test']) await check(live, origin, 403);
    }
    for (const configured of [undefined, 'https://localhost:3000', 'https://evil.test', 'invalid']) {
      if (configured === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = configured;
      await check('http://localhost:3000', 'http://localhost:3000', 403);
      if (configured?.startsWith('https://')) await check(configured, configured, 403);
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
