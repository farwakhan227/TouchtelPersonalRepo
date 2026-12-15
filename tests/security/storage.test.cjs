const assert = require('node:assert/strict');
const { randomInt, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const mysql = require('mysql2/promise');
const { createLoader } = require('./loader.cjs');
const {
  assertTestDatabase,
  closeTrackedPools,
  deleteFixture,
  poolOptions,
  skipReason,
  trackPool,
} = require('./mysql.cjs');

const storageDir = path.join(os.tmpdir(), `fyp-storage-${randomUUID()}`);
process.env.STORAGE_ROOT = storageDir;

const jar = new Map();
const load = createLoader({
  'next/headers': {
    cookies: async () => ({
      get(name) {
        const value = jar.get(name);
        return value == null ? undefined : { name, value };
      },
    }),
  },
});

const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function imageFile(bytes, name, type) {
  return new File([bytes], name, { type });
}

function productForm(slug, plan, files) {
  const form = new FormData();
  form.set('name', 'Storage Phone');
  form.set('slug', slug);
  form.set('sku', slug);
  form.set('condition', 'new');
  form.set('price', '12.00');
  form.set('stockQuantity', '0');
  form.set('published', '1');
  form.set('imagePlan', JSON.stringify(plan));
  for (const file of files) form.append('uploads', file);
  return form;
}

test('filesystem storage keeps product, repair, and proof files isolated', { skip: skipReason() || false }, async (t) => {
  assertTestDatabase();
  await fs.mkdir(storageDir, { recursive: true });
  const pool = trackPool(mysql.createPool(poolOptions()));
  const connection = await pool.getConnection();
  const run = randomUUID();
  const now = new Date().toISOString();
  const expires = '2099-01-01T00:00:00.000Z';
  const repairEmail = `repair-${run}@example.test`;
  const customerEmail = `customer-${run}@example.test`;
  const orderEmail = `order-${run}@example.test`;
  const productIds = [];
  const orderId = randomUUID();
  const customerId = randomUUID();
  const ownerId = randomUUID();
  const staffId = randomUUID();
  let repairId = null;
  const session = load('@/lib/server/session');
  const catalog = load('@/lib/server/catalog/products');
  const storefront = load('@/lib/catalog/storefront');
  const repairs = load('@/lib/server/repairs/bookings');
  const proofs = load('@/lib/server/payments/etransfer');
  const storage = load('@/lib/server/storage');
  const media = load('@/app/media/products/[filename]/route');
  const photoRoute = load('@/app/api/repairs/[repairNumber]/photo/route');
  const proofRoute = load('@/app/api/orders/[orderNumber]/etransfer-proof/route');

  t.after(async () => {
    jar.clear();
    if (repairId) {
      await connection.query('DELETE FROM repair_status_history WHERE repair_id = ?', [repairId]);
      await connection.query('DELETE FROM repair_access_grants WHERE repair_id = ?', [repairId]);
      await connection.query('DELETE FROM repair_bookings WHERE id = ?', [repairId]);
    }
    await deleteFixture(connection, {
      orderIds: [orderId],
      productIds,
      customerIds: [customerId],
      adminIds: [ownerId, staffId],
      emails: [repairEmail, customerEmail, orderEmail],
    });
    connection.release();
    await closeTrackedPools();
    await load('@/db').closeDb();
    await fs.rm(storageDir, { recursive: true, force: true });
  });

  await storage.writeStorageFile('products', ['move-aa.jpg'], jpeg);
  await storage.writeStorageFile('products', ['move-bb.jpg'], jpeg);
  await assert.rejects(storage.moveStorageFile('products', ['move-aa.jpg'], ['move-bb.jpg']));
  await storage.deleteStorageFile('products', ['move-bb.jpg']);
  await storage.moveStorageFile('products', ['move-aa.jpg'], ['move-cc.jpg']);
  assert.equal(await storage.storageFileExists('products', ['move-aa.jpg']), false);
  assert.equal(await storage.storageFileExists('products', ['move-cc.jpg']), true);
  await storage.deleteStorageFile('products', ['move-cc.jpg']);

  const oneSlug = `one-${run.slice(0, 8)}`;
  const onePath = await catalog.createProduct(productForm(oneSlug, [
    { kind: 'new', altText: 'Front', isPrimary: true },
  ], [imageFile(jpeg, 'front.jpg', 'image/jpeg')]), 'unused-admin');
  const oneId = onePath.split('/').pop();
  productIds.push(oneId);
  const oneEditor = await catalog.getProductEditor(oneId);
  assert.equal(oneEditor.images.length, 1);
  assert.equal(Boolean(oneEditor.images[0].isPrimary), true);
  assert.match(oneEditor.images[0].imageUrl, /^\/media\/products\/.+\.jpg$/);

  const manySlug = `many-${run.slice(0, 8)}`;
  const manyPath = await catalog.createProduct(productForm(manySlug, [
    { kind: 'new', altText: 'Front', isPrimary: false },
    { kind: 'new', altText: 'Back', isPrimary: true },
  ], [
    imageFile(jpeg, 'front.jpg', 'image/jpeg'),
    imageFile(png, 'back.png', 'image/png'),
  ]), 'unused-admin');
  const manyId = manyPath.split('/').pop();
  productIds.push(manyId);
  const created = await catalog.getProductEditor(manyId);
  assert.equal(created.images.length, 2);
  const primary = created.images.find((image) => image.isPrimary);
  const secondary = created.images.find((image) => !image.isPrimary);
  assert.match(primary.imageUrl, /\.png$/);
  const shown = await storefront.getPublicProduct(manySlug);
  assert.equal(shown.images[0].url, primary.imageUrl);
  assert.equal(shown.images.length, 2);
  const filename = primary.imageUrl.split('/').pop();
  const served = await media.GET(new Request('https://example.test/media'), { params: Promise.resolve({ filename }) });
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  const servedBytes = Buffer.from(await served.arrayBuffer());
  const persisted = await fs.readFile(path.join(storageDir, 'products', filename));
  assert.equal(Buffer.compare(servedBytes, persisted), 0);
  assert.equal(persisted.includes(storageDir), false);

  const edit = productForm(manySlug, [
    { kind: 'existing', id: primary.id, altText: 'Back', isPrimary: true },
  ], []);
  edit.set('id', manyId);
  edit.set('stockBaseline', '0');
  await catalog.updateProduct(edit, 'unused-admin');
  const edited = await catalog.getProductEditor(manyId);
  assert.equal(edited.images.length, 1);
  assert.equal(edited.images[0].id, primary.id);
  await assert.rejects(fs.access(path.join(storageDir, 'products', secondary.imageUrl.split('/').pop())));

  const before = await fs.readdir(path.join(storageDir, 'products'));
  const rejectedSlug = `bad-${run.slice(0, 8)}`;
  const huge = new Uint8Array(5 * 1024 * 1024 + 1);
  huge.set(jpeg.subarray(0, 3));
  await assert.rejects(
    catalog.createProduct(productForm(rejectedSlug, [{ kind: 'new', altText: '', isPrimary: true }], [imageFile(jpeg, '../secret.jpg', 'image/jpeg')]), 'unused-admin'),
    (error) => error.code === 'image-type',
  );
  await assert.rejects(
    catalog.createProduct(productForm(rejectedSlug, [{ kind: 'new', altText: '', isPrimary: true }], [imageFile(jpeg, 'photo.jpg.php', 'image/jpeg')]), 'unused-admin'),
    (error) => error.code === 'image-type',
  );
  await assert.rejects(
    catalog.createProduct(productForm(rejectedSlug, [{ kind: 'new', altText: '', isPrimary: true }], [imageFile(Uint8Array.from([0x47, 0x49, 0x46, 0x38]), 'anim.gif', 'image/gif')]), 'unused-admin'),
    (error) => error.code === 'image-type',
  );
  await assert.rejects(
    catalog.createProduct(productForm(rejectedSlug, [{ kind: 'new', altText: '', isPrimary: true }], [imageFile(huge, 'big.jpg', 'image/jpeg')]), 'unused-admin'),
    (error) => error.code === 'image-too-large',
  );
  assert.deepEqual(await fs.readdir(path.join(storageDir, 'products')), before);

  const booking = new FormData();
  booking.set('device', 'Mobile Phone');
  booking.set('brand', 'Apple');
  booking.set('model', 'iPhone');
  booking.set('service', 'Battery Replacement');
  booking.set('urgency', 'Standard');
  booking.set('issue', 'Battery drains very quickly now');
  booking.set('name', 'Storage Guest');
  booking.set('phone', '4165550100');
  booking.set('email', repairEmail);
  booking.set('photo', imageFile(jpeg, 'device.jpg', 'image/jpeg'));
  jar.clear();
  const booked = await repairs.createRepairBooking(booking, null);
  const [repairRows] = await connection.query('SELECT id, photo_path FROM repair_bookings WHERE repair_number = ?', [booked.repairNumber]);
  repairId = repairRows[0].id;
  assert.match(repairRows[0].photo_path, /^[A-Za-z0-9-]+\/[A-Za-z0-9-]+\.jpg$/);
  const photoFile = path.join(storageDir, 'repairs', ...repairRows[0].photo_path.split('/'));
  assert.equal(Buffer.compare(await fs.readFile(photoFile), Buffer.from(jpeg)), 0);

  const photoContext = { params: Promise.resolve({ repairNumber: booked.repairNumber }) };
  const hidden = await photoRoute.GET(new Request('https://example.test/photo'), photoContext);
  assert.equal(hidden.status, 404);
  jar.set('repair_access', booked.accessToken);
  const guestPhoto = await photoRoute.GET(new Request('https://example.test/photo'), photoContext);
  assert.equal(guestPhoto.status, 200);
  assert.equal(guestPhoto.headers.get('cache-control'), 'private, no-store');
  assert.equal(Buffer.compare(Buffer.from(await guestPhoto.arrayBuffer()), Buffer.from(jpeg)), 0);

  const customerToken = 'customer-token-' + run;
  await connection.query(
    'INSERT INTO customers (id, name, email, password_hash, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
    [customerId, 'Other Customer', customerEmail, 'not-used', now, now],
  );
  await connection.query(
    'INSERT INTO customer_sessions (id, customer_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    [randomUUID(), customerId, await session.hashSessionToken(customerToken), expires, now],
  );
  jar.clear();
  jar.set('customer_session', customerToken);
  assert.equal((await photoRoute.GET(new Request('https://example.test/photo'), photoContext)).status, 404);

  const ownerToken = 'owner-token-' + run;
  const staffToken = 'staff-token-' + run;
  await connection.query(
    'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?), (?, ?, ?, ?, ?, 1, ?, ?)',
    [
      ownerId, 'Owner', `owner-${run}@example.test`, 'not-used', 'owner', now, now,
      staffId, 'Staff', `staff-${run}@example.test`, 'not-used', 'staff', now, now,
    ],
  );
  await connection.query(
    'INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)',
    [
      randomUUID(), ownerId, await session.hashSessionToken(ownerToken), expires, now,
      randomUUID(), staffId, await session.hashSessionToken(staffToken), expires, now,
    ],
  );
  jar.clear();
  jar.set('admin_session', ownerToken);
  const adminPhoto = await photoRoute.GET(new Request('https://example.test/photo'), photoContext);
  assert.equal(adminPhoto.status, 200);
  assert.equal(adminPhoto.headers.get('cache-control'), 'private, no-store');

  const badPhoto = new FormData();
  badPhoto.set('device', 'Mobile Phone');
  badPhoto.set('brand', 'Apple');
  badPhoto.set('model', 'iPhone');
  badPhoto.set('service', 'Battery Replacement');
  badPhoto.set('urgency', 'Standard');
  badPhoto.set('issue', 'Battery drains very quickly now');
  badPhoto.set('name', 'Storage Guest');
  badPhoto.set('phone', '4165550100');
  badPhoto.set('email', repairEmail);
  badPhoto.set('photo', imageFile(jpeg, '../device.jpg', 'image/jpeg'));
  jar.clear();
  await assert.rejects(repairs.createRepairBooking(badPhoto, null), (error) => error.code === 'photo-type');

  const orderNumber = `TT-2098-${String(randomInt(1, 1000000)).padStart(6, '0')}`;
  const guestToken = 'guest-token-' + run;
  await connection.query(
    `INSERT INTO orders (
      id, order_number, customer_name, customer_email, customer_phone, address_line_1, city, region, postal_code, country,
      fulfillment_status, payment_status, payment_method, payment_currency, subtotal_cents, delivery_cents, tax_cents, total_cents, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending', 'etransfer', 'CAD', 1200, 0, 0, 1200, ?, ?)`,
    [orderId, orderNumber, 'Proof Guest', orderEmail, '4165550199', '1 Test Street', 'Toronto', 'ON', 'A1A 1A1', 'Canada', now, now],
  );
  await connection.query(
    'INSERT INTO order_access_grants (id, order_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    [randomUUID(), orderId, await session.hashSessionToken(guestToken), new Date(Date.now() + 7 * 86400000).toISOString(), now],
  );
  const badProof = new FormData();
  badProof.set('senderName', 'Proof Guest');
  badProof.set('senderEmail', orderEmail);
  badProof.set('referenceNumber', `REF2-${run.slice(0, 8)}`);
  badProof.set('amount', '12.00');
  badProof.set('transferDate', now.slice(0, 10));
  badProof.set('proof', imageFile(png, '../proof.png', 'image/png'));
  jar.clear();
  jar.set('order_access', guestToken);
  await assert.rejects(proofs.submitEtransferProof(orderNumber, badProof, null), (error) => error.code === 'proof-type');
  const proofForm = new FormData();
  proofForm.set('senderName', 'Proof Guest');
  proofForm.set('senderEmail', orderEmail);
  proofForm.set('referenceNumber', `REF-${run.slice(0, 8)}`);
  proofForm.set('amount', '12.00');
  proofForm.set('transferDate', now.slice(0, 10));
  proofForm.set('proof', imageFile(png, 'proof.png', 'image/png'));
  jar.set('order_access', guestToken);
  await proofs.submitEtransferProof(orderNumber, proofForm, null);
  const [proofRows] = await connection.query('SELECT proof_file_path FROM etransfer_submissions WHERE order_id = ?', [orderId]);
  assert.match(proofRows[0].proof_file_path, /^[A-Za-z0-9-]+\/[A-Za-z0-9-]+\.png$/);
  const proofFile = path.join(storageDir, 'etransfer-proofs', ...proofRows[0].proof_file_path.split('/'));
  assert.equal(Buffer.compare(await fs.readFile(proofFile), Buffer.from(png)), 0);
  const proofContext = { params: Promise.resolve({ orderNumber }) };
  jar.clear();
  assert.equal((await proofRoute.GET(new Request('https://example.test/proof'), proofContext)).status, 404);
  jar.set('order_access', guestToken);
  const guestProof = await proofRoute.GET(new Request('https://example.test/proof'), proofContext);
  assert.equal(guestProof.status, 200);
  assert.equal(guestProof.headers.get('cache-control'), 'private, no-store');
  assert.equal(Buffer.compare(Buffer.from(await guestProof.arrayBuffer()), Buffer.from(png)), 0);
  jar.clear();
  jar.set('admin_session', staffToken);
  assert.equal((await proofRoute.GET(new Request('https://example.test/proof'), proofContext)).status, 404);
  jar.set('admin_session', ownerToken);
  const ownerProof = await proofRoute.GET(new Request('https://example.test/proof'), proofContext);
  assert.equal(ownerProof.status, 200);
  assert.equal(ownerProof.headers.get('cache-control'), 'private, no-store');
  jar.clear();
  jar.set('customer_session', customerToken);
  assert.equal((await proofRoute.GET(new Request('https://example.test/proof'), proofContext)).status, 404);
});
