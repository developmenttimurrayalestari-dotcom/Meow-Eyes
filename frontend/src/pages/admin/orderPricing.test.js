import {itemPriceRows,orderPriceTotals} from './orderPricing';

const component={id:'main',component_type:'primary',product_name:'Frame',lens_index_id:'index',lens_index_name:'Clear 1.67',quantity:2,unit_price:125000,index_surcharge:25000,subtotal:250000};
const item={id:'frame',quantity:2,unit_price:135000,subtotal:270000,components:[component,{id:'addon',component_type:'add_on',product_name:'Case',quantity:2,unit_price:10000,subtotal:20000}],tinting:{code:'04S',name:'Black',additional_price:40000}};

test('standalone lens surcharge is separated from the primary component exactly once',()=>{
  expect(orderPriceTotals({items:[item],subtotal:270000})).toEqual({product:200000,lens:50000,addon:20000});
  expect(itemPriceRows(item).find(row=>row.kind==='lens')).toMatchObject({unit:2500000,quantity:2,amount:5000000});
});

test('package lens selection remains visible with zero additional price',()=>{
  const included={...item,tinting:null,unit_price:500000,subtotal:1000000,components:[{...component,unit_price:500000,index_surcharge:0,subtotal:1000000}]};
  expect(itemPriceRows(included).find(row=>row.kind==='lens')).toMatchObject({name:'Clear 1.67',unit:0,amount:0});
  expect(orderPriceTotals({items:[included],subtotal:1000000})).toEqual({product:1000000,lens:0,addon:0});
});

test('legacy separate lens components already include their index surcharge',()=>{
  const line={id:'old',quantity:2,subtotal:250000,components:[{...component,lens_index_id:null,lens_index_name:null,unit_price:100000,index_surcharge:0,subtotal:200000},{...component,id:'lens',component_type:'lens',product_name:'Blue Cut',unit_price:25000,index_surcharge:5000,subtotal:50000}]};
  expect(orderPriceTotals({items:[line],subtotal:250000})).toEqual({product:200000,lens:50000,addon:0});
});

test('cent arithmetic reconciles decimal prices across multiple units',()=>{
  const line={id:'decimal',quantity:3,subtotal:0.9,components:[{...component,quantity:3,unit_price:0.3,index_surcharge:0.1,subtotal:0.9}]};
  expect(orderPriceTotals({items:[line],subtotal:0.9})).toEqual({product:0.6,lens:0.3,addon:0});
});

test.each([
  {...item,components:[]},
  {...item,subtotal:999999},
  {...item,components:[{...component,component_type:'unknown'}]},
  {...item,components:[{...component,index_surcharge:999999}]},
])('incomplete or inconsistent historical prices are not presented as a complete breakdown',line=>{
  expect(itemPriceRows(line)).toBeNull();
  expect(orderPriceTotals({items:[line],subtotal:line.subtotal})).toBeNull();
});

test('the saved order subtotal must also agree before displaying category totals',()=>{
  expect(orderPriceTotals({items:[item],subtotal:123})).toBeNull();
});

test('tinting is identification only even if a cached choice still has an old fee',()=>{
  expect(itemPriceRows(item).some(row=>row.kind==='tinting')).toBe(false);
  expect(orderPriceTotals({items:[item],subtotal:270000})).toEqual({product:200000,lens:50000,addon:20000});
});

test('historically billed orders retain saved totals without fabricating a new price breakdown',()=>{
  const historical={...item,unit_price:175000,subtotal:350000};
  expect(itemPriceRows(historical)).toBeNull();
  expect(orderPriceTotals({items:[historical],subtotal:350000})).toBeNull();
  expect(historical.subtotal).toBe(350000);
});
