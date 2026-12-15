const assert = require('node:assert/strict');
const { randomInt, randomUUID } = require('node:crypto');
const { after, test } = require('node:test');
const mysql = require('mysql2/promise');
const { createLoader } = require('./loader.cjs');
const { closeTrackedPools, deleteFixture, fixtureOrderNumber, poolOptions, skipReason } = require('./mysql.cjs');

const skip = skipReason();
const load = createLoader();

after(async () => {
  await load('@/db').closeDb();
  await closeTrackedPools();
});

function checkoutBody(productId, email, options = {}) {
  return {
    customerName: 'Business Customer',
    email,
    phone: '4165550100',
    addressLine1: '123 Main Street',
    city: 'Toronto',
    region: 'ON',
    postalCode: 'M5V 2T6',
    country: 'Canada',
    paymentMethod: options.paymentMethod || 'cod',
    checkoutKey: options.checkoutKey || randomUUID(),
    items: [{ id: productId, quantity: 1, priceCents: 1 }],
  };
}

function productForm(product, stock, baseline, name = product.name) {
  const form = new FormData();
  form.set('id', product.id);
  form.set('name', name);
  form.set('slug', product.slug);
  form.set('sku', product.sku);
  form.set('condition', 'new');
  form.set('price', '10.00');
  form.set('stockQuantity', String(stock));
  form.set('stockBaseline', String(baseline));
  form.set('lowStockThreshold', '5');
  form.set('published', '1');
  return form;
}

function orderForm(orderId, fulfillment, payment) {
  const form = new FormData();
  form.set('orderId', orderId);
  form.set('fulfillmentStatus', fulfillment);
  form.set('paymentStatus', payment);
  return form;
}

function repairForm(repairId, status, estimate = '') {
  const form = new FormData();
  form.set('repairId', repairId);
  form.set('status', status);
  form.set('estimatedCost', estimate);
  form.set('finalCost', '');
  form.set('assignedAdminId', '');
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

test('checkout binding changes when the cart or amount changes', async () => {
  const { checkoutBinding } = load('@/lib/server/orders/checkout');
  const first = await checkoutBinding([{ id: 'product-a', quantity: 1 }], 2500);
  const same = await checkoutBinding([{ id: 'product-a', quantity: 1 }], 2500);
  const quantity = await checkoutBinding([{ id: 'product-a', quantity: 2 }], 2500);
  const amount = await checkoutBinding([{ id: 'product-a', quantity: 1 }], 2600);
  assert.equal(first, same);
  assert.notEqual(first, quantity);
  assert.notEqual(first, amount);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test('a product edit does not restore stock sold while the form was open', { skip }, async () => {
  const products = load('@/lib/server/catalog/products');
  const productId = randomUUID();
  const adminId = randomUUID();
  const sku = `SKU-${productId.slice(0, 8)}`;
  const now = new Date().toISOString();
  const product = { id: productId, name: 'Race phone', slug: `race-${productId.slice(0, 8)}`, sku };
  await withConnection(async (connection) => {
    try {
      await connection.query(
        'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
        [adminId, 'Catalog Admin', `${adminId}@example.test`, 'pbkdf2$1$fixture$fixture', 'owner', now, now],
      );
      await connection.query(
        `INSERT INTO products (
           id, name, slug, short_description, description, \`condition\`, price_cents, sku,
           stock_quantity, low_stock_threshold, published, specifications_json, created_at, updated_at
         ) VALUES (?, ?, ?, '', '', 'new', 1000, ?, 10, 5, 1, '{}', ?, ?)`,
        [productId, product.name, product.slug, sku, now, now],
      );
      await connection.query('UPDATE products SET stock_quantity = 9 WHERE id = ?', [productId]);
      await products.updateProduct(productForm(product, 10, 10, 'Race phone renamed'), adminId);
      const [kept] = await connection.query('SELECT name, stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(kept[0].name, 'Race phone renamed');
      assert.equal(Number(kept[0].quantity), 9);

      await assert.rejects(
        () => products.updateProduct(productForm(product, 12, 10, 'Should not save'), adminId),
        (error) => error.code === 'stock-changed',
      );
      const [unchanged] = await connection.query('SELECT name, stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(unchanged[0].name, 'Race phone renamed');
      assert.equal(Number(unchanged[0].quantity), 9);

      await products.updateProduct(productForm(product, 11, 9), adminId);
      const [adjusted] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(Number(adjusted[0].quantity), 11);
    } finally {
      await deleteFixture(connection, { productIds: [productId], adminIds: [adminId] });
    }
  });
});

test('cash on pickup deducts stock once and a second cancellation does not restock', { skip }, async () => {
  const checkout = load('@/lib/server/orders/checkout');
  const adminOrders = load('@/lib/server/orders/admin');
  const productId = randomUUID();
  const adminId = randomUUID();
  const email = `${productId}@example.test`;
  const now = new Date().toISOString();
  await withConnection(async (connection) => {
    try {
      await connection.query(
        'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
        [adminId, 'Business Admin', `${adminId}@example.test`, 'pbkdf2$1$fixture$fixture', 'owner', now, now],
      );
      await connection.query(
        `INSERT INTO products (
           id, name, slug, short_description, description, \`condition\`, price_cents, sku,
           stock_quantity, published, specifications_json, created_at, updated_at
         ) VALUES (?, 'COD phone', ?, '', '', 'new', 1000, ?, 5, 1, '{}', ?, ?)`,
        [productId, productId, productId.slice(0, 12), now, now],
      );
      const placed = await checkout.createOrder(checkoutBody(productId, email));
      assert.match(placed.orderNumber, /^TT-\d{4}-\d{6}$/);
      const [created] = await connection.query(
        'SELECT id, payment_status AS paymentStatus, subtotal_cents AS subtotal, total_cents AS total FROM orders WHERE order_number = ?',
        [placed.orderNumber],
      );
      assert.equal(created[0].paymentStatus, 'unpaid');
      assert.equal(Number(created[0].subtotal), 1000);
      assert.equal(Number(created[0].total), 1000);
      const [afterSale] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(Number(afterSale[0].quantity), 4);

      await adminOrders.updateAdminOrder(orderForm(created[0].id, 'cancelled', 'unpaid'), adminId);
      const [restored] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(Number(restored[0].quantity), 5);
      await adminOrders.updateAdminOrder(orderForm(created[0].id, 'cancelled', 'unpaid'), adminId);
      const [still] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(Number(still[0].quantity), 5);

      await connection.query('UPDATE products SET stock_quantity = 0 WHERE id = ?', [productId]);
      await assert.rejects(
        () => adminOrders.updateAdminOrder(orderForm(created[0].id, 'pending', 'unpaid'), adminId),
        (error) => error.code === 'insufficient-stock',
      );
      const [closed] = await connection.query('SELECT fulfillment_status AS status FROM orders WHERE id = ?', [created[0].id]);
      const [empty] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(closed[0].status, 'cancelled');
      assert.equal(Number(empty[0].quantity), 0);
    } finally {
      await deleteFixture(connection, { productIds: [productId], emails: [email], adminIds: [adminId] });
    }
  });
});

test('e-transfer approval cannot mark a cancelled order paid and admin status cannot bypass proof review', { skip }, async () => {
  const payments = load('@/lib/server/payments/etransfer');
  const adminOrders = load('@/lib/server/orders/admin');
  const orderId = randomUUID();
  const adminId = randomUUID();
  const orderNumber = fixtureOrderNumber(2092);
  const now = new Date().toISOString();
  await withConnection(async (connection) => {
    try {
      await connection.query(
        'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
        [adminId, 'Payment Admin', `${adminId}@example.test`, 'pbkdf2$1$fixture$fixture', 'owner', now, now],
      );
      await connection.query(
        `INSERT INTO orders (
           id, order_number, customer_name, customer_email, customer_phone, address_line_1, city, region,
           postal_code, country, fulfillment_status, payment_status, payment_method, subtotal_cents,
           delivery_cents, tax_cents, total_cents, created_at, updated_at
         ) VALUES (?, ?, 'Transfer Customer', ?, '1234567890', '123 Main Street', 'Toronto', 'ON', 'M5V 2T6', 'Canada', 'cancelled', 'pending', 'etransfer', 1000, 0, 0, 1000, ?, ?)`,
        [orderId, orderNumber, `${orderId}@example.test`, now, now],
      );
      await connection.query(
        `INSERT INTO etransfer_submissions (
           id, order_id, sender_name, amount_cents, reference_number, transfer_date, proof_file_path, review_status, submitted_at
         ) VALUES (?, ?, 'Sender', 1000, ?, '2026-09-28', 'etransfer-proofs/fixture.jpg', 'submitted', ?)`,
        [randomUUID(), orderId, `REF-${randomInt(1, 1000000)}`, now],
      );
      await assert.rejects(
        () => payments.reviewEtransferProof(orderId, 'approve', adminId, ''),
        (error) => error.code === 'invalid-payment',
      );
      await assert.rejects(
        () => adminOrders.updateAdminOrder(orderForm(orderId, 'cancelled', 'paid'), adminId),
        (error) => error.code === 'etransfer-payment-locked',
      );
      const [order] = await connection.query('SELECT payment_status AS paymentStatus FROM orders WHERE id = ?', [orderId]);
      const [proof] = await connection.query('SELECT review_status AS reviewStatus FROM etransfer_submissions WHERE order_id = ?', [orderId]);
      assert.equal(order[0].paymentStatus, 'pending');
      assert.equal(proof[0].reviewStatus, 'submitted');
    } finally {
      await deleteFixture(connection, { orderIds: [orderId], adminIds: [adminId] });
    }
  });
});

test('repair status transitions stay on one map', () => {
  const { repairStatuses, allowedRepairTransitions, canTransitionRepair } = load('@/lib/repairs/status');
  const expected = {
    submitted: ['reviewing', 'cancelled'],
    reviewing: ['awaiting-device', 'diagnosing', 'cancelled'],
    'awaiting-device': ['diagnosing', 'cancelled'],
    diagnosing: ['awaiting-approval', 'repairing', 'cancelled'],
    'awaiting-approval': ['repairing', 'cancelled'],
    repairing: ['awaiting-parts', 'ready-for-pickup', 'cancelled'],
    'awaiting-parts': ['repairing', 'ready-for-pickup', 'cancelled'],
    'ready-for-pickup': ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
  };
  assert.deepEqual(repairStatuses, Object.keys(expected));
  for (const from of repairStatuses) {
    assert.deepEqual(allowedRepairTransitions(from), expected[from]);
    for (const to of repairStatuses) {
      assert.equal(canTransitionRepair(from, to), expected[from].includes(to));
    }
  }
});

test('repair approval requires an estimate and an owner can set any status', { skip }, async () => {
  const repairs = load('@/lib/server/repairs/bookings');
  const { canTransitionRepair } = load('@/lib/repairs/status');
  const repairId = randomUUID();
  const ownerId = randomUUID();
  const staffId = randomUUID();
  const repairNumber = `TT-R-2094-${String(randomInt(1, 1000000)).padStart(6, '0')}`;
  const raceId = randomUUID();
  const now = new Date().toISOString();
  const owner = { id: ownerId, role: 'owner', name: 'Owner', email: `${ownerId}@example.test` };
  const staff = { id: staffId, role: 'staff', name: 'Staff', email: `${staffId}@example.test` };
  assert.equal(canTransitionRepair('submitted', 'completed'), false);
  assert.equal(canTransitionRepair('diagnosing', 'awaiting-approval'), true);
  await withConnection(async (connection) => {
    try {
      await connection.query(
        'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?), (?, ?, ?, ?, ?, 1, ?, ?)',
        [ownerId, 'Owner', owner.email, 'pbkdf2$1$fixture$fixture', 'owner', now, now, staffId, 'Staff', staff.email, 'pbkdf2$1$fixture$fixture', 'staff', now, now],
      );
      await connection.query(
        `INSERT INTO repair_bookings (
           id, repair_number, customer_name, customer_email, customer_phone, device_type, brand, model,
           service_type, issue_description, urgency, status, created_at, updated_at
         ) VALUES (?, ?, 'Repair Customer', ?, '1234567890', 'phone', 'Apple', 'iPhone', 'screen', 'Cracked glass across the display', 'normal', 'submitted', ?, ?)`,
        [repairId, repairNumber, `${repairId}@example.test`, now, now],
      );
      await assert.rejects(
        () => repairs.updateAdminRepair(repairForm(repairId, 'not-a-status'), owner),
        (error) => error.code === 'invalid-status',
      );
      await repairs.updateAdminRepair(repairForm(repairId, 'completed'), owner);
      const [jumped] = await connection.query('SELECT status FROM repair_bookings WHERE id = ?', [repairId]);
      const [jumpHistory] = await connection.query('SELECT COUNT(*) AS total FROM repair_status_history WHERE repair_id = ? AND status = ?', [repairId, 'completed']);
      assert.equal(jumped[0].status, 'completed');
      assert.equal(Number(jumpHistory[0].total), 1);
      await assert.rejects(
        () => repairs.updateAdminRepair(repairForm(repairId, 'reviewing'), staff),
        (error) => error.code === 'forbidden',
      );
      await repairs.updateAdminRepair(repairForm(repairId, 'diagnosing'), owner);
      await assert.rejects(
        () => repairs.updateAdminRepair(repairForm(repairId, 'awaiting-approval', ''), owner),
        (error) => error.code === 'estimate-required',
      );
      await repairs.updateAdminRepair(repairForm(repairId, 'awaiting-approval', '129.99'), owner);
      const [estimated] = await connection.query('SELECT status, estimated_cost_cents AS cents FROM repair_bookings WHERE id = ?', [repairId]);
      assert.equal(estimated[0].status, 'awaiting-approval');
      assert.equal(Number(estimated[0].cents), 12999);
      const [beforeRepeat] = await connection.query('SELECT COUNT(*) AS total FROM repair_status_history WHERE repair_id = ?', [repairId]);
      await repairs.updateAdminRepair(repairForm(repairId, 'awaiting-approval', '129.99'), owner);
      const [afterRepeat] = await connection.query('SELECT status FROM repair_bookings WHERE id = ?', [repairId]);
      const [historyRepeat] = await connection.query('SELECT COUNT(*) AS total FROM repair_status_history WHERE repair_id = ?', [repairId]);
      assert.equal(afterRepeat[0].status, 'awaiting-approval');
      assert.equal(Number(historyRepeat[0].total), Number(beforeRepeat[0].total));

      const raceNumber = `TT-R-2093-${String(randomInt(1, 1000000)).padStart(6, '0')}`;
      await connection.query(
        `INSERT INTO repair_bookings (
           id, repair_number, customer_name, customer_email, customer_phone, device_type, brand, model,
           service_type, issue_description, urgency, status, created_at, updated_at
         ) VALUES (?, ?, 'Race Customer', ?, '1234567890', 'phone', 'Apple', 'iPhone', 'screen', 'Cracked glass across the display', 'normal', 'submitted', ?, ?)`,
        [raceId, raceNumber, `${raceId}@example.test`, now, now],
      );
      const raced = await Promise.allSettled([
        repairs.updateAdminRepair(repairForm(raceId, 'reviewing'), owner),
        repairs.updateAdminRepair(repairForm(raceId, 'reviewing'), owner),
      ]);
      assert.equal(raced.filter((item) => item.status === 'fulfilled').length, 2);
      const [racedRow] = await connection.query('SELECT status FROM repair_bookings WHERE id = ?', [raceId]);
      const [racedHistory] = await connection.query('SELECT COUNT(*) AS total FROM repair_status_history WHERE repair_id = ? AND status = ?', [raceId, 'reviewing']);
      assert.equal(racedRow[0].status, 'reviewing');
      assert.equal(Number(racedHistory[0].total), 1);
    } finally {
      await connection.query('DELETE FROM repair_status_history WHERE repair_id IN (?, ?)', [repairId, raceId]);
      await connection.query('DELETE FROM repair_bookings WHERE id IN (?, ?)', [repairId, raceId]);
      await deleteFixture(connection, { adminIds: [ownerId, staffId] });
    }
  });
});

test('an inactive category cannot be assigned to a new product and duplicate slugs are auto-suffixed', { skip }, async () => {
  const catalog = load('@/lib/server/catalog/products');
  const categoryId = randomUUID();
  const adminId = randomUUID();
  const now = new Date().toISOString();
  await withConnection(async (connection) => {
    try {
      await connection.query(
        'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
        [adminId, 'Catalog Admin', `${adminId}@example.test`, 'pbkdf2$1$fixture$fixture', 'owner', now, now],
      );
      await connection.query(
        'INSERT INTO categories (id, name, slug, sort_order, active, created_at, updated_at) VALUES (?, ?, ?, 0, 0, ?, ?)',
        [categoryId, 'Inactive phones', `inactive-${categoryId.slice(0, 8)}`, now, now],
      );
      const form = new FormData();
      form.set('name', 'Blocked phone');
      form.set('slug', `blocked-${categoryId.slice(0, 8)}`);
      form.set('sku', `BLK-${categoryId.slice(0, 8)}`);
      form.set('condition', 'new');
      form.set('price', '10.00');
      form.set('stockQuantity', '0');
      form.set('categoryId', categoryId);
      await assert.rejects(() => catalog.createProduct(form, adminId), (error) => error.code === 'invalid-category');
      form.set('categoryId', '');
      form.set('price', '-1');
      await assert.rejects(() => catalog.createProduct(form, adminId), (error) => error.code === 'invalid-price');
      form.set('price', '10.00');
      await catalog.createProduct(form, adminId);
      // Same slug auto-suffixes; duplicate SKU still rejects.
      await assert.rejects(() => catalog.createProduct(form, adminId), (error) => error.code === 'duplicate-sku');
      const baseSlug = `blocked-${categoryId.slice(0, 8)}`;
      const [rows] = await connection.query('SELECT COUNT(*) AS total FROM products WHERE slug = ?', [baseSlug]);
      assert.equal(Number(rows[0].total), 1);
      form.set('sku', `BLK2-${categoryId.slice(0, 8)}`);
      await catalog.createProduct(form, adminId);
      const [suffixed] = await connection.query('SELECT COUNT(*) AS total FROM products WHERE slug = ?', [`${baseSlug}-2`]);
      assert.equal(Number(suffixed[0].total), 1);
    } finally {
      const [products] = await connection.query('SELECT id FROM products WHERE sku IN (?, ?)', [
        `BLK-${categoryId.slice(0, 8)}`,
        `BLK2-${categoryId.slice(0, 8)}`,
      ]);
      await deleteFixture(connection, { productIds: products.map((row) => row.id), adminIds: [adminId] });
      await connection.query('DELETE FROM categories WHERE id = ?', [categoryId]);
    }
  });
});

async function insertStockedProduct(connection, productId, name) {
  const now = new Date().toISOString();
  await connection.query(
    `INSERT INTO products (
       id, name, slug, short_description, description, \`condition\`, price_cents, sku,
       stock_quantity, published, specifications_json, created_at, updated_at
     ) VALUES (?, ?, ?, '', '', 'new', 1000, ?, 5, 1, '{}', ?, ?)`,
    [productId, name, productId, productId, now, now],
  );
}

test('the same COD checkout attempt creates one order and deducts stock once', { skip }, async () => {
  const checkout = load('@/lib/server/orders/checkout');
  const productId = randomUUID();
  const email = `cod-key-${productId.slice(0, 8)}@example.test`;
  const key = randomUUID();
  await withConnection(async (connection) => {
    try {
      await insertStockedProduct(connection, productId, 'COD key phone');
      const body = checkoutBody(productId, email, { checkoutKey: key });
      const [first, second] = await Promise.all([
        checkout.createOrder(body),
        checkout.createOrder(body),
      ]);
      assert.equal(first.orderNumber, second.orderNumber);
      assert.equal([first.reused, second.reused].filter(Boolean).length, 1);
      const [rows] = await connection.query('SELECT id, checkout_key AS checkoutKey FROM orders WHERE customer_email = ?', [email]);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].checkoutKey, key);
      const [items] = await connection.query('SELECT COUNT(*) AS total FROM order_items WHERE order_id = ?', [rows[0].id]);
      const [history] = await connection.query('SELECT COUNT(*) AS total FROM order_status_history WHERE order_id = ?', [rows[0].id]);
      const [adjustments] = await connection.query('SELECT COUNT(*) AS total FROM inventory_adjustments WHERE product_id = ?', [productId]);
      const [stock] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(Number(items[0].total), 1);
      assert.equal(Number(history[0].total), 1);
      assert.equal(Number(adjustments[0].total), 1);
      assert.equal(Number(stock[0].quantity), 4);

      const again = await checkout.createOrder(checkoutBody(productId, email));
      assert.notEqual(again.orderNumber, first.orderNumber);
      assert.equal(again.reused, false);
      const [after] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      const [all] = await connection.query('SELECT COUNT(*) AS total FROM orders WHERE customer_email = ?', [email]);
      assert.equal(Number(after[0].quantity), 3);
      assert.equal(Number(all[0].total), 2);
    } finally {
      await deleteFixture(connection, { productIds: [productId], emails: [email] });
    }
  });
});

test('the same E-Transfer checkout attempt creates one pending order and deducts stock once', { skip }, async () => {
  const checkout = load('@/lib/server/orders/checkout');
  const productId = randomUUID();
  const email = `etransfer-key-${productId.slice(0, 8)}@example.test`;
  const key = randomUUID();
  await withConnection(async (connection) => {
    try {
      await insertStockedProduct(connection, productId, 'E-Transfer key phone');
      const body = checkoutBody(productId, email, { paymentMethod: 'etransfer', checkoutKey: key });
      const [first, second] = await Promise.all([
        checkout.createOrder(body),
        checkout.createOrder(body),
      ]);
      assert.equal(first.orderNumber, second.orderNumber);
      assert.equal([first.reused, second.reused].filter(Boolean).length, 1);
      const [rows] = await connection.query(
        'SELECT id, payment_method AS method, payment_status AS status FROM orders WHERE customer_email = ?',
        [email],
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].method, 'etransfer');
      assert.equal(rows[0].status, 'pending');
      const [items] = await connection.query('SELECT COUNT(*) AS total FROM order_items WHERE order_id = ?', [rows[0].id]);
      const [history] = await connection.query('SELECT COUNT(*) AS total FROM order_status_history WHERE order_id = ?', [rows[0].id]);
      const [stock] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      assert.equal(Number(items[0].total), 1);
      assert.equal(Number(history[0].total), 1);
      assert.equal(Number(stock[0].quantity), 4);

      const again = await checkout.createOrder(checkoutBody(productId, email, { paymentMethod: 'etransfer' }));
      assert.notEqual(again.orderNumber, first.orderNumber);
      assert.equal(again.reused, false);
      const [after] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      const [all] = await connection.query(
        'SELECT COUNT(*) AS total FROM orders WHERE customer_email = ? AND payment_status = ?',
        [email, 'pending'],
      );
      assert.equal(Number(after[0].quantity), 3);
      assert.equal(Number(all[0].total), 2);
    } finally {
      await deleteFixture(connection, { productIds: [productId], emails: [email] });
    }
  });
});

test('a repeated Stripe payment intent reuses the paid order without deducting stock again', { skip }, async () => {
  const checkout = load('@/lib/server/orders/checkout');
  const productId = randomUUID();
  const email = `card-key-${productId.slice(0, 8)}@example.test`;
  const providerPaymentId = `pi_${randomUUID().replace(/-/g, '')}`;
  await withConnection(async (connection) => {
    try {
      await insertStockedProduct(connection, productId, 'Card key phone');
      const body = checkoutBody(productId, email, { paymentMethod: 'card' });
      delete body.checkoutKey;
      const payment = { method: 'card', status: 'paid', provider: 'stripe', providerPaymentId };
      const first = await checkout.createOrder(body, null, payment);
      const second = await checkout.createOrder(body, null, payment);
      assert.equal(first.reused, false);
      assert.equal(second.reused, true);
      assert.equal(first.orderNumber, second.orderNumber);
      const [rows] = await connection.query(
        'SELECT payment_status AS status, checkout_key AS checkoutKey FROM orders WHERE customer_email = ?',
        [email],
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].status, 'paid');
      assert.equal(rows[0].checkoutKey, null);
      const [stock] = await connection.query('SELECT stock_quantity AS quantity FROM products WHERE id = ?', [productId]);
      const [adjustments] = await connection.query('SELECT COUNT(*) AS total FROM inventory_adjustments WHERE product_id = ?', [productId]);
      assert.equal(Number(stock[0].quantity), 4);
      assert.equal(Number(adjustments[0].total), 1);
    } finally {
      await deleteFixture(connection, { productIds: [productId], emails: [email] });
    }
  });
});

test('default categories and brands seed once and rename laptop without a new id', { skip }, async () => {
  const { seedCatalogDefaults } = load('@/lib/server/catalog/defaults');
  const { defaultCategories, defaultBrands } = load('@/lib/catalog/defaults');
  await withConnection(async (connection) => {
    const [productsBefore] = await connection.query('SELECT id, category_id AS categoryId FROM products ORDER BY id');
    const [laptopBefore] = await connection.query("SELECT id FROM categories WHERE slug = 'laptop' LIMIT 1");
    await seedCatalogDefaults();
    await seedCatalogDefaults();
    const slugs = defaultCategories.map((item) => item.slug);
    const [categories] = await connection.query(
      `SELECT slug, COUNT(*) AS total FROM categories WHERE slug IN (${slugs.map(() => '?').join(',')}) GROUP BY slug`,
      slugs,
    );
    assert.equal(categories.length, slugs.length);
    for (const row of categories) assert.equal(Number(row.total), 1);
    const [oldLaptop] = await connection.query("SELECT COUNT(*) AS total FROM categories WHERE slug = 'laptop'");
    assert.equal(Number(oldLaptop[0].total), 0);
    if (laptopBefore[0]) {
      const [renamed] = await connection.query('SELECT slug, name FROM categories WHERE id = ?', [laptopBefore[0].id]);
      assert.equal(renamed[0].slug, 'laptops');
      assert.equal(renamed[0].name, 'Laptops');
    }
    const brandSlugs = defaultBrands.map((item) => item[1]);
    const [brands] = await connection.query(
      `SELECT slug, COUNT(*) AS total FROM brands WHERE slug IN (${brandSlugs.map(() => '?').join(',')}) GROUP BY slug`,
      brandSlugs,
    );
    assert.equal(brands.length, brandSlugs.length);
    for (const row of brands) assert.equal(Number(row.total), 1);
    const [productsAfter] = await connection.query('SELECT id, category_id AS categoryId FROM products ORDER BY id');
    assert.deepEqual(productsAfter, productsBefore);
  });
});
