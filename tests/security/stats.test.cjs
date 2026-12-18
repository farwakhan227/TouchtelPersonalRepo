/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS matches the existing test loader. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { drizzle } = require('drizzle-orm/mysql2');
const { createLoader } = require('./loader.cjs');
const { resolveStatsPeriod, statsInteger, statsTrendBucket } = createLoader()('@/lib/admin/stats-period');

test('stats uses Toronto calendar dates, Monday weeks and inclusive custom end dates', () => {
  const now = new Date('2026-10-04T23:59:59.999Z');
  // Oct 4 evening UTC is still Oct 4 in Toronto (EDT); day starts at 04:00Z.
  assert.equal(resolveStatsPeriod({ period: 'daily' }, now).start, '2026-10-04T04:00:00.000Z');
  assert.equal(resolveStatsPeriod({ period: 'weekly' }, now).from, '2026-09-28');
  assert.equal(resolveStatsPeriod({ period: 'monthly' }, now).from, '2026-10-01');
  const leap = resolveStatsPeriod({ period: 'custom', from: '2024-02-29', to: '2024-02-29' }, now);
  assert.equal(leap.end, '2024-03-01T05:00:00.000Z');
  for (const params of [
    { from: '2026-02-29', to: '2026-03-01' },
    { from: '2026-10-05', to: '2026-10-04' },
    { from: '', to: '2026-10-04' },
  ]) assert.ok(resolveStatsPeriod({ period: 'custom', ...params }, now).error);
  assert.equal(resolveStatsPeriod({ period: 'bad' }, now).group, 'daily');
  assert.equal(resolveStatsPeriod({ period: 'weekly' }, now).group, 'weekly');
  assert.equal(resolveStatsPeriod({ period: 'custom', from: '2026-10-01', to: '2026-10-04' }, now).group, 'daily');
  // Manual From/To that diverge from a preset become custom and keep those dates.
  const overridden = resolveStatsPeriod({ period: 'daily', from: '2026-09-01', to: '2026-09-15' }, now);
  assert.equal(overridden.period, 'custom');
  assert.equal(overridden.from, '2026-09-01');
  assert.equal(overridden.to, '2026-09-15');
  assert.equal(statsInteger('12345'), 12345);
  assert.throws(() => statsInteger('9007199254740993'));
  assert.throws(() => statsInteger('1.5'));
});

test('trend buckets use Toronto calendar days, not UTC LEFT(iso, 10)', () => {
  // 03:30 UTC on Oct 5 is still Oct 4 evening in Toronto (EDT, UTC-4).
  assert.equal(statsTrendBucket('2026-10-05T03:30:00.000Z', 'daily'), '2026-10-04');
  assert.equal(statsTrendBucket('2026-10-05T03:30:00.000Z', 'weekly'), '2026-09-28');
  assert.equal(statsTrendBucket('2026-10-05T03:30:00.000Z', 'monthly'), '2026-10-01');
  // After Toronto midnight that same UTC morning lands on Oct 5.
  assert.equal(statsTrendBucket('2026-10-05T04:00:00.000Z', 'daily'), '2026-10-05');
});

test('aggregation executes bounded paid/non-cancelled queries, uses saved tax and final costs, and merges trends', async () => {
  const queries = [];
  const fixtures = [
    [[2, '18000', '22300', '2300', '2000']], [[3]],
    [['product-1', 'Saved product name', '3', '18000']], [[2, '5000', 1]],
    [['Screen repair', 2, '5000']],
    // Trend rows are raw UTC timestamps; JS buckets them to Toronto calendar days.
    [['2026-10-01T16:00:00.000Z', '18000'], ['2026-10-05T03:30:00.000Z', '2000']],
    [['2026-10-02T20:00:00.000Z', '5000']],
    [['online', 1, '10000'], ['walk-in', 1, '8000']],
    [['online', 'submitted', 1], ['walk-in', 'reviewing', 1], ['online', 'diagnosing', 1], ['walk-in', 'completed', 1], ['online', 'cancelled', 1]],
  ];
  const database = drizzle({ query: async (query, params) => {
    queries.push({ sql: query.sql, params });
    return [fixtures.shift(), []];
  } });
  let capability;
  const load = createLoader({
    '@/db': { getDb: () => ({ transaction: async work => work(database) }) },
    '@/lib/server/admin/access': { requireAdminCapability: async value => { capability = value; } },
  });
  const { getSalesStats } = load('@/lib/server/admin/stats');
  const period = resolveStatsPeriod({ period: 'monthly' }, new Date('2026-10-03T12:00:00Z'));
  const result = await getSalesStats(period);
  assert.equal(capability, 'payments');
  assert.equal(result.sales.revenue, 18000);
  assert.equal(result.sales.paid, 22300);
  assert.equal(result.sales.units, 3);
  assert.equal(result.repairs.unpriced, 1);
  // Oct 5 03:30Z is still Oct 4 Toronto, so monthly bucket stays 2026-10-01.
  assert.deepEqual(result.trend, [
    { date: '2026-10-01', products: 20000, repairs: 5000 },
  ]);
  assert.equal(result.channels.online.count, 1);
  assert.equal(result.channels.online.revenue, 10000);
  assert.equal(result.channels.walkIn.count, 1);
  assert.equal(result.channels.walkIn.revenue, 8000);
  assert.equal(result.channels.combined.count, result.sales.orders);
  assert.equal(result.channels.combined.revenue, result.sales.revenue);
  assert.equal(result.repairChannels.online, 3);
  assert.equal(result.repairChannels.walkIn, 2);
  assert.equal(result.repairChannels.total, 5);
  assert.equal(result.repairChannels.submitted, 1);
  assert.equal(result.repairChannels.pending, 1);
  assert.equal(result.repairChannels.inProgress, 1);
  assert.equal(result.repairChannels.completed, 1);
  assert.equal(result.repairChannels.cancelled, 1);
  assert.equal(queries.length, 9);
  for (const query of queries) {
    assert.ok(query.params.includes(period.start));
    assert.ok(query.params.includes(period.end));
    assert.match(query.sql, / >= \?/);
    assert.match(query.sql, / < \?/);
    assert.doesNotMatch(query.sql, /etransfer_submissions|status_history|estimated_cost/);
    assert.doesNotMatch(query.sql, /left\s*\(/i);
    if (query.sql.includes('`orders`')) {
      assert.ok(query.params.includes('paid'));
      assert.ok(query.params.includes('cancelled'));
      assert.ok(query.params.includes('CAD'));
      assert.match(query.sql, /`fulfillment_status` <> \?/);
      assert.match(query.sql, /coalesce/i);
    } else if (query.sql.includes('`source`') && query.sql.includes('created_at')) {
      assert.match(query.sql, /group by/i);
    } else assert.ok(query.params.includes('completed'));
  }
  assert.match(queries[2].sql, /tax_included.*tax_cents/);
  assert.match(queries[3].sql, /final_cost_cents/);
  assert.doesNotMatch(queries[0].sql, /join/i);
  assert.doesNotMatch(queries[5].sql, /group by/i);
  assert.doesNotMatch(queries[6].sql, /group by/i);
  await assert.rejects(getSalesStats({ ...period, error: 'Invalid' }));
});

test('stats denies access before reading the database', async () => {
  const load = createLoader({
    '@/db': { getDb: () => { throw new Error('Database must not be accessed'); } },
    '@/lib/server/admin/access': { requireAdminCapability: async () => { throw new Error('forbidden'); } },
  });
  await assert.rejects(load('@/lib/server/admin/stats').getSalesStats(resolveStatsPeriod({})), /forbidden/);
});

test('source summaries keep online and walk-in totals equal to the combined counts', () => {
  const { summarizeSalesChannels, summarizeRepairChannels } = createLoader()('@/lib/admin/source-stats');
  const sales = summarizeSalesChannels([
    { source: 'online', count: 2, revenue: 100 },
    { source: 'walk-in', count: 3, revenue: 50 },
    { source: 'other', count: 9, revenue: 9 },
  ]);
  assert.equal(sales.online.count, 2);
  assert.equal(sales.walkIn.revenue, 50);
  assert.equal(sales.combined.count, 5);
  assert.equal(sales.combined.revenue, 150);
  const repairs = summarizeRepairChannels([
    { source: 'online', status: 'submitted', count: 1 },
    { source: 'walk-in', status: 'awaiting-device', count: 2 },
    { source: 'online', status: 'awaiting-approval', count: 1 },
    { source: 'walk-in', status: 'ready-for-pickup', count: 1 },
    { source: 'online', status: 'completed', count: 4 },
    { source: 'walk-in', status: 'cancelled', count: 1 },
    { source: 'other', status: 'submitted', count: 8 },
  ]);
  assert.equal(repairs.online, 6);
  assert.equal(repairs.walkIn, 4);
  assert.equal(repairs.total, 10);
  assert.equal(repairs.pending, 2);
  assert.equal(repairs.inProgress, 2);
  assert.equal(repairs.submitted + repairs.pending + repairs.inProgress + repairs.completed + repairs.cancelled, repairs.total);
});

test('daily sale summary splits paid order totals and completed walk-in repair final costs', async () => {
  const queries = [];
  const fixtures = [
    [['online', '19000'], ['walk-in', '20000']],
    [['320000']],
    [['9000']],
  ];
  const database = drizzle({ query: async (query, params) => {
    queries.push({ sql: query.sql, params });
    return [fixtures.shift(), []];
  } });
  let capability;
  const { getDailySaleSummary } = createLoader({
    '@/db': { getDb: () => ({ transaction: async work => work(database) }) },
    '@/lib/server/admin/access': { requireAdminCapability: async value => { capability = value; } },
  })('@/lib/server/admin/stats');
  const period = resolveStatsPeriod({ period: 'daily' }, new Date('2026-11-18T12:00:00Z'));
  const result = await getDailySaleSummary(period);
  assert.equal(capability, 'payments');
  assert.equal(result.saleOnlineCents, 19000);
  assert.equal(result.saleInStoreCents, 20000);
  assert.equal(result.repairInStoreCents, 320000);
  assert.equal(result.grossCents, 359000);
  assert.equal(result.expensesCents, 9000);
  assert.equal(result.totalCents, 350000);
  assert.equal(result.channels.length, 3);
  assert.equal(queries.length, 3);
  assert.ok(queries[0].params.includes('paid'));
  assert.ok(queries[0].params.includes(period.start));
  assert.ok(queries[1].params.includes('walk-in'));
  assert.ok(queries[1].params.includes('completed'));
  assert.match(queries[2].sql, /deduct_from_stats/);
  assert.ok(queries[2].params.includes(period.from));
  assert.ok(queries[2].params.includes(period.to));
});

test('payment method summary merges walk-in tenders, repair tenders, and online checkout methods', async () => {
  const queries = [];
  const fixtures = [
    [['cash', '10000'], ['card', '20000']],
    [['etransfer', '5000']],
    [['card', '15000'], ['cod', '3000'], ['etransfer', '7000']],
    [['4000', '1500', '0']],
  ];
  const database = drizzle({ query: async (query, params) => {
    queries.push({ sql: query.sql, params });
    return [fixtures.shift(), []];
  } });
  const { getPaymentMethodSummary } = createLoader({
    '@/db': { getDb: () => ({ transaction: async work => work(database) }) },
    '@/lib/server/admin/access': { requireAdminCapability: async () => {} },
  })('@/lib/server/admin/stats');
  const period = resolveStatsPeriod({ period: 'monthly' }, new Date('2026-11-18T12:00:00Z'));
  const result = await getPaymentMethodSummary(period);
  // Ticked expenses: $4 cash and $1.50 card come off those methods only.
  const cash = result.methods.find((row) => row.key === 'cash');
  const card = result.methods.find((row) => row.key === 'card');
  const etransfer = result.methods.find((row) => row.key === 'etransfer');
  assert.equal(cash.grossCents, 13000);
  assert.equal(cash.amountCents, 9000);
  assert.equal(card.grossCents, 35000);
  assert.equal(card.amountCents, 33500);
  assert.equal(etransfer.amountCents, 12000);
  assert.equal(etransfer.expensesCents, 0);
  assert.equal(result.grossCents, 60000);
  assert.equal(result.expensesCents, 5500);
  assert.equal(result.totalCents, 54500);
  assert.equal(queries.length, 4);
  assert.match(queries[0].sql, /order_payments/);
  assert.match(queries[1].sql, /repair_payments/);
  assert.ok(queries[2].params.includes('online'));
  assert.ok(queries[2].params.includes('paid'));
  assert.match(queries[3].sql, /deduct_from_stats/);
  assert.match(queries[3].sql, /cash_cents/);
});

test('dashboard source snapshot uses the paid sales rule and current repair statuses', async () => {
  const queries = [];
  const fixtures = [
    [['online', 2, '10000'], ['walk-in', 1, '4000']],
    [['online', 'submitted', 1], ['walk-in', 'awaiting-device', 2], ['online', 'ready-for-pickup', 1], ['walk-in', 'completed', 3], ['online', 'cancelled', 1]],
  ];
  const database = drizzle({ query: async (query, params) => {
    queries.push({ sql: query.sql, params });
    return [fixtures.shift(), []];
  } });
  const { getSourceSnapshot } = createLoader({
    '@/db': { getDb: () => ({ transaction: async work => work(database) }) },
  })('@/lib/server/admin/stats');
  const result = await getSourceSnapshot();
  assert.equal(result.channels.combined.count, 3);
  assert.equal(result.channels.combined.revenue, 14000);
  assert.equal(result.repairs.online + result.repairs.walkIn, result.repairs.total);
  assert.equal(result.repairs.submitted, 1);
  assert.equal(result.repairs.pending, 2);
  assert.equal(result.repairs.inProgress, 1);
  assert.equal(result.repairs.completed, 3);
  assert.equal(result.repairs.cancelled, 1);
  assert.equal(queries.length, 2);
  assert.ok(queries[0].params.includes('paid'));
  assert.ok(queries[0].params.includes('cancelled'));
  assert.ok(queries[0].params.includes('CAD'));
  assert.doesNotMatch(queries[0].sql, /created_at|payment_paid_at/);
  assert.match(queries[1].sql, /group by/i);
  assert.equal(queries[1].params.length, 0);
});
