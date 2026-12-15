const assert = require('node:assert/strict');
const {test} = require('node:test');
const {randomUUID} = require('node:crypto');
const {createLoader} = require('./loader.cjs');
const load = createLoader();
const {productPricing, percentageSalePrice, priceSaving} = load('@/lib/catalog/pricing');
const {productDiscount} = load('@/lib/server/catalog/product-discounts');

test('both discount methods use one final price; legacy and zero prices survive', () => {
  assert.deepEqual(productPricing({priceCents:9000,compareAtPriceCents:10000}), {priceCents:9000,originalPriceCents:10000});
  assert.deepEqual(productPricing({priceCents:10000,promotionalPriceCents:9000,compareAtPriceCents:20000}), {priceCents:9000,originalPriceCents:10000});
  assert.deepEqual(productPricing({priceCents:10000,onlinePriceCents:8000,promotionalPriceCents:0}), {priceCents:0,originalPriceCents:8000});
  assert.deepEqual(productPricing({priceCents:10000}), {priceCents:10000,originalPriceCents:null});
  assert.equal(percentageSalePrice(1999,10),1799);
  assert.equal(percentageSalePrice(1,50),1);
  for(const percent of [0,100,-1,1.5,NaN]) assert.throws(()=>percentageSalePrice(10000,percent));
  assert.equal(priceSaving(9000,10000).percent,10);
  assert.equal(priceSaving(10000,9000),null);
});

test('admin rejects stacking and percentages outside whole 1–99; old forms are preserved', () => {
  const form = new FormData();form.set('discountMethod','percentage');form.set('discountPercent','10');
  assert.deepEqual(productDiscount(form,10000,null,null,null,'/test'),{compareAtPriceCents:null,promotionalPriceCents:9000});
  assert.deepEqual(productDiscount(form,10000,20000,null,null,'/test'),{compareAtPriceCents:null,promotionalPriceCents:18000});
  for(const percent of ['0','100','-1','10.5','10x','','1e1']) {form.set('discountPercent',percent);assert.throws(()=>productDiscount(form,10000,null,null,null,'/test'),/invalid-discount/);}
  form.set('discountPercent','10');
  assert.throws(()=>productDiscount(form,10000,null,12000,null,'/test'),/invalid-discount/);
  assert.throws(()=>productDiscount(form,10000,null,null,7000,'/test'),/invalid-discount/);
  form.set('discountMethod','compare');form.delete('discountPercent');
  assert.deepEqual(productDiscount(form,9000,null,10000,null,'/test'),{compareAtPriceCents:10000,promotionalPriceCents:null});
  assert.throws(()=>productDiscount(form,9000,null,9000,null,'/test'),/invalid-discount/);
  assert.throws(()=>productDiscount(form,9000,null,10000,8000,'/test'),/invalid-discount/);
  form.delete('discountMethod');
  assert.deepEqual(productDiscount(form,9000,null,10000,8000,'/test'),{compareAtPriceCents:10000,promotionalPriceCents:8000});
});

const checkoutInput = () => ({customerName:'Test Customer',email:'test@example.com',phone:'4165550100',addressLine1:'123 Main Street',city:'Toronto',region:'ON',postalCode:'M5V 2T6',country:'Canada',paymentMethod:'cod',checkoutKey:randomUUID(),items:[{id:'discount-product',quantity:2,priceCents:1,discountPercent:99,taxRate:0}]});
test('server ignores client prices/discounts and taxes the database final sale price',async()=>{
  const row={id:'discount-product',published:true,archivedAt:null,stockQuantity:5,priceCents:10000,onlinePriceCents:12000,promotionalPriceCents:9000,compareAtPriceCents:20000,taxRate:1300,taxIncluded:false};
  const api=createLoader({'@/db':{getDb:()=>({select:()=>({from:()=>({where(){const rows=Promise.resolve([row]); rows.limit=async()=>[row]; return rows;}})})})}})('@/lib/server/orders/checkout');
  const result=await api.loadCheckout(checkoutInput());
  assert.equal(result.subtotalCents,18000);assert.equal(result.charges.taxCents,2340);assert.equal(result.charges.totalCents,20340);
  assert.equal(result.byId.get(row.id).originalPriceCents,12000);
  row.taxIncluded=true;const inclusive=await api.loadCheckout(checkoutInput());
  assert.equal(inclusive.subtotalCents,15929);assert.equal(inclusive.charges.taxCents,2071);assert.equal(inclusive.charges.totalCents,18000);
});

test('checkout snapshots original and sale cents; failed price/stock reservation creates no order', async()=>{
  const row={id:'discount-product',published:true,archivedAt:null,stockQuantity:5,priceCents:10000,onlinePriceCents:null,promotionalPriceCents:9000,compareAtPriceCents:null,taxRate:1300,taxIncluded:false};
  let reserve=true;const writes=[];let schema;
  const db={select(fields){let table;const query={from(t){table=t;return query},where(){return query},orderBy(){return query},limit:async()=>{
    if(table===schema.orders)return [];
    if(table===schema.products)return [{id:row.id,name:'Phone',sku:'TEST',stockQuantity:3}];
    return [];
  },then(resolve){return Promise.resolve(table===schema.products?[row]:[]).then(resolve)}};return query},
    update(){return {set(){return {where:async()=>[{affectedRows:reserve?1:0}]}}}},
    insert(table){return {values:async value=>{writes.push({table,value});return [{affectedRows:1}]}}},
    transaction:async work=>work(db)};
  const local=createLoader({'@/db':{getDb:()=>db}});schema=local('@/db/schema');
  const api=local('@/lib/server/orders/checkout');await api.createOrder(checkoutInput());
  const item=writes.find(w=>w.table===schema.orderItems).value;
  assert.equal(item.originalUnitPriceCents,10000);assert.equal(item.unitPriceCents,9000);assert.equal(item.lineTotalCents,18000);assert.equal(item.taxCents,2340);
  const order=writes.find(w=>w.table===schema.orders).value;assert.equal(order.totalCents,20340);
  row.promotionalPriceCents=8000;assert.equal(item.unitPriceCents,9000);
  reserve=false;writes.length=0;
  await assert.rejects(()=>api.createOrder(checkoutInput()),/insufficient-stock/);assert.equal(writes.length,0);
});

test('sale ribbon and price breakdown display percentage, original, saving and final; old order prices stay valid',()=>{
  const React=require('react');const render=require('react-dom/server').renderToStaticMarkup;
  const {ProductSaleBadge,ProductSavings,PriceBreakdown}=load('@/components/catalog/sale-pricing');
  assert.match(render(React.createElement(ProductSaleBadge,{product:{price:90,previousPrice:100}})),/sale-ribbon.*Sale.*10% off/);
  assert.match(render(React.createElement(ProductSavings,{product:{price:90,previousPrice:100}})),/10.00.*10%/);
  const html=render(React.createElement(PriceBreakdown,{priceCents:9000,originalPriceCents:10000,quantity:2}));
  for(const text of ['Original','200.00','Discount','20.00','10%','Final','180.00'])assert.ok(html.includes(text),text);
  assert.doesNotMatch(render(React.createElement(PriceBreakdown,{priceCents:9000,originalPriceCents:null})),/Discount/);
});

const mysql = require('mysql2/promise');
const {drizzle} = require('drizzle-orm/mysql2');
const {poolOptions,skipReason,assertTestDatabase} = require('./mysql.cjs');

test('MySQL percentage sale persists, checkout charges the final price and old orders remain unchanged', {skip:skipReason()}, async()=>{
  assertTestDatabase();
  const pool=mysql.createPool(poolOptions());
  let productId;let orderId;let schema;let database;
  const unique=randomUUID();
  const apiLoad=createLoader({'@/db':{getDb:()=>database},'@/lib/server/catalog/images':{applyProductImages:async()=>{} }});
  schema=apiLoad('@/db/schema');database=drizzle(pool,{schema,mode:'default'});
  try {
    const [columns]=await pool.query("SHOW COLUMNS FROM order_items LIKE 'original_unit_price_cents'");
    if(!columns.length) await pool.query(require('node:fs').readFileSync('drizzle/0008_order_item_original_price.sql','utf8'));
    const [tracked]=await pool.query("SHOW COLUMNS FROM products LIKE 'track_inventory'");
    if(!tracked.length) {
      for (const statement of require('node:fs').readFileSync('drizzle/0012_walk_in_foundation.sql','utf8').split('--> statement-breakpoint').map(part => part.trim()).filter(Boolean)) {
        await pool.query(statement);
      }
    }
    const form=new FormData();
    for(const [key,value] of Object.entries({name:'Discount test',slug:'discount-'+unique,sku:unique,condition:'new',price:'100',taxRate:'13',taxIncluded:'0',stockQuantity:'0',published:'1',discountMethod:'percentage',discountPercent:'10',compareAtPrice:'',promotionalPrice:'',onlinePrice:''}))form.set(key,value);
    const productsApi=apiLoad('@/lib/server/catalog/products');
    productId=(await productsApi.createProduct(form,'unused-admin')).split('/').pop();
    let [products]=await pool.query('SELECT price_cents,promotional_price_cents,compare_at_price_cents FROM products WHERE id=?',[productId]);
    assert.deepEqual(products[0],{price_cents:10000,promotional_price_cents:9000,compare_at_price_cents:null});
    await pool.query('UPDATE products SET stock_quantity=5 WHERE id=?',[productId]);
    const input=checkoutInput();input.items[0].id=productId;
    const orderApi=apiLoad('@/lib/server/orders/checkout');
    const placed=await orderApi.createOrder(input);
    const [orders]=await pool.query('SELECT id,subtotal_cents,tax_cents,total_cents FROM orders WHERE order_number=?',[placed.orderNumber]);
    orderId=orders[0].id;assert.equal(orders[0].subtotal_cents,18000);assert.equal(orders[0].tax_cents,2340);assert.equal(orders[0].total_cents,20340);
    const [items]=await pool.query('SELECT original_unit_price_cents,unit_price_cents,line_total_cents FROM order_items WHERE order_id=?',[orderId]);
    assert.deepEqual(items[0],{original_unit_price_cents:10000,unit_price_cents:9000,line_total_cents:18000});
    form.set('id',productId);form.set('discountMethod','compare');form.delete('discountPercent');form.set('compareAtPrice','125');form.set('stockQuantity','3');form.set('stockBaseline','3');
    await productsApi.updateProduct(form,'unused-admin');
    [products]=await pool.query('SELECT price_cents,promotional_price_cents,compare_at_price_cents FROM products WHERE id=?',[productId]);
    assert.deepEqual(products[0],{price_cents:10000,promotional_price_cents:null,compare_at_price_cents:12500});
    const [saved]=await pool.query('SELECT original_unit_price_cents,unit_price_cents FROM order_items WHERE order_id=?',[orderId]);
    assert.equal(saved[0].original_unit_price_cents,10000);assert.equal(saved[0].unit_price_cents,9000);
    const [nullable]=await pool.query("SHOW COLUMNS FROM order_items LIKE 'original_unit_price_cents'");assert.equal(nullable[0].Null,'YES');
  } finally {
    if(orderId)await pool.query('DELETE FROM orders WHERE id=?',[orderId]);
    if(productId){await pool.query('DELETE FROM inventory_adjustments WHERE product_id=?',[productId]);await pool.query('DELETE FROM products WHERE id=?',[productId]);}
    await pool.end();
  }
});

test('summary combines discounted and regular items without changing tax totals',()=>{
  const React=require('react');const render=require('react-dom/server').renderToStaticMarkup;
  const {DiscountSummary}=load('@/components/catalog/sale-pricing');
  const html=render(React.createElement(DiscountSummary,{lines:[{priceCents:9000,originalPriceCents:10000,quantity:2},{priceCents:5000,quantity:1}]}));
  for(const text of ['250.00','20.00','8%','230.00'])assert.ok(html.includes(text),text);
  assert.equal(render(React.createElement(DiscountSummary,{lines:[{priceCents:5000,quantity:1}]})), '');
});
