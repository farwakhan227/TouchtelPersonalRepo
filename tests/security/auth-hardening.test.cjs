const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
const { drizzle } = require('drizzle-orm/mysql2');
const { createLoader } = require('./loader.cjs');
const {
  closeTrackedPools,
  deleteFixture,
  endPool,
  fixtureOrderNumber,
  migrationStatements,
  poolOptions,
  skipReason,
  trackPool,
} = require('./mysql.cjs');

const skip = skipReason();

after(async () => {
  await closeTrackedPools();
});

test('customer rate limits and guest grant expiry', { skip }, async (t) => {
  const run = randomUUID();
  const pool = trackPool(mysql.createPool(poolOptions()));
  const jar = new Map();
  let database;
  const load = createLoader({
    '@/db': { getDb: () => database },
    'next/headers': {
      cookies: async () => ({ get: (name) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
    },
  });
  const schema = load('@/db/schema');
  database = drizzle(pool, { schema, mode: 'default' });
  const connection = await pool.getConnection();
  const ratePairs = [];
  const customerIds = [];
  const orderId = `grant-order-${run}`;
  const repairId = `grant-repair-${run}`;
  const orderNumber = fixtureOrderNumber(2094);
  const email = `limit-${run}@example.test`;
  const otherEmail = `limit-other-${run}@example.test`;

  async function cleanup() {
    const session = load('@/lib/server/session');
    const hashes = [];
    for (const [action, subject] of ratePairs) {
      hashes.push(await session.hashSessionToken(`${action}:${String(subject).trim().toLowerCase()}`));
    }
    if (hashes.length) {
      await connection.query(
        `DELETE FROM admin_rate_limits WHERE subject_hash IN (${hashes.map(() => '?').join(', ')})`,
        hashes,
      );
    }
    await connection.query('DELETE FROM repair_access_grants WHERE repair_id = ?', [repairId]);
    await connection.query('DELETE FROM repair_bookings WHERE id = ?', [repairId]);
    await deleteFixture(connection, {
      orderIds: [orderId],
      customerIds,
      emails: [email, otherEmail],
    });
  }

  t.after(async () => {
    try {
      await cleanup();
    } finally {
      connection.release();
      await endPool(pool);
    }
  });

  const [tables] = await connection.query("SHOW TABLES LIKE 'admins'");
  if (!tables.length) {
    for (const statement of migrationStatements()) await connection.query(statement);
  }
  const [orderColumn] = await connection.query("SHOW COLUMNS FROM order_access_grants LIKE 'expires_at'");
  const [repairColumn] = await connection.query("SHOW COLUMNS FROM repair_access_grants LIKE 'expires_at'");
  assert.equal(orderColumn.length, 1);
  assert.equal(repairColumn.length, 1);
  assert.equal(orderColumn[0].Null, 'NO');
  assert.equal(repairColumn[0].Null, 'NO');

  const limits = load('@/lib/server/admin/rate-limit');
  const login = load('@/app/api/customer/login/route');
  const register = load('@/app/api/customer/register/route');
  const passwords = load('@/lib/server/password');
  const passwordHash = await passwords.hashPassword('Phase5-Auth-Pass-A');
  const now = new Date().toISOString();
  const customerId = randomUUID();
  customerIds.push(customerId);
  await connection.query(
    'INSERT INTO customers (id, name, email, phone, password_hash, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
    [customerId, 'Limit Customer', email, '4165550100', passwordHash, now, now],
  );

  const loginAddress = '203.0.113.31';
  const otherAddress = '203.0.113.32';
  const accountKey = limits.customerAccountKey(loginAddress, email);
  ratePairs.push(['customer-login', accountKey], ['customer-login-ip', loginAddress], ['customer-login', limits.customerAccountKey(otherAddress, email)], ['customer-login-ip', otherAddress]);
  for (let attempt = 0; attempt < limits.rateLimits['customer-login'].max; attempt += 1) {
    assert.ok(await limits.claimRateLimit('customer-login', accountKey));
  }
  assert.equal(await limits.claimRateLimit('customer-login', accountKey), null);
  const blocked = await login.POST(jsonRequest('/api/customer/login', loginAddress, { email, password: 'not-the-password' }));
  assert.equal(blocked.status, 429);
  const blockedBody = await blocked.json();
  assert.equal(blockedBody.error, 'limited');
  assert.notEqual(blockedBody.error, 'wrong-password');
  assert.notEqual(blockedBody.error, 'unknown-email');
  const otherNetwork = await login.POST(jsonRequest('/api/customer/login', otherAddress, { email, password: 'not-the-password' }));
  assert.equal(otherNetwork.status, 401);
  assert.equal((await otherNetwork.json()).error, 'wrong-password');

  const registerAddress = '203.0.113.41';
  const freshAddress = '203.0.113.42';
  ratePairs.push(['customer-register', registerAddress], ['customer-register', freshAddress]);
  const created = await register.POST(jsonRequest('/api/customer/register', registerAddress, {
    name: 'Registered Customer',
    email: otherEmail,
    phone: '4165550199',
    password: 'Phase5-Auth-Pass-A',
    confirmPassword: 'Phase5-Auth-Pass-A',
  }));
  assert.equal(created.status, 200);
  const [createdRows] = await connection.query('SELECT id FROM customers WHERE email = ?', [otherEmail]);
  customerIds.push(createdRows[0].id);
  for (let attempt = 1; attempt < limits.rateLimits['customer-register'].max; attempt += 1) {
    assert.ok(await limits.claimRateLimit('customer-register', registerAddress));
  }
  const registerBlocked = await register.POST(jsonRequest('/api/customer/register', registerAddress, {
    name: 'Registered Customer',
    email: `again-${run}@example.test`,
    phone: '4165550199',
    password: 'Phase5-Auth-Pass-A',
    confirmPassword: 'Phase5-Auth-Pass-A',
  }));
  assert.equal(registerBlocked.status, 429);
  assert.equal((await registerBlocked.json()).error, 'limited');
  const sameEmailOtherNetwork = await register.POST(jsonRequest('/api/customer/register', freshAddress, {
    name: 'Registered Customer',
    email: otherEmail,
    phone: '4165550199',
    password: 'Phase5-Auth-Pass-A',
    confirmPassword: 'Phase5-Auth-Pass-A',
  }));
  assert.equal(sameEmailOtherNetwork.status, 409);
  assert.equal((await sameEmailOtherNetwork.json()).error, 'email-taken');

  const concurrentSubject = `concurrent-${run}@example.test`;
  ratePairs.push(['forgot-password', concurrentSubject]);
  const concurrentMax = limits.rateLimits['forgot-password'].max;
  const concurrent = await Promise.all(Array.from({ length: concurrentMax + 15 }, () => limits.allowAdminAttempt('forgot-password', concurrentSubject)));
  const allowed = concurrent.filter(Boolean).length;
  const session = load('@/lib/server/session');
  const concurrentHash = await session.hashSessionToken(`forgot-password:${concurrentSubject}`);
  const [concurrentRows] = await connection.query(
    'SELECT COUNT(*) AS total FROM admin_rate_limits WHERE action = ? AND subject_hash = ?',
    ['forgot-password', concurrentHash],
  );
  assert.equal(allowed, concurrentMax);
  assert.equal(Number(concurrentRows[0].total), concurrentMax);
  await connection.query('UPDATE admin_rate_limits SET created_at = ? WHERE action = ? AND subject_hash = ?', [
    '2000-01-01T00:00:00.000Z',
    'forgot-password',
    concurrentHash,
  ]);
  assert.equal(await limits.allowAdminAttempt('forgot-password', concurrentSubject), true);

  await connection.query(
    `INSERT INTO orders (
       id, order_number, customer_name, customer_email, customer_phone,
       address_line_1, city, region, postal_code, country, payment_method,
       subtotal_cents, delivery_cents, tax_cents, total_cents, created_at, updated_at
     ) VALUES (?, ?, 'Grant Customer', ?, '4165550100', '1 Test Street', 'Toronto', 'ON', 'A1A 1A1', 'Canada', 'etransfer', 100, 0, 0, 100, ?, ?)`,
    [orderId, orderNumber, email, now, now],
  );
  await connection.query(
    `INSERT INTO repair_bookings (
       id, repair_number, customer_name, customer_email, customer_phone,
       device_type, brand, model, service_type, issue_description, urgency, status, created_at, updated_at
     ) VALUES (?, ?, 'Grant Customer', ?, '4165550100', 'phone', 'Brand', 'Model', 'screen', 'cracked', 'normal', 'submitted', ?, ?)`,
    [repairId, `TT-R-2094-${String(run.replace(/\D/g, '').slice(0, 6) || '100001').padStart(6, '0').slice(0, 6)}`, `${repairId}@example.test`, now, now],
  );
  const orders = load('@/lib/server/payments/etransfer');
  const repairs = load('@/lib/server/repairs/access');
  const orderToken = await orders.grantOrderAccess(orderNumber);
  const repairToken = await repairs.grantRepairAccess(repairId);
  const [orderGrant] = await connection.query('SELECT token_hash, expires_at FROM order_access_grants WHERE order_id = ?', [orderId]);
  const [repairGrant] = await connection.query('SELECT token_hash, expires_at FROM repair_access_grants WHERE repair_id = ?', [repairId]);
  assert.notEqual(orderGrant[0].token_hash, orderToken);
  assert.notEqual(repairGrant[0].token_hash, repairToken);
  assert.ok(orderGrant[0].expires_at > new Date().toISOString());
  assert.ok(repairGrant[0].expires_at > new Date().toISOString());
  jar.set('order_access', orderToken);
  jar.set('repair_access', repairToken);
  assert.equal(await orders.canAccessOrder(orderId), true);
  assert.equal(await repairs.hasRepairAccessGrant(repairId), true);
  await connection.query('UPDATE order_access_grants SET expires_at = ? WHERE order_id = ?', ['2000-01-01T00:00:00.000Z', orderId]);
  await connection.query('UPDATE repair_access_grants SET expires_at = ? WHERE repair_id = ?', ['2000-01-01T00:00:00.000Z', repairId]);
  assert.equal(await orders.canAccessOrder(orderId), false);
  assert.equal(await repairs.hasRepairAccessGrant(repairId), false);
});

function jsonRequest(path, address, body) {
  return new Request(`http://internal.proxy:3000${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': address },
    body: JSON.stringify(body),
  });
}
