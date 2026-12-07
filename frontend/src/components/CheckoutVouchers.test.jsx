import React,{act,useState} from 'react';
import {createRoot} from 'react-dom/client';
import CheckoutVouchers from './CheckoutVouchers';
import {api} from '../lib/api';
jest.mock('../lib/api',()=>({api:{post:jest.fn()},apiError:(error,fallback)=>fallback,formatIDR:value=>`Rp ${value}`}));
const voucher=(code,voucher_type,eligible=true)=>({id:code,code,voucher_type,eligible,eligibility_reason:eligible?null:'Minimal pembelian Rp 100000',name:code,discount_type:'percent',discount_value:10,min_purchase:0,end_at:'2099-01-01'});
const rows=[{...voucher('SAVE','discount'),max_discount:20000},{...voucher('CASH','cashback'),max_discount:30000},{...voucher('SHIP','free_shipping'),discount_type:'free_shipping',max_discount:10000},voucher('LOCKED','discount',false),voucher('OTHER','discount')];
let root,host;
const click=async node=>act(async()=>node.click());
beforeEach(()=>{api.post.mockReset();api.post.mockResolvedValue({data:{vouchers:rows}});host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
function Harness(){const[selected,setSelected]=useState([]);return <CheckoutVouchers selectedIds={['item']} selected={selected} onChange={setSelected}/>;}
test('shows eligible count, applies different kinds and rejects a duplicate kind entered manually',async()=>{
  await act(async()=>root.render(<Harness/>));
  expect(host.textContent).toContain('4 voucher tersedia');
  for(const code of ['SAVE','CASH','SHIP']){
    await click([...host.querySelectorAll('button')].find(node=>node.textContent==='Pilih Voucher'));
    const articles=[...document.querySelectorAll('[role=dialog] article')];
    expect(articles.find(node=>node.querySelector('h3').textContent.startsWith('SAVE')).textContent).toContain('Maksimal potongan: Rp 20000');
    expect(articles.find(node=>node.querySelector('h3').textContent.startsWith('CASH')).textContent).toContain('Maksimal cashback: Rp 30000');
    expect(articles.find(node=>node.querySelector('h3').textContent.startsWith('SHIP')).textContent).toContain('Maksimal potongan: Rp 10000');
    expect(articles.find(node=>node.textContent.includes('LOCKED')).querySelector('button').disabled).toBe(true);
    await click(articles.find(node=>node.querySelector('h3').textContent.startsWith(code)).querySelector('button'));
  }
  expect(host.textContent).toContain('Diskon: SAVE');expect(host.textContent).toContain('Cashback Poin: CASH');expect(host.textContent).toContain('Gratis Ongkir: SHIP');
  await act(async()=>{const input=host.querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'OTHER');input.dispatchEvent(new Event('input',{bubbles:true}));});
  await click([...host.querySelectorAll('button')].find(node=>node.textContent==='Terapkan'));
  expect(host.querySelector('[role=alert]').textContent).toContain('Hanya satu voucher Diskon');
  await click(host.querySelector('[aria-label="Hapus voucher SAVE"]'));expect(host.textContent).not.toContain('Diskon: SAVE');
});
