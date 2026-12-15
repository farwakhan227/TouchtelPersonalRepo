const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
const { drizzle } = require('drizzle-orm/mysql2');
const { createLoader } = require('./loader.cjs');
const { poolOptions, skipReason, fixtureOrderNumber, deleteFixture } = require('./mysql.cjs');

test('MySQL guest conversion scopes access, avoids duplicates and unlocks history only after verification', { skip: skipReason() }, async t => {
  const pool = mysql.createPool(poolOptions());
  const connection = await pool.getConnection();
  const suffix = randomUUID();
  const email = `guest-${suffix}@example.test`;
  const ids = [randomUUID(), randomUUID()];
  const numbers = [fixtureOrderNumber(2093), fixtureOrderNumber(2093)];
  const jar = new Map();
  let database;
  const sent = [];
  const load = createLoader({
    '@/db': { getDb: () => database },
    'next/headers': { cookies: async () => ({ get: name => jar.has(name) ? { value: jar.get(name) } : undefined }) },
    '@/lib/server/public-url': {
      publicOrigin: () => 'https://example.test',
      publicURL: (path) => new URL(path, 'https://example.test/'),
    },
    '@/lib/server/payments/config': { emailDeliveryConfig: () => null },
    '@/lib/server/customers/verification': { requestEmailVerification: async (...args) => sent.push(args) },
  });
  database = drizzle(pool, { schema: load('@/db/schema'), mode: 'default' });
  t.after(async () => {
    try { await deleteFixture(connection, { orderIds: ids, emails: [email] }); }
    finally { connection.release(); await pool.end(); }
  });
  const now = new Date().toISOString();
  for (let i = 0; i < 2; i++) await connection.query(`INSERT INTO orders (id, order_number, customer_name, customer_email, customer_phone, address_line_1, city, region, postal_code, country, payment_method, subtotal_cents, delivery_cents, tax_cents, total_cents, created_at, updated_at) VALUES (?, ?, 'Guest', ?, '4165550199', '1 Test Street', 'Toronto', 'ON', 'M1V 5P6', 'Canada', 'cod', 100, 0, 0, 100, ?, ?)`, [ids[i], numbers[i], email, now, now]);
  const previousEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  const response = { cookies: { set: (name, value) => jar.set(name, value) } };
  const convert = load('@/lib/server/customers/guest-conversion').convertGuest;
  const auth = load('@/lib/server/customer-auth');
  const access = load('@/lib/server/payments/etransfer');
  let customerId = '';
  try {
  const guest = await convert('order', numbers[0], response, new Request('https://example.test/api/checkout'));
  const [rows] = await connection.query('SELECT id, email_verified_at FROM customers WHERE email = ?', [email]);
  assert.equal(rows.length, 1);
  customerId = rows[0].id;
  assert.equal(rows[0].email_verified_at, null);
  assert.equal(await auth.getCurrentCustomer(), null);
  assert.equal(jar.get(auth.GUEST_SESSION_COOKIE), undefined);
  assert.equal(jar.get(auth.CUSTOMER_SESSION_COOKIE), undefined);
  const token = new URL(guest.accountUrl).searchParams.get('token');
  assert.match(token, /^acct\./);
  jar.set('order_access', await access.grantOrderAccess(numbers[0]));
  assert.equal(await access.canAccessOrder(ids[0]), true);
  assert.equal(await access.canAccessOrder(ids[1]), false, 'old resource cannot be read by matching email');
  const linkApi = load('@/lib/server/customers/guest-account-link');
  const preview = await linkApi.previewGuestAccountLink(token);
  assert.equal(preview.status, 'ready');
  assert.equal(preview.email, email);
  await assert.rejects(() => linkApi.setGuestAccountPassword(token, 'short', 'short'), /invalid-password/);
  const activated = await linkApi.setGuestAccountPassword(token, 'correct-horse', 'correct-horse');
  assert.equal(activated.status, 'activated');
  assert.equal(activated.email, email);
  assert.equal((await linkApi.setGuestAccountPassword(token, 'correct-horse', 'correct-horse')).status, 'used');
  assert.equal(jar.get(auth.CUSTOMER_SESSION_COOKIE), undefined);
  const [verifiedRow] = await connection.query('SELECT email_verified_at FROM customers WHERE id = ?', [customerId]);
  assert.ok(verifiedRow[0].email_verified_at);
  const secondCookies = [];
  const second = await convert('order', numbers[1], { cookies: { set: (name) => secondCookies.push(name) } }, new Request('https://example.test/api/checkout'));
  assert.equal(second.accountUrl, undefined);
  assert.equal(secondCookies.includes(auth.CUSTOMER_SESSION_COOKIE), false);
  assert.equal(secondCookies.includes(auth.GUEST_SESSION_COOKIE), false);
  const [again] = await connection.query('SELECT id FROM customers WHERE email = ?', [email]);
  assert.equal(again.length, 1);
  assert.equal(sent.length, 0);
  assert.equal(await access.canAccessOrder(ids[1]), false, 'history stays locked until the customer signs in');
  const verificationLoad = createLoader({
    '@/db': { getDb: () => database },
    'next/headers': { cookies: async () => ({ get: name => jar.has(name) ? { value: jar.get(name) } : undefined }) },
    '@/lib/server/public-url': { publicOrigin: () => 'https://example.test' },
    '@/lib/server/payments/config': { emailDeliveryConfig: () => null },
  });
  const verification = verificationLoad('@/lib/server/customers/verification');
  const link = await verification.requestEmailVerification(customerId, 'https://example.test', true);
  assert.ok(link.previewUrl);
  const endpoint = verificationLoad('@/app/api/customer/verify-email/route');
  const verified = await endpoint.GET(new Request(link.previewUrl));
  assert.equal(verified.status, 303);
  assert.equal(verified.headers.get('location'), 'https://example.test/account');
  const cookies = verified.headers.getSetCookie();
  const full = cookies.find(line => line.startsWith('customer_session='));
  assert.ok(full);
  jar.set(auth.CUSTOMER_SESSION_COOKIE, full.split(';')[0].slice('customer_session='.length));
  assert.equal((await endpoint.GET(new Request(link.previewUrl))).status, 400, 'magic link is single-use');
  assert.equal((await auth.getCurrentCustomer()).id, customerId);
  assert.equal(await access.canAccessOrder(ids[1]), true);
  } finally {
    process.env.NODE_ENV = previousEnv;
  }
});
