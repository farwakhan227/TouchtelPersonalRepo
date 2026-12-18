/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS matches the existing test loader. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { drizzle } = require('drizzle-orm/mysql2');
const { createLoader } = require('./loader.cjs');

function setup() {
  const queries = [];
  const database = drizzle({ query: async (query, params) => {
    queries.push({ sql: query.sql, params });
    // Vault row lookup, then inserts/updates.
    if (/^select/i.test(query.sql)) return [[[1, 0, '2026-12-18T00:00:00.000Z']], []];
    return [{ affectedRows: 1 }, []];
  } });
  const { createExpense, ExpenseError } = createLoader({
    '@/db': { getDb: () => ({ transaction: async (work) => work(database) }) },
  })('@/lib/server/admin/expenses');
  return { queries, createExpense, ExpenseError };
}

function form(values) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ expenseDate: '2026-12-18', type: 'Supplies', ...values })) data.set(key, value);
  return data;
}

function insertParams(queries) {
  const insert = queries.find((query) => /^insert into `expenses`/i.test(query.sql));
  assert.ok(insert, 'expense insert ran');
  return insert;
}

test('a single payment method puts the whole amount on that method', async () => {
  const { queries, createExpense } = setup();
  await createExpense(form({ amount: '40.00', paymentMethod: 'card', deductFromStats: '1' }), 'admin-1');
  const insert = insertParams(queries);
  assert.match(insert.sql, /`payment_method`/);
  assert.ok(insert.params.includes('card'));
  assert.ok(insert.params.includes(40000));
  assert.ok(insert.params.includes(true));
});

test('a cash expense saves even when the hidden vault balance is zero', async () => {
  const { queries, createExpense } = setup();
  await createExpense(form({ amount: '20.00' }), 'admin-1');
  const insert = insertParams(queries);
  assert.ok(insert.params.includes('cash'));
  assert.ok(insert.params.includes(-20000), 'vault may go below zero');
});

test('a split payment must add up to the expense amount', async () => {
  const { queries, createExpense, ExpenseError } = setup();
  await createExpense(form({ amount: '50.00', paymentMethod: 'split', splitCash: '30', splitCard: '20', splitEtransfer: '' }), 'admin-1');
  const insert = insertParams(queries);
  assert.ok(insert.params.includes('split'));
  assert.ok(insert.params.includes(30000));
  assert.ok(insert.params.includes(20000));

  for (const values of [
    { splitCash: '30', splitCard: '10' },
    { splitCash: '30', splitCard: '30' },
    { splitCash: 'abc', splitCard: '20' },
  ]) {
    await assert.rejects(
      createExpense(form({ amount: '50.00', paymentMethod: 'split', ...values }), 'admin-1'),
      (error) => error instanceof ExpenseError && error.code === 'invalid-split',
    );
  }
  await assert.rejects(
    createExpense(form({ amount: '50.00', paymentMethod: 'bitcoin' }), 'admin-1'),
    (error) => error instanceof ExpenseError && error.code === 'invalid-payment',
  );
});
