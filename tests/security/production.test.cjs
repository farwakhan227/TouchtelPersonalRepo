const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createLoader } = require('./loader.cjs');

function environment(t, value) {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = value;
  t.after(() => { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; });
}

test('catalog failure never returns demo products outside development; checkout fails closed', async t => {
  environment(t, 'production');
  const load = createLoader({
    '@/db': { getDb: () => { throw new Error('Simulated unavailable database'); } },
  });
  const catalog = load('@/lib/catalog/storefront');
  await assert.rejects(catalog.getStorefrontCatalog(), /Simulated unavailable database/);
  await assert.rejects(catalog.getPublicProduct('iphone-15-pro'), /Simulated unavailable database/);
  const checkout = load('@/lib/server/orders/checkout');
  await assert.rejects(checkout.createOrder({}), error => error.code === 'unavailable');
  process.env.NODE_ENV = 'development';
  const demo = await catalog.getStorefrontCatalog();
  assert.ok(demo.length > 0);
  await assert.rejects(checkout.loadCheckout({
    customerName: 'Customer', email: 'customer@example.test', phone: '4165550100',
    addressLine1: '123 Main Street', city: 'Toronto', region: 'ON', postalCode: 'A1A 1A1', country: 'Canada',
    paymentMethod: 'cod', checkoutKey: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', items: [{ id: demo[0].id, quantity: 1 }],
  }), /Simulated unavailable database/);
  delete process.env.NODE_ENV;
  await assert.rejects(catalog.getStorefrontCatalog(), /Simulated unavailable database/);
});

test('storage rejects traversal and does not expose a caller-chosen path', async () => {
  const load = createLoader();
  const storage = load('@/lib/server/storage');
  for (const segment of ['..', '../secret.jpg', '/etc/passwd', 'C:\\Windows\\secret.jpg', 'file.jpg.php', 'pending/photo.jpg']) {
    assert.throws(() => storage.resolveStoragePath('products', segment));
  }
  assert.equal(storage.storageSegments('../repairs/photo.jpg'), null);
  assert.equal(storage.storageSegments('/etc/passwd'), null);
  assert.equal(await storage.readStorageFile('repairs', ['..', 'photo.jpg']), null);
  assert.equal(await load('@/lib/server/repairs/photo-storage').readRepairPhoto('pending/photo.jpg'), null);
  assert.equal(await load('@/lib/server/payments/proof-storage').readEtransferProof('pending/photo.jpg'), null);
});

test('production rejects forged staging headers before parsing forms or creating records', async t => {
  environment(t, 'production');
  const load = createLoader({
    '@/db': { getDb: () => { throw new Error('Database must not be reached'); } },
    'next/headers': { cookies: async () => { throw new Error('Session must not be reached'); } },
  });
  const proofs = load('@/app/api/orders/[orderNumber]/etransfer-proof/route');
  const repairs = load('@/app/api/repairs/route');
  for (const header of ['x-proof-relative-path', 'x-proof-file-stored']) {
    const response = await proofs.POST(new Request('https://example.test/proof', { method: 'POST', headers: { [header]: 'pending/forged.jpg' } }), { params: Promise.resolve({ orderNumber: 'TT-2026-000001' }) });
    assert.equal(response.status, 400);
    assert.ok(!(await response.text()).includes('pending/'));
  }
  for (const header of ['x-repair-photo-path', 'x-repair-photo-stored']) {
    const response = await repairs.POST(new Request('https://example.test/repairs', { method: 'POST', headers: { [header]: 'pending/forged.jpg' } }));
    assert.equal(response.status, 400);
  }
  await assert.rejects(load('@/lib/server/payments/etransfer').submitEtransferProof('TT-2026-000001', new FormData(), 'pending/forged.jpg'), error => error.code === 'proof-unavailable');
  await assert.rejects(load('@/lib/server/repairs/bookings').createRepairBooking(new FormData(), 'pending/forged.jpg'), error => error.code === 'unavailable');
});

test('filesystem storage never falls back to a localhost upload bridge', async t => {
  environment(t, 'production');
  const previousFetch = global.fetch;
  let fetches = 0;
  global.fetch = async () => { fetches++; return new Response(null, { status: 204 }); };
  t.after(() => { global.fetch = previousFetch; });
  const denied = async () => { throw new Error('EPERM'); };
  const load = createLoader({
    'node:fs/promises': { mkdir: denied, readFile: denied, writeFile: denied, rename: denied, unlink: denied, access: denied },
    '@/db': { getDb: () => { throw new Error('Unexpected database access'); } },
  });
  const proof = load('@/lib/server/payments/proof-storage');
  const photo = load('@/lib/server/repairs/photo-storage');
  const products = load('@/lib/server/catalog/images');
  assert.equal(await proof.saveEtransferProof('order-1', 'proof-1', new Uint8Array([255, 216, 255]), 'jpg'), null);
  assert.equal(await proof.readEtransferProof('order-1/proof-1.jpg'), null);
  await proof.removeEtransferProof('order-1/proof-1.jpg');
  assert.equal(await photo.saveRepairPhoto('repair-1', new Uint8Array([255, 216, 255]), 'jpg'), null);
  assert.equal(await photo.readRepairPhoto('repair-1/photo.jpg'), null);
  await photo.removeRepairPhoto('repair-1/photo.jpg');
  await products.removeStoredProductImage('/media/products/test-01-1234567890123-abcd1234.jpg');
  await products.removeStoredProductImage('/assets/product/test-01-1234567890123-abcd1234.jpg');
  const formData = new FormData();
  formData.set('imagePlan', JSON.stringify([{ kind: 'stored', imageUrl: '/media/products/test-01-1234567890123-abcd1234.jpg' }]));
  await assert.rejects(products.applyProductImages({ productId: 'product', slug: 'product', formData, redirectTo: '/admin/products', fallbackAlt: 'Product' }), error => error.code === 'invalid-images');
  process.env.NODE_ENV = 'development';
  assert.equal(await proof.saveEtransferProof('order-1', 'proof-1', new Uint8Array([255, 216, 255]), 'jpg'), null);
  assert.equal(fetches, 0);
});

test('stripe accepts only a matching test or live key pair', () => {
  const previous = {
    secret: process.env.STRIPE_SECRET_KEY,
    publishable: process.env.STRIPE_PUBLISHABLE_KEY,
  };
  const payments = createLoader()('@/lib/server/payments/config');
  function setKeys(secret, publishable) {
    if (secret == null) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = secret;
    if (publishable == null) delete process.env.STRIPE_PUBLISHABLE_KEY;
    else process.env.STRIPE_PUBLISHABLE_KEY = publishable;
  }
  try {
    setKeys(null, null);
    assert.equal(payments.stripeConfig(), null);
    setKeys('sk_test_example', 'pk_test_example');
    assert.equal(payments.stripeConfig().mode, 'test');
    const available = payments.paymentAvailability();
    assert.equal(available.card, true);
    assert.equal(available.stripePublishableKey, 'pk_test_example');
    assert.equal(Object.hasOwn(available, 'secretKey'), false);
    setKeys('sk_live_example', 'pk_live_example');
    assert.equal(payments.stripeConfig().mode, 'live');
    setKeys('rk_test_example', 'pk_test_example');
    assert.equal(payments.stripeConfig().mode, 'test');
    setKeys('rk_live_example', 'pk_live_example');
    assert.equal(payments.stripeConfig().mode, 'live');
    setKeys('rk_live_example', 'pk_test_example');
    assert.throws(() => payments.stripeConfig(), /matching pair/);
    setKeys('sk_test_example', 'pk_live_example');
    assert.throws(() => payments.stripeConfig(), /matching pair/);
    setKeys('sk_live_example', 'pk_test_example');
    assert.throws(() => payments.stripeConfig(), /matching pair/);
    setKeys('sk_test_example', null);
    assert.throws(() => payments.stripeConfig(), /matching pair/);
  } finally {
    setKeys(previous.secret, previous.publishable);
  }
});

test('admin redirects stay relative when the request host is 0.0.0.0', async () => {
  const origin = 'https://lightslategray-dunlin-460308.hostingersite.com';
  const previous = { APP_URL: process.env.APP_URL, NODE_ENV: process.env.NODE_ENV };
  process.env.APP_URL = origin;
  process.env.NODE_ENV = 'production';
  const load = createLoader({
    '@/lib/server/admin-auth': {
      ADMIN_SESSION_COOKIE: 'admin_session',
      adminSessionCookieOptions: () => ({ httpOnly: true, path: '/', sameSite: 'lax', secure: true }),
      authenticateAdmin: async (_email, password) => (password === 'correct-password' ? { id: 'admin-1', role: 'owner' } : null),
      createAdminSession: async () => 'session-token',
      destroyAdminSession: async () => {},
      getCurrentAdmin: async () => null,
    },
    '@/lib/server/admin/rate-limit': {
      claimRateLimit: async () => 'claim-1',
      releaseRateLimit: async () => {},
    },
  });
  function assertPublic(location, expected) {
    assert.equal(location, expected);
    assert.doesNotMatch(location, /0\.0\.0\.0/);
    assert.doesNotMatch(location, /localhost/);
    assert.doesNotMatch(location, /:3000/);
  }
  try {
    const login = load('@/app/api/admin/login/route');
    const logout = load('@/app/api/admin/logout/route');
    const access = load('@/lib/server/admin/access');
    const internal = 'http://0.0.0.0:3000';
    const successBody = new FormData();
    successBody.set('email', 'owner@example.test');
    successBody.set('password', 'correct-password');
    const success = await login.POST(new Request(`${internal}/api/admin/login`, { method: 'POST', body: successBody }));
    assert.equal(success.status, 303);
    assertPublic(success.headers.get('location'), '/admin');

    const invalidBody = new FormData();
    invalidBody.set('email', 'owner@example.test');
    invalidBody.set('password', 'wrong-password');
    const invalid = await login.POST(new Request(`${internal}/api/admin/login`, { method: 'POST', body: invalidBody }));
    assert.equal(invalid.status, 303);
    assertPublic(invalid.headers.get('location'), '/admin/login?error=invalid');

    const signedOut = await logout.POST(new Request(`${internal}/api/admin/logout`, { method: 'POST' }));
    assert.equal(signedOut.status, 303);
    assertPublic(signedOut.headers.get('location'), '/admin/login');

    const expired = await access.requireApiCapability(new Request(`${internal}/admin`), 'dashboard');
    assertPublic(expired.denied.headers.get('location'), '/admin/login');
  } finally {
    if (previous.APP_URL == null) delete process.env.APP_URL;
    else process.env.APP_URL = previous.APP_URL;
    if (previous.NODE_ENV == null) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.NODE_ENV;
  }
});

test('repair booking redirect stays a same-origin path when APP_URL is another host', async () => {
  const origin = 'https://lightslategray-dunlin-460308.hostingersite.com';
  const previous = { APP_URL: process.env.APP_URL, NODE_ENV: process.env.NODE_ENV };
  process.env.APP_URL = origin;
  process.env.NODE_ENV = 'production';
  const load = createLoader({
    '@/lib/server/repairs/bookings': {
      createRepairBooking: async () => ({
        customerId: 'customer-1',
        repairNumber: 'TT-R-2026-000014',
        accessToken: 'a'.repeat(32),
      }),
    },
  });
  try {
    const repairs = load('@/app/api/repairs/route');
    const response = await repairs.POST(new Request('http://0.0.0.0:3000/api/repairs', { method: 'POST', body: new FormData() }));
    assert.equal(response.status, 303);
    const location = response.headers.get('location');
    assert.equal(location, '/account/repairs/TT-R-2026-000014?submitted=1');
    assert.doesNotMatch(location, /0\.0\.0\.0|localhost|127\.0\.0\.1|hostingersite|https?:/);
    assert.match(response.headers.get('set-cookie') ?? '', /repair_access=/);
  } finally {
    if (previous.APP_URL == null) delete process.env.APP_URL;
    else process.env.APP_URL = previous.APP_URL;
    if (previous.NODE_ENV == null) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.NODE_ENV;
  }
});

test('customer logout redirect uses APP_URL when the request host is 0.0.0.0', async () => {
  const origin = 'https://lightslategray-dunlin-460308.hostingersite.com';
  const previous = { APP_URL: process.env.APP_URL, NODE_ENV: process.env.NODE_ENV };
  let destroyed = 0;
  const load = createLoader({
    '@/lib/server/customer-auth': {
      CUSTOMER_SESSION_COOKIE: 'customer_session',
      customerSessionCookieOptions: () => ({ httpOnly: true, path: '/', sameSite: 'lax', secure: true }),
      destroyCustomerSession: async () => { destroyed += 1; },
    },
  });
  try {
    process.env.APP_URL = origin;
    process.env.NODE_ENV = 'production';
    const logout = load('@/app/api/customer/logout/route');
    const response = await logout.POST(new Request('http://0.0.0.0:3000/api/customer/logout', { method: 'POST' }));
    assert.equal(response.status, 303);
    const location = response.headers.get('location');
    assert.equal(location, `${origin}/login`);
    assert.doesNotMatch(location, /0\.0\.0\.0|localhost|127\.0\.0\.1/);
    assert.equal(destroyed, 1);
    const cookie = response.headers.get('set-cookie') ?? '';
    assert.match(cookie, /customer_session=/);
    assert.match(cookie, /Max-Age=0/i);

    delete process.env.APP_URL;
    process.env.NODE_ENV = 'development';
    const local = await logout.POST(new Request('http://localhost:3000/api/customer/logout', { method: 'POST' }));
    assert.equal(local.status, 303);
    assert.equal(local.headers.get('location'), 'http://localhost:3000/login');
    assert.doesNotMatch(local.headers.get('location') ?? '', /0\.0\.0\.0/);
    assert.equal(destroyed, 2);
    assert.match(local.headers.get('set-cookie') ?? '', /customer_session=/);
    assert.match(local.headers.get('set-cookie') ?? '', /Max-Age=0/i);

    process.env.NODE_ENV = 'production';
    await assert.rejects(
      () => logout.POST(new Request('http://0.0.0.0:3000/api/customer/logout', { method: 'POST' })),
      /APP_URL is required in production/,
    );
  } finally {
    if (previous.APP_URL == null) delete process.env.APP_URL;
    else process.env.APP_URL = previous.APP_URL;
    if (previous.NODE_ENV == null) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.NODE_ENV;
  }
});
