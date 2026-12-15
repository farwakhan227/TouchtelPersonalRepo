const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createLoader} = require('./loader.cjs');
const row = {id:'p1',slug:'phone',name:'Customer Phone',sku:'SKU',priceCents:1999,compareAtPriceCents:2499,onlinePriceCents:null,promotionalPriceCents:null,taxRate:1300,taxIncluded:true,shortDescription:'256GB phone',description:'Full product details',condition:'used',stockQuantity:4,lowStockThreshold:5,featured:true,specificationsJson:'{"Storage":"256GB"}',categoryName:'Phones',categorySlug:'phones',brandName:'Example Brand',device:null,warranty:null,warrantyTimeFrame:null,supplier:'PRIVATE_SUPPLIER',costPriceCents:111,minimumPriceCents:222,commissionAmountCents:333,commissionPercentBps:444,physicalLocation:'PRIVATE_LOCATION',supplierSkus:'PRIVATE_SKUS',displayOnPos:true};
const forbidden = ['supplier','supplierSkus','costPriceCents','minimumPriceCents','commissionAmountCents','commissionPercentBps','physicalLocation','displayOnPos','retailPriceCents','serialTracking','reorderLevel','stockWarning','upcBarcode','taxClass'];
function catalog(overrides={}) {
  const selections=[];
  const db={select(selection) {selections.push(selection);return {from(){return {leftJoin(){return this;},where(){return this;},orderBy:async()=>[{...row,...overrides}],then:resolve=>resolve([])};}};}};
  const load=createLoader({'react':{...require('react'),cache:fn=>fn},'@/db':{getDb:()=>db}});
  return {api:load('@/lib/catalog/storefront'),selections};
}
test('legacy null fields preserve old storefront price, comparison, tax, stock and details',async()=>{
  const {api}=catalog();const [p]=await api.getStorefrontCatalog(false);
  assert.equal(p.price,19.99);assert.equal(p.previousPrice,24.99);assert.equal(p.priceCents,1999);
  assert.equal(p.taxRate,1300);assert.equal(p.taxIncluded,true);assert.equal(p.stock,4);
  assert.equal(p.description,'Full product details');assert.deepEqual(p.specifications,[{name:'Storage',value:'256GB'}]);
});
test('online regular and promotional prices match the cart and server selling price',async()=>{
  const {api}=catalog({onlinePriceCents:3000,promotionalPriceCents:1500});const [p]=await api.getStorefrontCatalog(false);
  assert.equal(p.price,15);assert.equal(p.previousPrice,30);assert.equal(p.priceCents,1500);
  const item=createLoader()('@/lib/catalog/cart-item').toCartItem(p,1);
  assert.equal(item.priceCents,1500);assert.equal(item.originalPriceCents,3000);assert.equal(item.taxRate,1300);assert.equal(item.taxIncluded,true);
});
test('online-only, promotion-only and zero-price fields use null-safe precedence',async()=>{
  for (const [input,price,previous] of [[{onlinePriceCents:3000},30,undefined],[{promotionalPriceCents:1500},15,19.99],[{onlinePriceCents:0},0,24.99],[{onlinePriceCents:3000,promotionalPriceCents:0},0,30],[{onlinePriceCents:3000,promotionalPriceCents:3000},30,undefined]]) {
    const [p]=await catalog(input).api.getStorefrontCatalog(false);assert.equal(p.price,price);assert.equal(p.previousPrice,previous);
  }
});
test('public query and serialized catalog exclude all private client product fields',async()=>{
  const h=catalog({device:'Mobile Phone',warranty:'Parts and labour',warrantyTimeFrame:'90 days'});
  const [p]=await h.api.getStorefrontCatalog(false);
  assert.equal(p.device,'Mobile Phone');assert.equal(p.warranty,'Parts and labour');assert.equal(p.warrantyTimeFrame,'90 days');
  for(const key of forbidden){assert.equal(Object.hasOwn(h.selections[0],key),false,key);assert.equal(Object.hasOwn(p,key),false,key);}
  assert.doesNotMatch(JSON.stringify(p),/PRIVATE_/);
});
test('warranty handles missing, partial and full legacy values; availability and tax stay unchanged',()=>{
  const {warrantyLabel,availabilityLabel}=createLoader()('@/lib/catalog/storefront-types');
  assert.equal(warrantyLabel({}),'');assert.equal(warrantyLabel({warranty:'Parts',warrantyTimeFrame:null}),'Parts');
  assert.equal(warrantyLabel({warranty:null,warrantyTimeFrame:'90 days'}),'90 days');
  assert.equal(warrantyLabel({warranty:'Parts',warrantyTimeFrame:'90 days'}),'Parts · 90 days');
  assert.equal(availabilityLabel({stock:0,lowStockThreshold:5}),'Out of Stock');assert.equal(availabilityLabel({stock:1,lowStockThreshold:5}),'In Stock');
});
function views() {
 const React=require('react');const empty=()=>null;const wrap=({children})=>React.createElement('div',null,children);
 const load=createLoader({
  '@/components/cart/cart-provider':{useCart:()=>({add:()=> 'added'}),usePublicCategories:()=>[]},
  '@/components/site/site-header':{SiteHeader:empty},'@/components/site/site-footer':{SiteFooter:empty},
  '@/components/site/internal-page-hero':{InternalPageHero:empty},'./home-hero':{HomeHero:empty},'./product-carousel':{ProductCarousel:wrap},
  '@/components/reviews/google-reviews':{GoogleReviews:empty},'@/components/ui/sonner':{Toaster:empty},'@/components/site/whatsapp-float':{WhatsAppIcon:empty},
  '@/components/ui/tabs':Object.fromEntries(['Tabs','TabsList','TabsTrigger','TabsContent'].map(k=>[k,wrap])),
  '@/components/ui/dialog':Object.fromEntries(['Dialog','DialogTrigger','DialogContent','DialogTitle','DialogDescription'].map(k=>[k,wrap])),
 });
 return {load,render:(Component,props)=>require('react-dom/server').renderToStaticMarkup(React.createElement(Component,props))};
}
test('Home, Shop and Product views show public details, pricing, tax and warranty without private fields',async()=>{
 const [p]=await catalog({onlinePriceCents:3000,promotionalPriceCents:1500,device:'Mobile Phone',warranty:'Parts and labour',warrantyTimeFrame:'90 days'}).api.getStorefrontCatalog(false);
 const {load,render}=views();
 for(const [path,name,props] of [['@/components/home/home-page','HomePage',{products:[p]}],['@/components/shop/shop-page','ShopPage',{products:[p]}],['@/components/product/product-view','ProductView',{product:p,related:[p]}]]) {
  const html=render(load(path)[name],props);
  for(const expected of ['Example Brand','Mobile Phone','Used','15.00','30.00','Tax included','In Stock','Parts and labour','90 days','256GB phone'])assert.ok(html.includes(expected),path+': '+expected);
  assert.doesNotMatch(html,/PRIVATE_/);
 }
});

test('shop and product detail show the image disclaimer only for used products', async () => {
 const [product] = await catalog().api.getStorefrontCatalog(false);
 const {load, render} = views();
 const disclaimer = 'Disclaimer: Actual product may vary from the image.';
 for (const condition of ['Used', 'New']) {
  const p = {...product, condition};
  for (const [path, name, props] of [['@/components/shop/shop-page', 'ShopPage', {products: [p]}], ['@/components/product/product-view', 'ProductView', {product: p, related: []}]]) {
   const html = render(load(path)[name], props);
   assert.equal(html.includes(disclaimer), condition === 'Used', `${name}: ${condition}`);
   assert.doesNotMatch(html, /New\. Used\.|SHOP SCARBOROUGH/);
  }
 }
});
