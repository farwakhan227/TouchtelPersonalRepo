const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { createLoader } = require('./loader.cjs');
const load = createLoader();
const { voucherPricing, voucherStatus, voucherError } = load('@/lib/vouchers/pricing');
const { normalizeVoucherCode, readVoucherForm } = load('@/lib/server/vouchers');
const now = Date.now();
const rule = overrides => ({ code: 'WELCOME', percent: 10, applicability: 'non-sale', state: 'active', startsAt: new Date(now - 60000).toISOString(), endsAt: new Date(now + 86400000).toISOString(), ...overrides });

test('validity is authoritative and end-exclusive; cancelled and inactive vouchers cannot be used', () => {
  assert.equal(voucherStatus(rule(), now), 'Active');
  assert.equal(voucherError(rule({ endsAt: new Date(now).toISOString() }), now), 'voucher-expired');
  assert.equal(voucherError(rule({ state: 'cancelled' }), now), 'voucher-cancelled');
  assert.equal(voucherError(rule({ state: 'inactive' }), now), 'voucher-inactive');
  assert.equal(voucherError(rule({ startsAt: new Date(now + 1000).toISOString() }), now), 'voucher-inactive');
  assert.equal(voucherError(null, now), 'voucher-invalid');
  for (const percent of [0, 100, 1.5, NaN]) assert.equal(voucherError(rule({ percent }), now), 'voucher-invalid');
  assert.equal(voucherError(rule({ endsAt: 'invalid' }), now), 'voucher-invalid');
  assert.equal(normalizeVoucherCode(' welcome_10 '), 'WELCOME_10');
  for (const code of ['', 'AB', 'x'.repeat(41), "' OR 1=1", {}]) assert.throws(() => normalizeVoucherCode(code), /voucher-invalid/);
});

test('all, non-sale and stacking rules preserve existing product discounts and discount taxable amounts', () => {
  const lines = [{ id: 'normal', priceCents: 10000, quantity: 1, taxRate: 1300 }, { id: 'sale', priceCents: 8000, originalPriceCents: 10000, quantity: 1, taxRate: 1300 }];
  assert.throws(() => voucherPricing(lines, rule({ applicability: 'all' })), /voucher-sale-items/);
  const partial = voucherPricing(lines, rule());
  assert.equal(partial.eligibleSubtotalCents, 10000); assert.equal(partial.discountCents, 1000);
  assert.equal(partial.subtotalCents, 17000); assert.equal(partial.taxCents, 2210); assert.equal(partial.totalCents, 19210);
  assert.deepEqual(partial.lines.map(line => line.voucherDiscountCents), [1000, 0]);
  assert.throws(() => voucherPricing([lines[1]], rule()), /voucher-sale-items/);
  const stacked = voucherPricing(lines, rule({ applicability: 'stacking' }));
  assert.equal(stacked.discountCents, 1800); assert.equal(stacked.totalCents, 18306);
  const included = voucherPricing([{ id: 'included', priceCents: 11300, quantity: 1, taxRate: 1300, taxIncluded: true }], rule());
  assert.equal(included.subtotalCents, 9000); assert.equal(included.taxCents, 1170); assert.equal(included.totalCents, 10170);
  assert.equal(voucherPricing(lines, null).totalCents, 20340);
});

test('basket penny rounding is exact and stable when line order changes', () => {
  const lines = ['c','a','b'].map(id => ({ id, priceCents: 1, quantity: 1 }));
  const priced = voucherPricing(lines, rule({ percent: 50 }));
  assert.equal(priced.discountCents, 2);
  assert.equal(priced.lines.reduce((sum, line) => sum + line.voucherDiscountCents, 0), 2);
  const reversed = voucherPricing([...lines].reverse(), rule({ percent: 50 }));
  for (const line of priced.lines) assert.equal(line.voucherDiscountCents, reversed.lines.find(other => other.id === line.id).voucherDiscountCents);
});

test('admin form accepts dates or duration, validates percentages and rejects invalid dates/options', () => {
  const form = new FormData();
  // datetime-local values are America/Toronto; Oct 8 2026 is EDT (UTC-4).
  for (const [key,value] of Object.entries({ code: 'welcome10', percent: '10', startsAt: '2026-10-08T12:00', durationDays: '4', applicability: 'non-sale', state: 'active' })) form.set(key,value);
  assert.equal(readVoucherForm(form).startsAt, '2026-10-08T16:00:00.000Z');
  assert.equal(readVoucherForm(form).endsAt, '2026-10-12T16:00:00.000Z');
  form.set('endsAt','2026-10-09T12:00'); assert.equal(readVoucherForm(form).endsAt, '2026-10-09T16:00:00.000Z');
  for (const percent of ['0','100','10.5','1e1','-1']) { form.set('percent',percent); assert.throws(() => readVoucherForm(form), /voucher-percent/); }
  form.set('percent','10'); form.set('endsAt','2026-10-07T12:00'); assert.throws(() => readVoucherForm(form), /voucher-dates/);
  form.set('endsAt','2026-10-09T12:00'); form.set('startsAt','2026-02-30T12:00'); assert.throws(() => readVoucherForm(form), /voucher-dates/);
});

test('vouchers reuse catalog permissions and reject cross-origin writes before mutation', async () => {
  const { adminCan, adminPathCapability } = load('@/lib/admin/permissions');
  assert.equal(adminPathCapability('/admin/vouchers'), 'catalog');
  assert.equal(adminCan('staff','catalog'), false); assert.equal(adminCan('admin','catalog'), true);
  let writes = 0;
  const api = createLoader({ '@/lib/server/public-url': { publicOrigin: () => 'https://shop.test' }, '@/lib/server/catalog/http': { catalogPost: async (_request, capability) => { assert.equal(capability,'catalog'); writes++; return new Response(); } } })('@/app/api/admin/vouchers/route');
  assert.equal((await api.POST(new Request('https://shop.test/api/admin/vouchers', { method:'POST', headers: {origin:'https://evil.test'} }))).status, 403);
  assert.equal(writes,0);
  await api.POST(new Request('https://shop.test/api/admin/vouchers', { method:'POST', headers:{origin:'https://shop.test'} })); assert.equal(writes,1);
});

test('Stripe binding includes the voucher code even if two codes produce equal totals', async () => {
  const { checkoutBinding } = load('@/lib/server/orders/checkout');
  const lines = [{ id:'one',quantity:1 }];
  assert.notEqual(await checkoutBinding(lines,100,'ONE'), await checkoutBinding(lines,100,'TWO'));
  assert.notEqual(await checkoutBinding(lines,100), await checkoutBinding(lines,100,'ONE'));
});

test('a voucher edited or cancelled between pricing and the transaction cannot create an order', async () => {
  for (const changed of [{ percent: 20 }, { state: 'cancelled' }]) {
    let schema; let updates = 0;
    const voucher = { id:'voucher', updatedAt:'2026-10-08T00:00:00.000Z', ...rule() };
    const product = { id:'product', priceCents:10000, taxRate:1300, taxIncluded:false, stockQuantity:10, published:true, archivedAt:null };
    const db = { select() {
      let table; let locked = false;
      const query = { from(t) { table=t; return query; }, where() { return query; }, orderBy() { return query; }, limit() { return query; }, for() { locked=true; return query; },
        then(resolve,reject) { const rows=table===schema.products ? [product] : table===schema.vouchers ? [{...voucher,...(locked ? changed : {})}] : []; return Promise.resolve(rows).then(resolve,reject); } };
      return query;
    }, transaction: async work => work(db), update() { updates++; throw Error('Unexpected stock update'); } };
    const local = createLoader({ '@/db': { getDb: () => db } }); schema=local('@/db/schema');
    await assert.rejects(local('@/lib/server/orders/checkout').createOrder({ customerName:'Test Customer',email:'test@example.test',phone:'4165550100',addressLine1:'123 Main Street',city:'Toronto',region:'ON',postalCode:'M5V 2T6',country:'Canada',paymentMethod:'cod',checkoutKey:randomUUID(),voucherCode:voucher.code,items:[{id:product.id,quantity:1}] }), /voucher-changed|voucher-cancelled/);
    assert.equal(updates,0);
  }
});

test('actual voucher mutation endpoint denies anonymous and staff users', async () => {
  for (const admin of [null,{id:'staff',role:'staff'}]) {
    let saved = false;
    const local = createLoader({ '@/lib/server/admin-auth':{getCurrentAdmin:async()=>admin}, '@/lib/server/vouchers':{saveVoucher:async()=>{saved=true;return '/admin/vouchers';}}, '@/lib/server/public-url':{publicOrigin:()=> 'https://shop.test',publicURL:path=>new URL(path,'https://shop.test')} });
    const response = await local('@/app/api/admin/vouchers/route').POST(new Request('https://shop.test/api/admin/vouchers',{method:'POST',headers:{origin:'https://shop.test'},body:new FormData()}));
    assert.equal(response.status,303); assert.equal(saved,false);
    assert.match(response.headers.get('location'), admin ? /forbidden/ : /admin\/login/);
  }
});

const mysql = require('mysql2/promise');
const { drizzle } = require('drizzle-orm/mysql2');
const { poolOptions, skipReason, assertTestDatabase } = require('./mysql.cjs');
test('MySQL server prices, voucher state changes, COD snapshots and card/etransfer totals stay consistent', { skip: skipReason() }, async () => {
  assertTestDatabase();
  const pool = mysql.createPool(poolOptions());
  let db; const apiLoad = createLoader({ '@/db': { getDb: () => db } });
  const schema = apiLoad('@/db/schema'); db = drizzle(pool,{ schema,mode:'default' });
  const checkout = apiLoad('@/lib/server/orders/checkout');
  const voucherApi = apiLoad('@/lib/server/vouchers');
  const run = randomUUID(); const normalId = 'vn-'+run; const saleId = 'vs-'+run; const voucherId = 'vv-'+run; const code = 'V'+run.replaceAll('-','').slice(0,20).toUpperCase();
  const input = { customerName:'Voucher Test', email:'voucher-'+run+'@example.test', phone:'4165550100', addressLine1:'123 Main Street', city:'Toronto', region:'ON', postalCode:'M5V 2T6', country:'Canada', paymentMethod:'cod', checkoutKey:run, voucherCode:code.toLowerCase(), items:[{id:normalId,quantity:1,priceCents:1},{id:saleId,quantity:1,priceCents:1}], totalCents:1, discountPercent:99 };
  try {
    await db.insert(schema.products).values([
      { id:normalId,name:'Voucher regular',slug:normalId,sku:normalId,condition:'new',priceCents:10000,stockQuantity:10,published:true,taxRate:1300 },
      { id:saleId,name:'Voucher sale',slug:saleId,sku:saleId,condition:'new',priceCents:10000,promotionalPriceCents:8000,stockQuantity:10,published:true,taxRate:1300 },
    ]);
    await db.insert(schema.vouchers).values({id:voucherId,...rule({code,applicability:'non-sale'})});
    const duplicateForm = new FormData();
    for (const [key,value] of Object.entries({code,percent:'10',startsAt:new Date(now-60000).toISOString().slice(0,16),durationDays:'4',state:'active',applicability:'non-sale'})) duplicateForm.set(key,value);
    await assert.rejects(voucherApi.saveVoucher('unused-admin',duplicateForm),/voucher-duplicate/);
    const priced = await checkout.loadCheckout(input);
    assert.equal(priced.charges.totalCents,19210); assert.equal(priced.voucherTotals.discountCents,1000);
    assert.equal((await checkout.quoteVoucherCheckout({items:input.items,voucherCode:code})).totalCents,19210);
    const placed = await checkout.createOrder(input);
    const [saved] = await pool.query('SELECT * FROM orders WHERE order_number=?',[placed.orderNumber]);
    const order = saved[0]; assert.equal(order.voucher_code,code); assert.equal(order.voucher_percent,10); assert.equal(order.voucher_discount_cents,1000); assert.equal(order.tax_cents,2210); assert.equal(order.total_cents,19210);
    const [items] = await pool.query('SELECT tax_cents,line_total_cents,voucher_discount_cents FROM order_items WHERE order_id=?',[order.id]);
    assert.equal(items.reduce((sum,item) => sum + item.tax_cents,0),2210);
    assert.equal(items.reduce((sum,item) => sum + item.voucher_discount_cents,0),1000);
    await pool.query('UPDATE vouchers SET percent=20,applicability=? WHERE id=?',['stacking',voucherId]);
    assert.equal((await checkout.loadCheckout(input)).charges.totalCents,16272);
    assert.equal((await pool.query('SELECT voucher_percent,total_cents FROM orders WHERE id=?',[order.id]))[0][0].voucher_percent,10);
    await assert.rejects(checkout.createOrder({...input,paymentMethod:'card'},null,{method:'card',status:'paid',provider:'stripe',providerPaymentId:'pi_'+run,expectedTotalCents:19210}),/voucher-changed/);
    await assert.rejects(checkout.createOrder({...input,checkoutKey:randomUUID(),paymentMethod:'etransfer'},null,undefined,19210),/etransfer-amount/);
    await pool.query('UPDATE vouchers SET state=? WHERE id=?',['cancelled',voucherId]);
    duplicateForm.set('id',voucherId);
    await assert.rejects(voucherApi.saveVoucher('unused-admin',duplicateForm),/voucher-cancelled/);
    await assert.rejects(checkout.loadCheckout(input),/voucher-cancelled/);
    assert.deepEqual(await checkout.createOrder(input),{orderNumber:placed.orderNumber,reused:true});
    await pool.query('UPDATE vouchers SET state=?,ends_at=? WHERE id=?',['active',new Date(now-1000).toISOString(),voucherId]);
    await assert.rejects(checkout.loadCheckout(input),/voucher-expired/);
    await pool.query('DELETE FROM orders WHERE id=?',[order.id]);
  } finally {
    await pool.query('DELETE FROM orders WHERE customer_email=?',[input.email]);
    await pool.query('DELETE FROM inventory_adjustments WHERE product_id IN (?,?)',[normalId,saleId]);
    await pool.query('DELETE FROM products WHERE id IN (?,?)',[normalId,saleId]);
    await pool.query('DELETE FROM vouchers WHERE id=?',[voucherId]);
    await pool.end();
  }
});
