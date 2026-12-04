import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import AdminProducts from './AdminProducts';
import { api } from '../../lib/api';
import { toast } from 'sonner';

jest.mock('../../lib/api', () => ({ api: {get:jest.fn(),post:jest.fn(),put:jest.fn()}, apiError:(e,fallback)=>e.response?.data?.detail||fallback, formatIDR:value=>`Rp ${value}` }));
jest.mock('sonner', () => ({toast:{success:jest.fn(),error:jest.fn()}}));
jest.mock('../../components/ImagePicker', () => () => null);
jest.mock('../../components/RichTextEditor', () => ({ value, onChange, testId }) => <textarea data-testid={testId} value={value} onChange={event => onChange(event.target.value)} />);
jest.mock('./FrameSpecificationEditor', () => () => null);

let root,host,products;
const makeProduct = (id,is_active=true) => ({id,name:`Frame ${id}`,sku:id,product_type:'frame',price:100,lens_type_prices:[{lens_type_id:'clear',price:100,is_active:true}],is_active,main_image:'/frame.png',variants:[]});
const click = async node => act(async()=>node.click());
const mount = async()=>act(async()=>root.render(<AdminProducts />));

test('editing a lens price submits only writable matrix fields and retains independent type prices',async()=>{
  products[0]={...products[0],description:'Description',lens_type_prices:[{lens_type_id:'clear',name:'Clear',code:'clear',price:5000,discount_price:4000,is_active:true,enable_tinting:true}]};
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/admin/categories'?Promise.resolve({data:{categories:[{id:'clear',group_type:'lens_type',code:'clear',name:'Clear',is_active:true}]}}):fallback(url,config));
  await mount();await click(host.querySelector('[data-testid=edit-a]'));
  const form=host.querySelector('[data-testid=product-form]');
  const price=[...form.querySelectorAll('input')].find(input=>input.labels?.[0]?.textContent.includes('Harga normal Clear'));
  await typeInput(price,'6000');
  await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  const body=api.put.mock.calls[0][1];
  expect(body.lens_type_prices).toEqual([{lens_type_id:'clear',price:'6000',discount_price:4000,is_active:true}]);
  expect(body.category_ids).toContain('clear');
  expect(body).not.toHaveProperty('price');expect(body).not.toHaveProperty('discount_price');
  expect(form.querySelector('[data-testid=pf-price]')).toBeNull();expect(form.querySelector('[data-testid=pf-disc]')).toBeNull();
});

test('an active new product cannot be saved without a lens-owned price',async()=>{
  await mount();await click(host.querySelector('[data-testid=new-product-btn]'));
  await typeInput(host.querySelector('[data-testid=pf-name]'),'Unpriced frame');
  await typeInput(host.querySelector('[data-testid=pf-desc]'),'Description');
  await act(async()=>host.querySelector('[data-testid=product-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  expect(api.post).not.toHaveBeenCalled();expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('harga per Jenis Lensa'));
});
const typeInput=async(node,value)=>act(async()=>{
  Object.getOwnPropertyDescriptor(node instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(node,value);
  node.dispatchEvent(new Event('input',{bubbles:true}));
});
beforeEach(()=>{
  jest.clearAllMocks();jest.spyOn(window,'confirm').mockReturnValue(true);
  products=[makeProduct('a'),makeProduct('b',false)];
  api.get.mockImplementation((url,config)=>{
    if(url==='/admin/products'){
      const {q='',page=1,limit=50}=config.params;
      const filtered=products.filter(product=>product.name.toLowerCase().includes(q.toLowerCase()));
      return Promise.resolve({data:{products:filtered.slice((page-1)*limit,page*limit),total:filtered.length}});
    }
    return Promise.resolve({data:{categories:[{id:'clear',group_type:'lens_type',code:'clear',name:'Clear',is_active:true}],brands:[]}});
  });
  api.post.mockImplementation((url,{action,product_ids})=>{
    products=action==='delete'?products.filter(product=>!product_ids.includes(product.id)):products.map(product=>product_ids.includes(product.id)?{...product,is_active:false}:product);
    return Promise.resolve({data:{ok:true}});
  });
  api.put.mockResolvedValue({data:{ok:true}});
  host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();jest.restoreAllMocks();});

test('product edit preserves unsaved inputs on backdrop click and Escape until cancelled',async()=>{
  products[0]={...products[0],description:'Original description'};
  await mount();await click(host.querySelector('[data-testid=edit-a]'));
  const form=host.querySelector('[data-testid=product-form]');
  await typeInput(form.querySelector('[data-testid=pf-name]'),'Unsaved product name');
  await typeInput(form.querySelector('[data-testid=pf-desc]'),'Unsaved description');
  await click(form.parentElement);
  await act(async()=>form.querySelector('input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
  expect(host.querySelector('[data-testid=product-form]')).toBe(form);
  expect(form.querySelector('[data-testid=pf-name]').value).toBe('Unsaved product name');
  expect(form.querySelector('[data-testid=pf-desc]').value).toBe('Unsaved description');
  expect(api.put).not.toHaveBeenCalled();expect(api.post).not.toHaveBeenCalled();
  await click(form.querySelector('[data-testid=pf-cancel]'));
  expect(host.querySelector('[data-testid=product-form]')).toBeNull();
});

test('create includes a nonnegative sales adjustment and shows the customer total',async()=>{
  await mount();await click(host.querySelector('[data-testid=new-product-btn]'));
  const input=host.querySelector('[data-testid=pf-sold-adjustment]');
  expect(input.value).toBe('0');expect(input.labels[0].textContent).toContain('Pertambahan QTY Terjual');
  await typeInput(host.querySelector('[data-testid=pf-name]'),'New frame');
  await typeInput(host.querySelector('[data-testid=pf-desc]'),'Description');
  await typeInput(input,'100');
  expect(host.querySelector('[data-testid=pf-sold-total]').textContent).toContain('Ditampilkan ke pelanggan: 100');
  await click([...host.querySelectorAll('fieldset')].find(node=>node.querySelector('legend')?.textContent==='Harga Produk per Jenis Lensa').querySelector('input[type=checkbox]'));
  await typeInput([...host.querySelectorAll('input')].find(input=>input.labels?.[0]?.textContent.includes('Harga normal Clear')),'100');
  api.post.mockResolvedValue({data:{ok:true}});
  await act(async()=>host.querySelector('[data-testid=product-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  expect(api.post).toHaveBeenCalledWith('/admin/products',expect.objectContaining({sold_count_adjustment:100}));
});

test('edit replaces the saved adjustment and leaves the transaction counter out of the update',async()=>{
  products[0]={...products[0],description:'Description',sold_count:12,sold_count_adjustment:100};
  await mount();await click(host.querySelector('[data-testid=edit-a]'));
  expect(host.querySelector('[data-testid=pf-sold-adjustment]').value).toBe('100');
  expect(host.querySelector('[data-testid=pf-sold-total]').textContent).toContain('Ditampilkan ke pelanggan: 112');
  await typeInput(host.querySelector('[data-testid=pf-sold-adjustment]'),'35');
  expect(host.querySelector('[data-testid=pf-sold-total]').textContent).toContain('Ditampilkan ke pelanggan: 47');
  await act(async()=>host.querySelector('[data-testid=product-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  expect(api.put).toHaveBeenCalledWith('/admin/products/a',expect.objectContaining({sold_count_adjustment:35}));
  expect(api.put.mock.calls[0][1]).not.toHaveProperty('sold_count');
});

test.each(['-1','1.5'])('invalid sales adjustment %s cannot be submitted',async value=>{
  products[0]={...products[0],description:'Description'};
  await mount();await click(host.querySelector('[data-testid=edit-a]'));
  await typeInput(host.querySelector('[data-testid=pf-sold-adjustment]'),value);
  await act(async()=>host.querySelector('[data-testid=product-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  expect(api.put).not.toHaveBeenCalled();expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Pertambahan QTY Terjual'));
});

test('inactive variants are identified and can be activated without changing their SKU or stock',async()=>{
  products[0]={...products[0],description:'<p>Frame Olbia</p>',variants:['Leopard','Mostgreen','Taupe','Grey'].map((color,index)=>({id:`v${index}`,sku:`SKU-${index}`,color,size:'M',stock:10,reserved:0,is_active:index!==3}))};
  await mount();await click(host.querySelector('[data-testid="edit-a"]'));
  expect(host.querySelector('[data-testid="pf-variant-count"]').textContent).toBe('(4 total, 3 aktif)');
  expect(host.querySelector('[data-testid="pf-variant-3"] legend').textContent).toContain('Nonaktif');
  expect(host.querySelector('[data-testid="pf-variant-active-3"]').checked).toBe(false);
  await click(host.querySelector('[data-testid="pf-variant-active-3"]'));
  expect(host.querySelector('[data-testid="pf-variant-count"]').textContent).toBe('(4 total, 4 aktif)');
  await act(async()=>host.querySelector('[data-testid="product-form"]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  expect(api.put).toHaveBeenCalledWith('/admin/products/a',expect.objectContaining({variants:products[0].variants.map(v=>{const next={...v,is_active:true};delete next.size;return next;})}));
});

test('new variants do not contain sizes and legacy sizes are removed from edited product payloads',async()=>{
  products[0]={...products[0],description:'Description',variants:[{id:'old',sku:'SKU-M',color:'Silver',size:'M',stock:10,is_active:true}]};
  await mount();await click(host.querySelector('[data-testid=edit-a]'));
  expect(host.querySelector('[placeholder=Size]')).toBeNull();expect(host.querySelector('[data-testid=product-form]').textContent).not.toContain('Ukuran varian');
  await act(async()=>host.querySelector('[data-testid=product-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  expect(api.put.mock.calls[0][1].variants[0]).toEqual({id:'old',sku:'SKU-M',color:'Silver',stock:10,is_active:true});
  await click(host.querySelector('[data-testid=new-product-btn]'));
  await typeInput(host.querySelector('[data-testid=pf-name]'),'New frame');await typeInput(host.querySelector('[data-testid=pf-desc]'),'Description');
  await click(host.querySelector('[data-testid=pf-add-variant]'));
  await click([...host.querySelectorAll('fieldset')].find(node=>node.querySelector('legend')?.textContent==='Harga Produk per Jenis Lensa').querySelector('input[type=checkbox]'));
  await typeInput([...host.querySelectorAll('input')].find(input=>input.labels?.[0]?.textContent.includes('Harga normal Clear')),'100');
  api.post.mockResolvedValue({data:{ok:true}});
  await act(async()=>host.querySelector('[data-testid=product-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  const variants=api.post.mock.calls.find(([url])=>url==='/admin/products')[1].variants;
  expect(variants).toHaveLength(2);for(const variant of variants)expect(variant).not.toHaveProperty('size');
});

test('saving other product changes preserves inactive variants and new variants start active',async()=>{
  products[0]={...products[0],description:'<p>Frame</p>',variants:[{id:'grey',sku:'GREY',color:'Grey',stock:10,is_active:false}]};
  await mount();await click(host.querySelector('[data-testid="edit-a"]'));
  await act(async()=>host.querySelector('[data-testid="product-form"]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  expect(api.put).toHaveBeenCalledWith('/admin/products/a',expect.objectContaining({variants:[expect.objectContaining({id:'grey',sku:'GREY',is_active:false,stock:10})]}));
  await click(host.querySelector('[data-testid="new-product-btn"]'));
  expect(host.querySelector('[data-testid="pf-variant-active-0"]').checked).toBe(true);
  await click(host.querySelector('[data-testid="pf-add-variant"]'));
  expect(host.querySelector('[data-testid="pf-variant-active-1"]').checked).toBe(true);
});

test('row actions distinguish deactivation from deletion, including inactive products',async()=>{
  await mount();
  expect(host.querySelector('[data-testid="deactivate-b"]').disabled).toBe(true);
  expect(host.querySelector('[data-testid="delete-b"]').disabled).toBe(false);
  await click(host.querySelector('[data-testid="deactivate-a"]'));
  expect(api.post).toHaveBeenLastCalledWith('/admin/products/bulk-actions',{action:'deactivate',product_ids:['a']});
  expect(host.querySelector('[data-testid="product-row-a"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="deactivate-a"]').disabled).toBe(true);
  await click(host.querySelector('[data-testid="delete-b"]'));
  expect(api.post).toHaveBeenLastCalledWith('/admin/products/bulk-actions',{action:'delete',product_ids:['b']});
  expect(host.querySelector('[data-testid="product-row-b"]')).toBeNull();
  expect(host.querySelector('[data-testid="product-row-a"]')).not.toBeNull();
});

test('select all supports bulk deactivation and clears selection after success',async()=>{
  await mount();
  const header=host.querySelector('[aria-label="Pilih semua produk pada halaman ini"]');
  expect(host.querySelector('[data-testid="bulk-delete-products"]').disabled).toBe(true);
  await click(host.querySelector('[aria-label="Pilih Frame a"]'));
  expect(header.indeterminate).toBe(true);
  await click(header);
  expect(header.checked).toBe(true);expect(header.indeterminate).toBe(false);
  await click(host.querySelector('[data-testid="bulk-deactivate-products"]'));
  expect(api.post).toHaveBeenCalledWith('/admin/products/bulk-actions',{action:'deactivate',product_ids:['a','b']});
  expect(host.querySelectorAll('tbody tr')).toHaveLength(2);
  expect(host.querySelector('[role="status"]').textContent).toBe('0 produk dipilih');
});

test('bulk deletion removes selected rows after confirmation',async()=>{
  await mount();
  await click(host.querySelector('thead input'));
  await click(host.querySelector('[data-testid="bulk-delete-products"]'));
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Hapus 2 produk terpilih'));
  expect(api.post).toHaveBeenCalledWith('/admin/products/bulk-actions',{action:'delete',product_ids:['a','b']});
  expect(host.querySelectorAll('tbody tr')).toHaveLength(0);
  expect(host.textContent).toContain('Belum ada produk.');
});

test('cancelling and rejecting a bulk action preserve selected rows',async()=>{
  await mount();await click(host.querySelector('thead input'));
  window.confirm.mockReturnValue(false);
  await click(host.querySelector('[data-testid="bulk-delete-products"]'));
  expect(api.post).not.toHaveBeenCalled();
  expect(host.querySelector('[role="status"]').textContent).toBe('2 produk dipilih');
  window.confirm.mockReturnValue(true);
  api.post.mockRejectedValue({response:{data:{detail:'Sebagian produk tidak ditemukan.'}}});
  await click(host.querySelector('[data-testid="bulk-delete-products"]'));
  expect(host.querySelector('[role="alert"]').textContent).toContain('Sebagian produk tidak ditemukan.');
  expect(host.querySelectorAll('tbody tr')).toHaveLength(2);
  expect(host.querySelector('[role="status"]').textContent).toBe('2 produk dipilih');
  expect(host.querySelector('[data-testid="bulk-delete-products"]').disabled).toBe(false);
});

test('changing search and page clears selections and never selects hidden products',async()=>{
  products=Array.from({length:51},(_,i)=>makeProduct(String(i+1)));
  await mount();await click(host.querySelector('thead input'));
  expect(host.querySelector('[role="status"]').textContent).toBe('50 produk dipilih');
  await click([...host.querySelectorAll('button')].find(node=>node.textContent==='Berikutnya'));
  expect(host.querySelector('[role="status"]').textContent).toBe('0 produk dipilih');
  expect(host.querySelectorAll('tbody tr')).toHaveLength(1);
  await click(host.querySelector('thead input'));
  await click(host.querySelector('[data-testid="bulk-delete-products"]'));
  expect(api.post).toHaveBeenCalledWith('/admin/products/bulk-actions',{action:'delete',product_ids:['51']});
  await click(host.querySelector('thead input'));
  const search=host.querySelector('[data-testid="admin-product-search"]');
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,'Frame 2');search.dispatchEvent(new Event('input',{bubbles:true}));});
  expect(host.querySelector('[role="status"]').textContent).toBe('0 produk dipilih');
  expect(host.querySelector('[data-testid="product-row-1"]')).toBeNull();
});

test('buttons are disabled while an action is pending to prevent duplicate requests',async()=>{
  let resolve;api.post.mockImplementation(()=>new Promise(done=>{resolve=done;}));
  await mount();await click(host.querySelector('thead input'));
  await click(host.querySelector('[data-testid="bulk-delete-products"]'));
  expect(host.querySelector('[data-testid="bulk-delete-products"]').disabled).toBe(true);
  expect(host.querySelector('thead input').disabled).toBe(true);
  await click(host.querySelector('[data-testid="bulk-deactivate-products"]'));
  expect(api.post).toHaveBeenCalledTimes(1);
  await act(async()=>resolve({data:{ok:true}}));
  expect(host.querySelector('[data-testid="admin-product-search"]').disabled).toBe(false);
});

test('duplicate opens the independent inactive copy in Edit and leaves the original unchanged',async()=>{
  const copy = { ...makeProduct('copy',false), name:'Frame a (Salinan)', sku:'a-COPY-NEW', description:'Copied description',
    gallery:[], category_ids:[], badges:[], segments:[], variants:[{id:'copy-variant',sku:'VAR-COPY-NEW',stock:0,reserved:0}] };
  api.post.mockImplementation(async url=>{
    expect(url).toBe('/admin/products/a/duplicate');
    products=[copy,...products]; return {data:{ok:true,product:copy}};
  });
  await mount();
  await click(host.querySelector('[data-testid="duplicate-a"]'));
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[data-testid="product-form"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="pf-name"]').value).toBe('Frame a (Salinan)');
  expect(host.querySelector('[aria-label="SKU produk"]').value).toBe('a-COPY-NEW');
  expect(host.querySelector('[data-testid="pf-active"]').checked).toBe(false);
  expect(host.querySelector('[data-testid="product-row-a"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="product-row-copy"]').textContent).toContain('Nonaktif');
  expect(products.find(product=>product.id==='a').is_active).toBe(true);
  expect(window.confirm).not.toHaveBeenCalled();
});

test('a failed duplicate preserves the list and repeated clicks cannot send concurrent copies',async()=>{
  let reject;
  api.post.mockImplementation(()=>new Promise((_resolve,fail)=>{reject=fail;}));
  await mount();
  await click(host.querySelector('[data-testid="duplicate-a"]'));
  expect(host.querySelector('[data-testid="duplicate-a"]').disabled).toBe(true);
  await click(host.querySelector('[data-testid="duplicate-a"]'));
  expect(api.post).toHaveBeenCalledTimes(1);
  await act(async()=>reject({response:{data:{detail:'Produk sudah dihapus dari katalog'}}}));
  expect(host.querySelector('[role="alert"]').textContent).toContain('Produk sudah dihapus');
  expect(host.querySelectorAll('tbody tr')).toHaveLength(2);
  expect(host.querySelector('[data-testid="product-form"]')).toBeNull();
  expect(host.querySelector('[data-testid="duplicate-a"]').disabled).toBe(false);
});
