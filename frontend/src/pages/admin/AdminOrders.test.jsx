import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import AdminOrders from './AdminOrders';
import {api} from '../../lib/api';
import {toast} from 'sonner';

jest.mock('../../lib/api',()=>({api:{get:jest.fn(),post:jest.fn()},formatIDR:value=>`Rp ${Number(value||0)}`,imageSrc:value=>value}));
jest.mock('sonner',()=>({toast:{success:jest.fn(),error:jest.fn()}}));
let host,root,orders;
const click=node=>act(async()=>node.click());
const button=(label,parent=document)=>[...parent.querySelectorAll('button')].find(node=>node.textContent.trim()===label);
const modal=()=>host.querySelector('[data-testid=admin-order-detail-modal]');
const fixture=()=>({id:'order',order_number:'MEOW-123',created_at:'2026-12-01T01:00:00Z',status:'paid',payment_status:'paid',payment_mode:'online',payment_provider:'doku',payment_method:'VA',payment_channel:'BCA',payment_paid_at:'2026-12-01T01:01:00Z',shipment_provider:'everpro',shipment_status:'pending',shipping_courier:'jne',shipping_service:'REG',shipping_cost:8000,shipping_details:{weight_gram:350,estimated_delivery:'1–2 DAY',service_label:'Reguler'},voucher_code:'WELCOME',voucher_discount:10000,points_used:5,points_discount:5000,roulette_discount:2000,subtotal:850000,total:841000,
  address:{label:'Rumah',recipient:'Mira',phone:'08123456789',street:'Jalan Mawar 2',subdistrict:'Cawang',district:'Kramat Jati',city:'Jakarta Timur',province:'DKI Jakarta',postal_code:'13630'},items:[
    {id:'frame',product_name:'Frame A',sku:'FRAME-A',main_image:'/frame.png',variant_label:'Black',quantity:2,unit_price:175000,subtotal:350000,
      components:[{id:'primary',component_type:'primary',product_name:'Frame A',quantity:2,unit_price:125000,index_surcharge:25000,subtotal:250000,lens_index_id:'lens',lens_index_name:'Clear 1.67'},
        {id:'addon',component_type:'add_on',product_name:'Case Premium',sku:'CASE-1',variant_label:'Brown',quantity:2,unit_price:10000,subtotal:20000}],
      tinting:{code:'04S',name:'Black Tint',kind:'solid',hex_color:'#000000',additional_price:40000},prescription:{od_sph:0,os_sph:-2,pd_total:62,notes:'Resep kacamata pertama',attachment_upload_id:'photo'}},
    {id:'package',product_name:'Paket B',quantity:1,unit_price:500000,subtotal:500000,components:[{id:'package-primary',component_type:'primary',product_name:'Paket B',quantity:1,unit_price:500000,index_surcharge:0,subtotal:500000,lens_index_id:'included',lens_index_name:'UV420 1.61'}],prescription:{notes:'Resep kacamata kedua'}}]});

beforeEach(()=>{
  jest.clearAllMocks();orders=[fixture()];
  api.get.mockImplementation(url=>Promise.resolve({data:url==='/admin/orders'?{orders}: {shipment_type:'DROP',times:[]}}));
  api.post.mockResolvedValue({data:{ok:true}});
  host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();jest.restoreAllMocks();});
const mount=async()=>{await act(async()=>root.render(<AdminOrders/>));await click(host.querySelector('[data-testid=admin-detail-MEOW-123]'));};

test('detail shows snapshot products, every optical choice, recipient, payment and a reconciled summary',async()=>{
  await mount();
  const detail=modal(),summary=detail.querySelector('[data-testid=admin-order-summary]');
  expect(detail.querySelector('img').getAttribute('src')).toBe('/frame.png');
  for(const text of ['FRAME-A','Varian: Black','Clear 1.67','Case Premium','CASE-1','Varian: Brown','Black Tint','UV420 1.61','Termasuk harga produk','Resep kacamata pertama','Resep kacamata kedua','PD total: 62 mm','Jalan Mawar 2, Cawang, Kramat Jati, Jakarta Timur, DKI Jakarta, 13630','350 gram','1–2 DAY','VA · BCA'])expect(detail.textContent).toContain(text);
  expect(detail.querySelectorAll('table caption')).toHaveLength(3); // Two price tables and the one populated prescription.
  expect(summary.querySelector('[data-testid=admin-order-product-subtotal]').textContent).toBe('Rp 700000');
  expect(summary.querySelector('[data-testid=admin-order-lens-subtotal]').textContent).toBe('Rp 50000');
  expect(summary.querySelector('[data-testid=admin-order-addon-subtotal]').textContent).toBe('Rp 20000');
  expect(summary.querySelector('[data-testid=admin-order-tinting-subtotal]').textContent).toBe('Rp 80000');
  expect(summary.textContent).toContain('WELCOME');expect(summary.textContent).toContain('−Rp 10000');expect(summary.textContent).toContain('Poin (5)');
  expect(summary.querySelector('[data-testid=admin-order-total]').textContent).toBe('Rp 841000');
  expect(api.get.mock.calls.map(([url])=>url)).toEqual(['/admin/orders']);
});

test('old orders retain their saved totals when component or shipping details are absent',async()=>{
  orders=[{...fixture(),payment_mode:'cod',payment_provider:'cod',payment_status:'cod_pending',shipping_details:null,items:[{id:'legacy',product_name:'Produk lama',quantity:1,unit_price:150000,subtotal:150000}],subtotal:150000,total:141000}];
  await mount();
  expect(modal().textContent).toContain('Produk lama');
  expect(modal().textContent).toContain('Rincian harga per komponen tidak tersimpan lengkap');
  expect(modal().querySelector('[data-testid=admin-order-lens-subtotal]')).toBeNull();
  expect(modal().querySelector('[data-testid=admin-order-total]').textContent).toBe('Rp 141000');
  expect(modal().textContent).toContain('COD · Bayar di Tempat');
  expect(modal().textContent).not.toContain('undefined');expect(modal().textContent).not.toContain('NaN');
});

test('private prescription download still requests the authenticated endpoint and reports denied access',async()=>{
  await mount();
  api.get.mockRejectedValueOnce({response:{status:403}});
  await click(button('Unduh foto resep',modal()));
  expect(api.get).toHaveBeenLastCalledWith('/prescriptions/uploads/photo',{responseType:'blob'});
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('akses tidak diizinkan'));
});

test('status and shipment controls continue to operate from the expanded modal',async()=>{
  await mount();
  await click(button('Siapkan pengiriman',modal()));
  expect(api.get).toHaveBeenLastCalledWith('/admin/orders/order/shipment/pickup-times');
  await click(button('Pesan pengiriman',modal()));
  expect(api.post).toHaveBeenCalledWith('/admin/orders/order/shipment',{});
  orders=[{...orders[0],status:'processing'}];
  await click(host.querySelector('[data-testid=admin-set-processing-MEOW-123]'));
  expect(api.post).toHaveBeenLastCalledWith('/admin/orders/order/status',{status:'processing'});
  expect(modal().textContent).toContain('Diproses');
});

test('DOKU status refresh keeps the detail and updated payment information visible',async()=>{
  await mount();
  api.post.mockResolvedValueOnce({data:{order:{...orders[0],payment_status:'pending'}}});
  await click(button('Periksa status DOKU',modal()));
  expect(api.post).toHaveBeenCalledWith('/admin/orders/order/payment/refresh');
  expect(modal().textContent).toContain('Ringkasan Pesanan');
});

test('expanded detail stays open after outside click or Escape and closes through Batalkan',async()=>{
  await mount();const detail=modal();
  await click(detail.parentElement);
  await act(async()=>detail.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
  expect(modal()).toBe(detail);
  await click(button('Batalkan',detail));expect(modal()).toBeNull();
});
