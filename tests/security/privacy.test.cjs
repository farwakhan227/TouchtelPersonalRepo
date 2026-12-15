const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const { createHash } = require('node:crypto');
const mysql = require('mysql2/promise');
const { drizzle } = require('drizzle-orm/mysql2');
const { createLoader } = require('./loader.cjs');
const {
  closeTrackedPools,
  deleteFixture,
  endPool,
  migrationStatements,
  poolOptions,
  privacyRun,
  skipReason,
  trackPool,
} = require('./mysql.cjs');

const hash = (token) => createHash('sha256').update(token).digest('hex');
const skip = skipReason();

after(async () => {
  await closeTrackedPools();
});

async function fixture() {
  const ids = privacyRun();
  const pool = trackPool(mysql.createPool(poolOptions()));
  const owned = {
    orderIds: [ids.orderAId, ids.orderBId],
    customerIds: [ids.aliceId, ids.bobId],
    adminIds: [ids.ownerId, ids.adminId, ids.staffId],
  };
  const connection = await pool.getConnection();
  try {
    const [tables] = await connection.query("SHOW TABLES LIKE 'admins'");
    if (!tables.length) {
      for (const statement of migrationStatements()) await connection.query(statement);
    }
    await deleteFixture(connection, owned);
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 86400000).toISOString();
    for (const id of [ids.aliceId, ids.bobId]) {
      const label = id.startsWith('alice-') ? 'alice' : 'bob';
      await connection.query(
        'INSERT INTO customers (id, name, email, password_hash, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
        [id, label, `${id}@example.test`, 'unused', now, now],
      );
    }
    await connection.query(
      'INSERT INTO customer_sessions (id, customer_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
      [ids.aliceId, ids.aliceId, hash(ids.aliceSession), future, now],
    );
    await connection.query(
      'INSERT INTO customer_sessions (id, customer_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
      [ids.bobId, ids.bobId, hash(ids.bobSession), future, now],
    );
    for (const [id, role, token] of [
      [ids.ownerId, 'owner', ids.ownerSession],
      [ids.adminId, 'admin', ids.adminSession],
      [ids.staffId, 'staff', ids.staffSession],
    ]) {
      await connection.query(
        'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
        [id, role, `${id}@example.test`, 'unused', role, now, now],
      );
      await connection.query(
        'INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
        [id, id, hash(token), future, now],
      );
    }
    for (const [id, number, customerId, guest] of [
      [ids.orderAId, ids.orderNumberA, ids.aliceId, ids.guestA],
      [ids.orderBId, ids.orderNumberB, null, ids.guestB],
    ]) {
      await connection.query(
        `INSERT INTO orders (
           id, order_number, customer_id, customer_name, customer_email, customer_phone,
           address_line_1, city, region, postal_code, country, payment_method,
           subtotal_cents, delivery_cents, tax_cents, total_cents, created_at, updated_at
         ) VALUES (?, ?, ?, 'Private Customer', ?, '123456789', 'Private Address', 'Toronto', 'ON', 'A1A 1A1', 'Canada', 'etransfer', 100, 0, 0, 100, ?, ?)`,
        [id, number, customerId, `${id}@example.test`, now, now],
      );
      await connection.query(
        "INSERT INTO order_items (id, order_id, product_name, sku, unit_price_cents, quantity, line_total_cents) VALUES (?, ?, 'Private Item', ?, 100, 1, 100)",
        [`item-${id}`, id, `SKU-${id}`],
      );
      await connection.query(
        'INSERT INTO order_access_grants (id, order_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
        [`grant-${id}`, id, hash(guest), future, now],
      );
      await connection.query(
        "INSERT INTO etransfer_submissions (id, order_id, sender_name, amount_cents, reference_number, transfer_date, proof_file_path, submitted_at) VALUES (?, ?, 'Sender', 100, ?, '2026-09-27', 'private/proof.jpg', ?)",
        [`proof-${id}`, id, `REF-${id}`, now],
      );
    }
  } catch (error) {
    await deleteFixture(connection, owned).catch(() => {});
    connection.release();
    await endPool(pool);
    throw error;
  }
  connection.release();

  const cookies = new Map();
  let reads = 0;
  const load = createLoader({
    '@/db': { getDb: () => database },
    'next/headers': { cookies: async () => ({ get: (name) => cookies.has(name) ? { value: cookies.get(name) } : undefined }) },
    'node:fs/promises': { readFile: async () => { reads += 1; return Buffer.from([255, 216, 255]); } },
    'next/navigation': { notFound: () => { throw new Error('NON_DISCLOSING_404'); } },
    '@/components/site/site-header': { SiteHeader: () => null },
    '@/components/site/site-footer': { SiteFooter: () => null },
    '@/components/orders/payment-instructions': { PaymentInstructions: () => null },
    '@/components/orders/etransfer-proof-form': { EtransferProofForm: () => null },
  });
  const schema = load('@/db/schema');
  const database = drizzle(pool, { schema, mode: 'default' });
  return {
    load,
    cookies,
    ids,
    reads: () => reads,
    async close() {
      const cleanup = await pool.getConnection();
      try {
        await deleteFixture(cleanup, owned);
      } finally {
        cleanup.release();
        await endPool(pool);
      }
    },
  };
}

test('order confirmation enforces real customer sessions and hashed, order-scoped guest grants', { skip }, async (t) => {
  const f = await fixture();
  t.after(async () => { await f.close(); });
  const page = f.load('@/app/order-confirmation/[orderNumber]/page').default;
  const read = f.load('@/lib/server/orders/admin').getPublicOrder;
  const cases = [
    ['owning customer', { customer_session: f.ids.aliceSession }, f.ids.orderNumberA, true],
    ['different customer', { customer_session: f.ids.bobSession }, f.ids.orderNumberA, false],
    ['different customer with leftover grant', { customer_session: f.ids.bobSession, order_access: f.ids.guestA }, f.ids.orderNumberA, false],
    ['guest with hashed grant', { order_access: f.ids.guestB }, f.ids.orderNumberB, true],
    ['guest without grant', {}, f.ids.orderNumberB, false],
    ['forged grant', { order_access: f.ids.forgedGuest }, f.ids.orderNumberB, false],
    ['grant for different order', { order_access: f.ids.guestB }, f.ids.orderNumberA, false],
    ['sequential guess', {}, f.ids.orderNumberA, false],
    ['nonexistent number', {}, f.ids.missingNumber, false],
    ['admin cookie alone', { admin_session: f.ids.ownerSession }, f.ids.orderNumberA, false],
  ];
  for (const [name, jar, number, allowed] of cases) await t.test(name, async () => {
    f.cookies.clear();
    for (const [key, value] of Object.entries(jar)) f.cookies.set(key, value);
    if (allowed) {
      const result = await read(number);
      assert.equal(result.order.customerName, 'Private Customer');
      assert.equal(result.items[0].productName, 'Private Item');
      assert.ok(await page({ params: Promise.resolve({ orderNumber: number }) }));
    } else {
      assert.equal(await read(number), null);
      await assert.rejects(page({ params: Promise.resolve({ orderNumber: number }) }), /NON_DISCLOSING_404/);
    }
  });
});

test('financial proof GET checks payment capability or customer/guest authorization before storage', { skip }, async (t) => {
  const f = await fixture();
  t.after(async () => { await f.close(); });
  const route = f.load('@/app/api/orders/[orderNumber]/etransfer-proof/route');
  for (const [name, jar, allowed] of [
    ['owner', { admin_session: f.ids.ownerSession }, true],
    ['admin', { admin_session: f.ids.adminSession }, true],
    ['staff', { admin_session: f.ids.staffSession }, false],
    ['customer owner', { customer_session: f.ids.aliceSession }, true],
    ['other customer', { customer_session: f.ids.bobSession }, false],
    ['authorized guest', { order_access: f.ids.guestA }, true],
    ['guest without grant', {}, false],
  ]) await t.test(name, async () => {
    f.cookies.clear();
    for (const [key, value] of Object.entries(jar)) f.cookies.set(key, value);
    const before = f.reads();
    const response = await route.GET(new Request('https://example.test/proof'), { params: Promise.resolve({ orderNumber: f.ids.orderNumberA }) });
    assert.equal(response.status, allowed ? 200 : 404);
    assert.equal(f.reads() - before, allowed ? 1 : 0);
    if (allowed) assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.ok(!Buffer.from(await response.arrayBuffer()).toString().includes('private/proof.jpg'));
  });
});
