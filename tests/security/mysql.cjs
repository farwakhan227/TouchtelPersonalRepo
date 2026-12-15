const fs = require('node:fs');
const path = require('node:path');
const { randomInt, randomUUID } = require('node:crypto');
const { root } = require('./loader.cjs');

loadEnvFile('.env');
loadEnvFile('.env.local');

const pools = new Set();

function loadEnvFile(filename) {
  const filePath = path.resolve(root, filename);
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === '') process.env[key] = value;
  }
}

function databaseName() {
  const configured = process.env.DB_NAME?.trim();
  if (configured) return configured;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return '';
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    return '';
  }
}

function assertTestDatabase() {
  const name = databaseName();
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to modify database "${name || '(unset)'}". Tests only write to a database whose name ends with _test.`);
  }
  return name;
}

function skipReason() {
  const name = databaseName();
  const configured = Boolean((process.env.DB_HOST && process.env.DB_USER && name) || process.env.DATABASE_URL);
  if (!configured) return 'MySQL is not configured. Set DB_HOST, DB_NAME, and DB_USER, or DATABASE_URL.';
  if (!name.endsWith('_test')) return `Refusing to use database "${name || '(unset)'}". The database name must end with _test.`;
  return false;
}

function poolOptions() {
  assertTestDatabase();
  const connectionLimit = Number(process.env.DB_POOL_SIZE || 10);
  const shared = {
    waitForConnections: true,
    connectionLimit,
    enableKeepAlive: false,
    charset: 'utf8mb4',
    multipleStatements: true,
  };
  if (process.env.DB_HOST) {
    return {
      ...shared,
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME,
    };
  }
  return { ...shared, uri: process.env.DATABASE_URL };
}

function migrationStatements() {
  const directory = path.join(root, 'drizzle');
  return fs.readdirSync(directory)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .flatMap((file) => fs.readFileSync(path.join(directory, file), 'utf8')
      .split(/--> statement-breakpoint/)
      .map((statement) => statement.trim())
      .filter((statement) => statement && !statement.startsWith('--')));
}

function trackPool(pool) {
  pools.add(pool);
  return pool;
}

async function endPool(pool) {
  if (!pool || !pools.has(pool)) return;
  pools.delete(pool);
  await pool.end();
}

async function closeTrackedPools() {
  const open = [...pools];
  pools.clear();
  for (const pool of open) {
    await pool.end();
  }
}

function placeholders(values) {
  return values.map(() => '?').join(', ');
}

async function deleteByIds(connection, table, column, ids) {
  if (!ids.length) return;
  await connection.query(`DELETE FROM \`${table}\` WHERE \`${column}\` IN (${placeholders(ids)})`, ids);
}

async function orderIdsForEmails(connection, emails) {
  if (!emails.length) return [];
  const [rows] = await connection.query(
    `SELECT id FROM orders WHERE customer_email IN (${placeholders(emails)})`,
    emails,
  );
  return rows.map((row) => row.id);
}

async function ensureAdminPasswordOtps(connection) {
  const [rows] = await connection.query("SHOW TABLES LIKE 'admin_password_otps'");
  if (rows.length) return;
  await connection.query(`CREATE TABLE \`admin_password_otps\` (
    \`id\` varchar(80) NOT NULL,
    \`admin_id\` varchar(80) NOT NULL,
    \`code_hash\` varchar(255) NOT NULL,
    \`proof_hash\` varchar(64),
    \`attempts\` int NOT NULL DEFAULT 0,
    \`expires_at\` varchar(32) NOT NULL,
    \`verified_at\` varchar(32),
    \`used_at\` varchar(32),
    \`created_at\` varchar(32) NOT NULL,
    CONSTRAINT \`admin_password_otps_id\` PRIMARY KEY(\`id\`),
    CONSTRAINT \`admin_password_otps_proof_hash_unique\` UNIQUE(\`proof_hash\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await connection.query('ALTER TABLE `admin_password_otps` ADD CONSTRAINT `admin_password_otps_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action');
  await connection.query('CREATE INDEX `admin_password_otps_admin_id_idx` ON `admin_password_otps` (`admin_id`)');
}

async function ensureCustomerPasswordOtps(connection) {
  const [rows] = await connection.query("SHOW TABLES LIKE 'customer_password_otps'");
  if (rows.length) return;
  await connection.query(`CREATE TABLE \`customer_password_otps\` (
    \`id\` varchar(80) NOT NULL,
    \`customer_id\` varchar(80) NOT NULL,
    \`code_hash\` varchar(255) NOT NULL,
    \`proof_hash\` varchar(64),
    \`attempts\` int NOT NULL DEFAULT 0,
    \`expires_at\` varchar(32) NOT NULL,
    \`verified_at\` varchar(32),
    \`used_at\` varchar(32),
    \`created_at\` varchar(32) NOT NULL,
    CONSTRAINT \`customer_password_otps_id\` PRIMARY KEY(\`id\`),
    CONSTRAINT \`customer_password_otps_proof_hash_unique\` UNIQUE(\`proof_hash\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await connection.query('ALTER TABLE `customer_password_otps` ADD CONSTRAINT `customer_password_otps_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE cascade ON UPDATE no action');
  await connection.query('CREATE INDEX `customer_password_otps_customer_id_idx` ON `customer_password_otps` (`customer_id`)');
}

async function deleteFixture(connection, fixture) {
  assertTestDatabase();
  await ensureCustomerPasswordOtps(connection);
  await ensureAdminPasswordOtps(connection);
  const orderIds = [...new Set([...(fixture.orderIds ?? []), ...(await orderIdsForEmails(connection, fixture.emails ?? []))])];
  const productIds = fixture.productIds ?? [];
  const customerIds = fixture.customerIds ?? [];
  const adminIds = fixture.adminIds ?? [];
  await deleteByIds(connection, 'etransfer_submissions', 'order_id', orderIds);
  await deleteByIds(connection, 'order_access_grants', 'order_id', orderIds);
  await deleteByIds(connection, 'order_items', 'order_id', orderIds);
  await deleteByIds(connection, 'order_status_history', 'order_id', orderIds);
  await deleteByIds(connection, 'orders', 'id', orderIds);
  await deleteByIds(connection, 'inventory_adjustments', 'product_id', productIds);
  await deleteByIds(connection, 'product_images', 'product_id', productIds);
  await deleteByIds(connection, 'products', 'id', productIds);
  await deleteByIds(connection, 'customer_email_verifications', 'customer_id', customerIds);
  await deleteByIds(connection, 'customer_password_otps', 'customer_id', customerIds);
  await deleteByIds(connection, 'customer_sessions', 'customer_id', customerIds);
  await deleteByIds(connection, 'customers', 'id', customerIds);
  await deleteByIds(connection, 'admin_password_otps', 'admin_id', adminIds);
  await deleteByIds(connection, 'admin_sessions', 'admin_id', adminIds);
  await deleteByIds(connection, 'admin_password_reset_tokens', 'admin_id', adminIds);
  await deleteByIds(connection, 'admin_email_change_tokens', 'admin_id', adminIds);
  await deleteByIds(connection, 'admin_security_events', 'admin_id', adminIds);
  await deleteByIds(connection, 'admin_invitations', 'invited_by_admin_id', adminIds);
  await deleteByIds(connection, 'admins', 'id', adminIds);
}

function fixtureOrderNumber(year) {
  return `TT-${year}-${String(randomInt(1, 1000000)).padStart(6, '0')}`;
}

function privacyRun() {
  const run = randomUUID();
  let orderNumberA = fixtureOrderNumber(2099);
  let orderNumberB = fixtureOrderNumber(2099);
  while (orderNumberB === orderNumberA) orderNumberB = fixtureOrderNumber(2099);
  return {
    run,
    aliceId: `alice-${run}`,
    bobId: `bob-${run}`,
    ownerId: `owner-${run}`,
    adminId: `admin-${run}`,
    staffId: `staff-${run}`,
    orderAId: `oa-${run}`,
    orderBId: `ob-${run}`,
    orderNumberA,
    orderNumberB,
    missingNumber: 'TT-1900-000001',
    aliceSession: `alice-session-${run}`,
    bobSession: `bob-session-${run}`,
    ownerSession: `owner-session-${run}`,
    adminSession: `admin-session-${run}`,
    staffSession: `staff-session-${run}`,
    guestA: `guest-a-${run}`,
    guestB: `guest-b-${run}`,
    forgedGuest: `forged-guest-${run}`,
  };
}

module.exports = {
  assertTestDatabase,
  closeTrackedPools,
  databaseName,
  deleteFixture,
  endPool,
  fixtureOrderNumber,
  migrationStatements,
  poolOptions,
  privacyRun,
  skipReason,
  trackPool,
};
