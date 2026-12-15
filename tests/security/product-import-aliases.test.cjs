const test=require('node:test');
const assert=require('node:assert/strict');
const {createLoader}=require('./loader.cjs');
const load=createLoader();
const {validateImport,importForm}=load('@/lib/catalog/product-import');
const {parseProductAdminMetadata}=load('@/lib/server/catalog/product-admin-fields');
const categories=[{id:'cat',name:'Phones',slug:'phones'}],brands=[{id:'brand',name:'Apple',slug:'apple'}];
const client={
 'Item Name':'Client Phone',Manufacturer:'Apple',Device:'Mobile Phone',Category:'Phones',SKU:'CLIENT-1',Condition:'Used','inventory level':'4',
 'Multiple Supplier SKUs':'SUP-1|SUP-2',UPC:'0001234','New Inventory Item Cost':'12.34','Retail Price':'30.00','Online Price':'25.00','Promotional Price':'20.00','Minimum Price':'15.00',
 'Manage Serials':'Yes','Physical Location':'Shelf A','Warranty Time Frame':'90 days','Re-Order Level':'3','Stock Warning':'true','Display On Point of Sale':'No',
 'Commission Percentage':'2.25','Commission Amount':'0.50','Tax Class':'Standard','Tax Inclusive':'yes','Short Description':'256GB','Long Description':'Long client details',Description:'Short legacy details','Default Image URL':'https://example.com/phone.png',Unsupported:'ignored',Supplier:'Supplier One',Warranty:'Parts and labour',
};
const quote=value=> '"'+String(value).replaceAll('"','""')+'"';
const csv=entries=>Object.keys(entries).map(quote).join(',')+'\r\n'+Object.values(entries).map(quote).join(',');
function preview(entries=client){return validateImport(csv(entries),categories,brands,[]);}

test('all client Excel headings map to existing admin form and integer-cent metadata',()=>{
 const p=preview();assert.equal(p.valid,1,JSON.stringify(p.rows[0].errors));const row=p.rows[0];const form=importForm(row);
 assert.equal(row.categoryId,'cat');assert.equal(row.brandId,'brand');assert.equal(row.values.name,'Client Phone');
 assert.equal(row.values.supplier_skus,'SUP-1|SUP-2');assert.equal(row.values.upc,'0001234');
 assert.equal(form.get('price'),'25.00');assert.equal(form.get('stockQuantity'),'4');assert.equal(form.get('taxIncluded'),'1');
 assert.equal(form.get('shortDescription'),'256GB');assert.equal(form.get('description'),'Long client details');
 assert.deepEqual(row.imageUrls,['https://example.com/phone.png']);
 assert.deepEqual(parseProductAdminMetadata(form,''),{device:'Mobile Phone',supplier:'Supplier One',supplierSkus:'SUP-1|SUP-2',upcBarcode:'0001234',physicalLocation:'Shelf A',warranty:'Parts and labour',warrantyTimeFrame:'90 days',taxClass:'Standard',costPriceCents:1234,retailPriceCents:3000,onlinePriceCents:2500,promotionalPriceCents:2000,minimumPriceCents:1500,commissionAmountCents:50,serialTracking:true,stockWarning:true,displayOnPos:false,reorderLevel:3,commissionPercentBps:225});
 assert.equal(Object.hasOwn(row.values,'unsupported'),false);
});
test('Long Description wins regardless of column order, including an explicit blank value',()=>{
 for(const entries of [client,{Description:'legacy',...client},{...client,'Long Description':''}]) {
  const p=preview(entries);assert.equal(p.valid,1);assert.equal(p.rows[0].values.description,entries['Long Description']);
 }
 const only={...client};delete only['Long Description'];assert.equal(preview(only).rows[0].values.description,'Short legacy details');
});
test('optional fields and unknown columns may be omitted; legacy selling price wins if supplied',()=>{
 const basic={'Item Name':'Phone',SKU:'1',Condition:'new','inventory level':'0','Online Price':'0.00','Unknown heading':'whatever'};
 const p=preview(basic);assert.equal(p.valid,1);const form=importForm(p.rows[0]);assert.equal(form.get('price'),'0.00');
 assert.equal(form.get('published'),'0');assert.equal(form.get('featured'),'0');assert.equal(form.has('device'),false);assert.equal(form.has('taxIncluded'),false);
 const legacy=preview({...basic,price:'18.99'});assert.equal(importForm(legacy.rows[0]).get('price'),'18.99');
 for(const [column,value] of [['Retail Price','29.99'],['Promotional Price','19.99']]){
  const entries={...basic};delete entries['Online Price'];entries[column]=value;const p=preview(entries);assert.equal(p.valid,1);assert.equal(importForm(p.rows[0]).get('price'),value);
 }
});
test('canonical new headings are supported, normalization handles casing and optional invalid fields fail preview',()=>{
 const p=preview({name:'Phone',sku:'X',condition:'new',stock:'0',price:'10',device:'Tablet',supplier_skus:'ABC',upc:'0009',cost_price:'1.01',commission_percentage:'0',tax_included:'false',description:'Details'});
 assert.equal(p.valid,1);assert.equal(importForm(p.rows[0]).get('commissionPercent'),'0');assert.equal(importForm(p.rows[0]).get('upcBarcode'),'0009');
 for(const bad of [{'Online Price':'-1'},{'New Inventory Item Cost':'1.001'},{'Commission Percentage':'100.01'},{'Re-Order Level':'1.5'},{'Manage Serials':'maybe'},{'Tax Inclusive':'maybe'},{'Short Description':'x'.repeat(241)}])assert.equal(preview({...client,...bad}).invalid,1,JSON.stringify(bad));
 const renamed=Object.fromEntries(Object.entries(client).map(([key,value])=>['  '+key.toUpperCase()+'  ',value]));assert.equal(preview(renamed).valid,1);
 assert.throws(()=>validateImport('name,Item Name,sku,condition,stock,price\nA,B,C,new,0,1',[],[],[]),/same field/);
});
test('confirmed import forwards aliased client fields through the existing product creation flow',async()=>{
 let created;
 const local=createLoader({
  '@/db':{withDbConnection:async work=>work(),getDb:()=>({select:()=>({from:table=>{const name=table[Symbol.for('drizzle:Name')];const rows=name==='categories'?categories:name==='brands'?brands:[];return {where:async()=>rows,then:resolve=>resolve(rows)};}})})},
  '@/lib/server/catalog/defaults':{ensureCatalogDefaults:async()=>{}},
  '@/lib/server/catalog/products':{createProduct:async form=>{created=form;return '/admin/products/imported-id';}},
 });
 const entries={...client,'Default Image URL':''};
 const result=await local('@/lib/server/catalog/product-import').importProducts(csv(entries),'admin');
 assert.equal(result.imported,1);assert.equal(result.failed,0);assert.equal(created.get('device'),'Mobile Phone');assert.equal(created.get('onlinePrice'),'25.00');assert.equal(created.get('description'),'Long client details');assert.equal(created.get('taxIncluded'),'1');
});

test('exact client stock headings and whitespace-padded Manage Serials are accepted', () => {
  for (const stockHeader of ['Manage Inventory level', 'Inventory level', '  Manage Inventory level  ', ' Inventory level ']) {
    for (const priceHeader of ['Online Price', 'Retail Price', 'Promotional Price']) {
      const p = preview({' Item Name ': 'Client Phone', SKU: 'CLIENT-EXACT', Condition: 'Used', [stockHeader]: '7', [priceHeader]: '24.99', 'Manage Serials  ': 'Yes'});
      assert.equal(p.valid, 1, stockHeader + ': ' + JSON.stringify(p.rows[0].errors));
      assert.equal(p.rows[0].values.stock, '7');
      assert.equal(p.rows[0].values.serial_tracking, '1');
      const form = importForm(p.rows[0]);
      assert.equal(form.get('stockQuantity'), '7');
      assert.equal(form.get('serialTracking'), '1');
      assert.equal(form.get('price'), '24.99');
    }
  }
});

test('category and brand names/slugs match with whitespace and mixed case', () => {
  const entries = {...client, Category: '  pHoNeS  ', Manufacturer: ' aPpLe '};
  const p = preview(entries); assert.equal(p.valid, 1); assert.equal(p.rows[0].categoryId, 'cat'); assert.equal(p.rows[0].brandId, 'brand');
  const p2 = validateImport(csv({...entries, Category: ' LAPTOP-SLUG ', Manufacturer: ' APPLE-SLUG '}), [{id:'l',name:'Laptops',slug:'laptop-slug'}], [{id:'a',name:'Apple',slug:'apple-slug'}], []);
  assert.equal(p2.valid, 1); assert.equal(p2.rows[0].categoryId, 'l'); assert.equal(p2.rows[0].brandId, 'a');
});
test('known singular/plural categories map safely in both directions and exact matches win', () => {
  for (const [input,stored] of [['Laptop','Laptops'],['Laptops','Laptop'],['Phone','Phones'],['Phones','Phone']]) {
    const p=validateImport(csv({...client,Category:' '+input.toUpperCase()+' '}),[{id:'target',name:stored,slug:stored.toLowerCase()}],brands,[]);
    assert.equal(p.valid,1); assert.equal(p.rows[0].categoryId,'target');
  }
  const choices=[{id:'singular',name:'Laptop',slug:'laptop'},{id:'plural',name:'Laptops',slug:'laptops'}];
  const p=validateImport(csv({...client,Category:'Laptop'}),choices,brands,[]);
  assert.equal(p.rows[0].categoryId,'singular');
});
test('unknown, ambiguous and brand plural variants stay invalid without changing choices', () => {
  const choices=[{id:'one',name:'Laptops',slug:'one'},{id:'two',name:'Other',slug:'laptops'}];
  const before=JSON.stringify(choices);
  const ambiguous=validateImport(csv({...client,Category:'Laptop'}),choices,brands,[]);
  assert.equal(ambiguous.invalid,1);assert.equal(ambiguous.rows[0].categoryId,null);assert.equal(JSON.stringify(choices),before);
  for (const fields of [{Category:'Lapto'},{Category:'Laptop Pro'},{Manufacturer:'Apples'},{Manufacturer:'Missing'}]) assert.equal(preview({...client,...fields}).invalid,1);
});
