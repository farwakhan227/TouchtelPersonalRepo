const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { after, test } = require('node:test');
const mysql = require('mysql2/promise');
const { createLoader } = require('./loader.cjs');
const { closeTrackedPools, deleteFixture, fixtureOrderNumber, poolOptions, skipReason } = require('./mysql.cjs');

const skip = skipReason();
const load = createLoader();
const { affectedRows } = load('@/db/result');

after(async () => {
  await load('@/db').closeDb();
  await closeTrackedPools();
});

test('affected-row helper accepts mysql2 and wrapped driver results', () => {
  assert.equal(affectedRows({ affectedRows: 1 }), 1);
  assert.equal(affectedRows([{ affectedRows: 0 }]), 0);
  assert.equal(affectedRows({ rowsAffected: 2 }), 2);
  assert.equal(affectedRows(null), 0);
});

function checkoutBody(productId, email) {
  return {
    customerName: 'Concurrency Customer',
    email,
    phone: '4165550100',
    addressLine1: '123 Main Street',
    city: 'Toronto',
    region: 'ON',
    postalCode: 'A1A 1A1',
    country: 'Canada',
    paymentMethod: 'cod',
    checkoutKey: randomUUID(),
    items: [{ id: productId, quantity: 1 }],
  };
}

function orderForm(orderId, fulfillment) {
  const form = new FormData();
  form.set('orderId', orderId);
  form.set('fulfillmentStatus', fulfillment);
  form.set('paymentStatus', 'unpaid');
  form.set('internalNote', 'concurrency');
  return form;
}

async function withConnection(run) {
  const connection = await mysql.createConnection(poolOptions());
  try {
    return await run(connection);
  } finally {
    await connection.end();
  }
}

async function cleanup(connection, fixture) {
  await deleteFixture(connection, fixture);
}

test('stock cannot go below zero and a failed reservation rolls back the order', { skip }, async () => {
  const checkout = load('@/lib/server/orders/checkout');
  const productId = `stock-${randomUUID()}`;
  const email = `${productId}@example.test`;
  const now = new Date().toISOString();
  await withConnection(async (connection) => {
    try {
      await connection.query(
        `INSERT INTO products (
           id, name, slug, short_description, description, \`condition\`, price_cents, sku,
           stock_quantity, published, specifications_json, created_at, updated_at
         ) VALUES (?, 'Concurrency phone', ?, '', '', 'new', 1000, ?, 1, 1, '{}', ?, ?)`,
        [productId, productId, productId.toUpperCase(), now, now],
      );
      await connection.beginTransaction();
      await connection.query('SELECT id FROM products WHERE id = ? FOR UPDATE', [productId]);
      const orderPromise = checkout.createOrder(checkoutBody(productId, email));
      const rejected = orderPromise.then(
        () => {
          throw new Error('The order was created after the stock reservation failed.');
        },
        (error) => {
          assert.equal(error.code, 'insufficient-stock');
        },
      );
      await new Promise((resolve) => setTimeout(resolve, 400));
      await connection.query('UPDATE products SET stock_quantity = 0 WHERE id = ?', [productId]);
      await connection.commit();
      await rejected;
      const [orders] = await connection.query('SELECT COUNT(*) AS total FROM orders WHERE customer_email = ?', [email]);
      const [adjustments] = await connection.query('SELECT COUNT(*) AS total FROM inventory_adjustments WHERE product_id = ?', [productId]);
      const [stock] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(Number(orders[0].total), 0);
      assert.equal(Number(adjustments[0].total), 0);
      assert.equal(Number(stock[0].quantity), 0);
    } finally {
      try { await connection.rollback(); } catch { /* the lock transaction is already finished */ }
      await cleanup(connection, { productIds: [productId], emails: [email] });
    }
  });
});

test('two orders cannot consume the last unit of stock', { skip }, async () => {
  const checkout = load('@/lib/server/orders/checkout');
  const productId = `race-${randomUUID()}`;
  const emails = [`${productId}-a@example.test`, `${productId}-b@example.test`];
  const now = new Date().toISOString();
  await withConnection(async (connection) => {
    try {
      await connection.query(
        `INSERT INTO products (
           id, name, slug, short_description, description, \`condition\`, price_cents, sku,
           stock_quantity, published, specifications_json, created_at, updated_at
         ) VALUES (?, 'Race phone', ?, '', '', 'new', 1000, ?, 1, 1, '{}', ?, ?)`,
        [productId, productId, productId.toUpperCase(), now, now],
      );
      const results = await Promise.allSettled([
        checkout.createOrder(checkoutBody(productId, emails[0])),
        checkout.createOrder(checkoutBody(productId, emails[1])),
      ]);
      const succeeded = results.filter((result) => result.status === 'fulfilled');
      const rejected = results.filter((result) => result.status === 'rejected');
      assert.equal(succeeded.length, 1);
      assert.equal(rejected.length, 1);
      assert.equal(rejected[0].reason.code, 'insufficient-stock');
      const [stock] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      const [orders] = await connection.query(
        'SELECT id FROM orders WHERE customer_email IN (?, ?)',
        emails,
      );
      assert.equal(Number(stock[0].quantity), 0);
      assert.equal(orders.length, 1);
    } finally {
      await cleanup(connection, { productIds: [productId], emails });
    }
  });
});

test('two attempts cannot consume the same email verification token', { skip }, async () => {
  const verification = load('@/lib/server/customers/verification');
  const id = randomUUID();
  const token = `verify-${id}`;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 3600000).toISOString();
  await withConnection(async (connection) => {
    try {
      await connection.query(
        'INSERT INTO customers (id, name, email, password_hash, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
        [id, 'Verifier', `${id}@example.test`, 'unused', now, now],
      );
      await connection.query(
        'INSERT INTO customer_email_verifications (id, customer_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
        [id, id, tokenHash, future, now],
      );
      const results = await Promise.all([
        verification.consumeEmailVerification(token),
        verification.consumeEmailVerification(token),
      ]);
      assert.deepEqual(results.sort(), ['used', 'verified']);
      const [rows] = await connection.query(
        'SELECT used_at AS usedAt, (SELECT email_verified_at FROM customers WHERE id = ?) AS verifiedAt FROM customer_email_verifications WHERE id = ?',
        [id, id],
      );
      assert.ok(rows[0].usedAt);
      assert.ok(rows[0].verifiedAt);
    } finally {
      await cleanup(connection, { customerIds: [id] });
    }
  });
});

test('cancelling an order restocks once, and reopening reserves stock again', { skip }, async () => {
  const orders = load('@/lib/server/orders/admin');
  const suffix = randomUUID();
  const productId = `cancel-${suffix}`;
  const orderId = `order-${suffix}`;
  const adminId = `admin-${suffix}`;
  const now = new Date().toISOString();
  await withConnection(async (connection) => {
    try {
    await connection.query(
      'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
      [adminId, 'Concurrency Admin', `${adminId}@example.test`, 'unused', 'admin', now, now],
    );
    await connection.query(
      `INSERT INTO products (
         id, name, slug, short_description, description, \`condition\`, price_cents, sku,
         stock_quantity, published, specifications_json, created_at, updated_at
       ) VALUES (?, 'Cancel phone', ?, '', '', 'new', 1000, ?, 5, 1, '{}', ?, ?)`,
      [productId, productId, productId.toUpperCase(), now, now],
    );
    await connection.query(
      `INSERT INTO orders (
         id, order_number, customer_name, customer_email, customer_phone, address_line_1, city, region,
         postal_code, country, fulfillment_status, payment_status, payment_method, subtotal_cents,
         delivery_cents, tax_cents, total_cents, created_at, updated_at
       ) VALUES (?, ?, 'Customer', ?, '1234567890', '123 Main Street', 'Toronto', 'ON', 'A1A 1A1', 'Canada', 'pending', 'unpaid', 'cod', 2000, 0, 0, 2000, ?, ?)`,
      [orderId, fixtureOrderNumber(2097), `${orderId}@example.test`, now, now],
    );
    await connection.query(
      'INSERT INTO order_items (id, order_id, product_id, product_name, sku, unit_price_cents, quantity, line_total_cents) VALUES (?, ?, ?, ?, ?, 1000, 2, 2000)',
      [randomUUID(), orderId, productId, 'Cancel phone', productId.toUpperCase()],
    );

    await Promise.all([
      orders.updateAdminOrder(orderForm(orderId, 'cancelled'), adminId),
      orders.updateAdminOrder(orderForm(orderId, 'cancelled'), adminId),
    ]);
    const [afterCancel] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
    const [adjustments] = await connection.query(
      "SELECT COUNT(*) AS total FROM inventory_adjustments WHERE product_id = ? AND reason = 'Order cancellation'",
      [productId],
    );
    assert.equal(Number(afterCancel[0].quantity), 7);
    assert.equal(Number(adjustments[0].total), 1);

    await orders.updateAdminOrder(orderForm(orderId, 'pending'), adminId);
    const [afterReopen] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
    assert.equal(Number(afterReopen[0].quantity), 5);

    await connection.query('UPDATE products SET stock_quantity = 0 WHERE id = ?', [productId]);
    await orders.updateAdminOrder(orderForm(orderId, 'cancelled'), adminId);
    await connection.query('UPDATE products SET stock_quantity = 0 WHERE id = ?', [productId]);
    await assert.rejects(orders.updateAdminOrder(orderForm(orderId, 'pending'), adminId), (error) => error.code === 'insufficient-stock');
    const [status] = await connection.query('SELECT fulfillment_status AS status FROM orders WHERE id = ?', [orderId]);
    const [stock] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
    assert.equal(status[0].status, 'cancelled');
    assert.equal(Number(stock[0].quantity), 0);

    } finally {
      await cleanup(connection, {
        orderIds: [orderId],
        productIds: [productId],
        adminIds: [adminId],
        emails: [`${orderId}@example.test`],
      });
    }
  });
});
