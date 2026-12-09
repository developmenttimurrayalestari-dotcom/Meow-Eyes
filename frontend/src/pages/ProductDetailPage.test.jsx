import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProductDetailPage from "./ProductDetailPage";
import { api } from "../lib/api";
import { toast } from 'sonner';

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ ...jest.requireActual("react-router-dom"), useNavigate: () => mockNavigate }));
jest.mock("../lib/api", () => ({ api: { get: jest.fn(), post: jest.fn(), patch: jest.fn() }, apiError: (err, fallback) => fallback, imageSrc: (value) => value, formatIDR: (value) => `Rp ${value}` }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../contexts/AuthContext", () => ({ useAuth: () => ({ user: { user_id: "buyer" }, refreshCartCount: jest.fn() }) }));
jest.mock("../components/VirtualTryOn", () => ({productId}) => <div data-testid="product-try-on" data-product-id={productId} />);

let host, root, resolveFirst, resolveSecond;
const product = { id: "frame", slug: "frame", name: "Frame", price: 100, product_type: "frame", lens_type_options:[{lens_type_id:'t1',code:'clear',name:'Clear',enable_tinting:true},{lens_type_id:'t2',code:'uv420',name:'UV420',enable_tinting:false},{lens_type_id:'plain',code:'frame-only',name:'Frame Only',frame_only:true}], variants: [
  { id: "v1", sku: "SILVER", color: "Silver", stock: 10, reserved: 0, price_override: null },
  { id: "v2", sku: "BLACK", color: "Black", stock: 10, reserved: 0, price_override: 200 },
] };
const bundle = (variantId, total) => ({ data: { frame: { id: "frame", variant_id: variantId }, picks: [
  { tier: "basic", label: "Hemat",   frame_variant_id: variantId, lens_product_name: "Lensa", lens_index_id: "index", lens_index_name: "1.56", available: true, available_stock: 10, bundle_total: total, savings: 0 },
] } });
const click = async (node) => act(async () => node.dispatchEvent(new MouseEvent("click", { bubbles: true })));

test('bundle prices change with type, include the index and Frame Only does not require a package prescription',async()=>{
  const prices=[{lens_type_id:'t1',code:'clear',name:'Clear',price:5000,discount_price:4000,is_active:true,enable_tinting:false},
    {lens_type_id:'plain',code:'frame-only',name:'Frame Only',price:2500,discount_price:null,is_active:true,frame_only:true}];
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>{
    if(url==='/products/frame')return Promise.resolve({data:{product:{...product,product_type:'package',lens_type_options:prices,lens_type_prices:prices},breadcrumb:[],reviews:[],related:[]}});
    if(url.endsWith('/optical-options'))return fallback(url,config).then(response=>({data:{...response.data,lens_type_prices:prices}}));
    return fallback(url,config);
  });
  await mount();
  const select=async(value)=>click(host.querySelector(`[data-testid=product-lens-type-${value}]`));
  await select('clear');
  expect(host.querySelector('[data-testid=pd-price]').textContent).toBe('Rp 4000');
  expect(host.querySelector('[data-testid=product-lens-index]')).toBeNull();
  expect(host.querySelector('[data-testid=choose-tinting-frame]')).toBeNull();
  await select('frame-only');
  expect(host.querySelector('[data-testid=pd-price]').textContent).toBe('Rp 2500');
  expect(host.querySelector('[data-testid=product-lens-index]')).toBeNull();
  expect(host.querySelector('[data-testid=product-lens-type-choices]')).not.toBeNull();
  await click(host.querySelector('[data-testid=add-to-cart-btn]'));await click(host.querySelector('[data-testid=addon-skip]'));
  expect(api.post).toHaveBeenCalledWith('/cart',expect.objectContaining({lens_type_id:'plain',tinting_id:null}));
});
beforeEach(() => {
  jest.clearAllMocks();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  const second = new Promise((resolve) => { resolveSecond = resolve; });
  api.get.mockImplementation((url, config) => {
    if (url === "/products/frame") return Promise.resolve({ data: { product, breadcrumb: [], reviews: [], related: [] } });
    if (url === "/products/frame/frame-specification") return Promise.resolve({ data: { specification: { a: 52, b: 38, dbl: 18, ed: 58, enabled: true }, variants: [{ variant_id: "v1", inherit_default: true }, { variant_id: "v2", inherit_default: false, specification: { a: 56, b: 40, dbl: 18, ed: 64, enabled: true } }] } });
    if(url.endsWith('/optical-options')) return Promise.resolve({data:{items:[
      {id:'clear161',name:'Clear 1.61',index_value:'1.61',additional_price:60000,lens_types:[{id:'t1',code:'clear',name:'Clear'}]},
      {id:'clear167',name:'Clear 1.67',index_value:'1.67',additional_price:90000,lens_types:[{id:'t1',code:'clear',name:'Clear'}]},
      {id:'uv161',name:'UV420 1.61',index_value:'1.61',additional_price:100000,lens_types:[{id:'t2',code:'uv420',name:'UV420'}]},
    ]}});
    if (url.startsWith("/lens/options")) return Promise.resolve({ data: { lens_products: [{ id: "lens", name: "Lensa", price: 80, discount_price: null, variants: [{ id: "lens-first", price_override: 30, stock: 10, reserved: 0 }] }], lens_indexes: [] } });
    if (url.startsWith("/lens/recommended")) return config.params.variant_id === "v2" ? second : first;
    return Promise.reject(new Error("Unexpected API"));
  });
  api.post.mockResolvedValue({ data: { ok: true } });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const mount = async (path='/products/frame') => act(async () => root.render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/products/:slug" element={<ProductDetailPage />} /></Routes></MemoryRouter>));

test('four active variants remain selectable and the fourth variant is used when adding to cart',async()=>{
  const variants=['Leopard','Mostgreen','Taupe','Grey'].map((color,index)=>({id:`v${index+1}`,sku:color.toUpperCase(),color,size:'M',stock:10,reserved:0,is_active:true}));
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/products/frame'?Promise.resolve({data:{product:{...product,variants},breadcrumb:[],reviews:[],related:[]}}):fallback(url,config));
  await mount();
  expect(host.querySelectorAll('[data-testid="variant-list"] button')).toHaveLength(4);
  await click(host.querySelector('[data-testid="variant-GREY"]'));
  await click(host.querySelector('[data-testid="add-to-cart-btn"]'));
  await click(host.querySelector('[data-testid="addon-skip"]'));
  expect(api.post).toHaveBeenCalledWith('/cart',expect.objectContaining({product_id:'frame',variant_id:'v4',quantity:1}));
});

test('legacy variant sizes are hidden while the selected variant ID is retained',async()=>{
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/products/frame'?Promise.resolve({data:{product:{...product,variants:product.variants.map(v=>({...v,size:'M'}))},breadcrumb:[],reviews:[],related:[]}}):fallback(url,config));
  await mount();
  expect(host.querySelector('[data-testid=variant-SILVER]').textContent.trim()).toBe('Silver');
  expect(host.querySelector('[data-testid=variant-BLACK]').textContent.trim()).toBe('Black');
  await click(host.querySelector('[data-testid=variant-BLACK]'));await click(host.querySelector('[data-testid=add-to-cart-btn]'));await click(host.querySelector('[data-testid=addon-skip]'));
  expect(api.post).toHaveBeenCalledWith('/cart',expect.objectContaining({product_id:'frame',variant_id:'v2',quantity:1}));
});


test.each([
  [['/green.png','/taupe.png','/grey.png'],['/leopard.png','/green.png','/taupe.png','/grey.png']],
  [['/leopard.png','/green.png','/leopard.png',''],['/leopard.png','/green.png']],
  [[],['/leopard.png']],
])('product gallery includes its main image and distinct additional photos (%j)',async(gallery,expected)=>{
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/products/frame'?Promise.resolve({data:{product:{...product,main_image:'/leopard.png',gallery},breadcrumb:[],reviews:[],related:[]}}):fallback(url,config));
  await mount();
  expect([...host.querySelectorAll('[data-testid="gallery-thumbs"] img')].map(img=>img.getAttribute('src'))).toEqual(expected);
  await click(host.querySelector(`[data-testid="thumb-${expected.length-1}"]`));
  expect(host.querySelector('[data-testid="gallery-main"] img').getAttribute('src')).toBe(expected[expected.length-1]);
});


test.each(['frame','package','lens'])('product detail VTO eligibility for %s',async kind=>{
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/products/frame'?Promise.resolve({data:{product:{...product,product_type:kind,variants:[]},breadcrumb:[],reviews:[],related:[]}}):fallback(url,config));
  await mount();
  expect(Boolean(host.querySelector('[data-testid="product-try-on"]'))).toBe(kind!=='lens');
});

const choosePrescriptionPhoto = async (file) => {
  await mount();
  const input = host.querySelector('input[type="file"]');
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
};

test.each([true, false])('detail stock visibility (%s) preserves per-variant quantity limits', async visible => {
  const fallback = api.get.getMockImplementation();
  const variants = [{ ...product.variants[0], stock: 10, reserved: 2 }, { ...product.variants[1], stock: 3, reserved: 1 }];
  api.get.mockImplementation((url, config) => url === '/products/frame'
    ? Promise.resolve({ data: { product: { ...product, variants, stock_display: { cards: !visible, detail: visible } }, related: [] } })
    : fallback(url, config));
  await mount();
  expect(host.querySelector('[data-testid=pd-stock]')?.textContent ?? null).toBe(visible ? 'Stok: 8' : null);
  await click(host.querySelector('[data-testid=variant-BLACK]'));
  expect(host.querySelector('[data-testid=pd-stock]')?.textContent ?? null).toBe(visible ? 'Stok: 2' : null);
  await click(host.querySelector('[data-testid=qty-plus]'));
  expect(host.querySelector('[data-testid=qty-display]').textContent).toBe('2');
  expect(host.querySelector('[data-testid=qty-plus]').disabled).toBe(true);
  expect(host.querySelector('[data-testid=add-to-cart-btn]').disabled).toBe(false);
});


test("prescription photo replaces manual fields and its private upload is linked to the cart", async () => {
  URL.createObjectURL = jest.fn(() => "blob:prescription-preview");
  URL.revokeObjectURL = jest.fn();
  const file = new File(["photo"], "resep.png", { type: "image/png" });
  await choosePrescriptionPhoto(file);
  expect(host.querySelector('[aria-label="Kanan (OD) SPH"]')).toBeNull();
  expect(host.querySelector('img[alt="Pratinjau foto resep kacamata"]').getAttribute("src")).toBe("blob:prescription-preview");
  expect(api.post).not.toHaveBeenCalled();
  api.post.mockResolvedValueOnce({ data: { id: "private-rx" } }).mockResolvedValueOnce({ data: { ok: true } });
  await click(host.querySelector('[data-testid="add-to-cart-btn"]'));
  await click(host.querySelector('[data-testid="addon-skip"]'));
  expect(api.post.mock.calls[0][0]).toBe("/uploads/prescription");
  expect(api.post.mock.calls[0][1].get("file")).toBe(file);
  expect(api.post).toHaveBeenLastCalledWith("/cart", expect.objectContaining({ prescription: expect.objectContaining({ attachment_upload_id: "private-rx" }) }));
  await click(host.querySelector('[aria-label="Hapus foto resep"]'));
  expect(host.querySelector('img[alt="Pratinjau foto resep kacamata"]')).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:prescription-preview");
});


test("unsupported prescription files are rejected without uploading", async () => {
  await choosePrescriptionPhoto(new File(["svg"], "resep.svg", { type: "image/svg+xml" }));
  expect(host.querySelector('[role="alert"]').textContent).toContain("maksimal 8 MB");
  expect(api.post).not.toHaveBeenCalled();
});


test("failed prescription upload prevents adding a cart item without its photo", async () => {
  URL.createObjectURL = jest.fn(() => "blob:prescription-preview");
  URL.revokeObjectURL = jest.fn();
  await choosePrescriptionPhoto(new File(["photo"], "resep.jpg", { type: "image/jpeg" }));
  api.post.mockRejectedValueOnce(new Error("Upload failed"));
  await click(host.querySelector('[data-testid="buy-now-btn"]'));
  await click(host.querySelector('[data-testid="addon-skip"]'));
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post.mock.calls[0][0]).toBe("/uploads/prescription");
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(host.querySelector('[data-testid="add-to-cart-btn"]').disabled).toBe(false);
});


test("Meowsurement entry carries selected product and variant and shows its actual geometry", async () => {
  await mount();
  expect(host.querySelector('[data-testid="open-meowsurement"]').getAttribute("href")).toBe("/meowsurement/?product_id=frame&variant_id=v1");
  expect(host.querySelector('[data-testid="product-frame-spec-a"]').textContent).toBe("52 mm");
  await click(host.querySelector('[data-testid="variant-BLACK"]'));
  expect(host.querySelector('[data-testid="open-meowsurement"]').getAttribute("href")).toBe("/meowsurement/?product_id=frame&variant_id=v2");
  expect(host.querySelector('[data-testid="product-frame-spec-a"]').textContent).toBe("56 mm");
});

test('lens types are chips below variants and outside the prescription panel without master requests',async()=>{
  await mount();
  const variants=host.querySelector('[data-testid=variant-list]'),choices=host.querySelector('[data-testid=product-lens-type-choices]'),panel=host.querySelector('[data-testid=product-optical-options]');
  expect(variants.compareDocumentPosition(choices)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(choices.compareDocumentPosition(host.querySelector('[data-testid=qty-display]'))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(panel.querySelector('select')).toBeNull();
  await click(host.querySelector('[data-testid=product-lens-type-uv420]'));
  await click(host.querySelector('[data-testid=add-to-cart-btn]'));await click(host.querySelector('[data-testid=addon-skip]'));
  expect(api.post).toHaveBeenCalledWith('/cart',expect.objectContaining({lens_type_id:'t2'}));
  expect(api.post.mock.calls[0][1]).not.toHaveProperty('lens_index_id');
  expect(api.get.mock.calls.some(([url])=>url.includes('optical-options')||url.includes('lens-products'))).toBe(false);
});

test('tinting and notes stay in the product draft until one cart request saves them together',async()=>{
  const fallback=api.get.getMockImplementation();
  const color={id:'black',code:'04S',name:'Black',kind:'solid',group:'fashion',hex_color:'#000000',additional_price:60000};
  api.get.mockImplementation((url,config)=>url==='/tinting'?Promise.resolve({data:{items:[color]}}):fallback(url,config));
  await mount();
  await click(host.querySelector('[data-testid=product-lens-type-clear]'));
  const tintingButton=host.querySelector('[data-testid=choose-tinting-frame]');
  expect(tintingButton.textContent).toBe('Pilih Tinting / Warna');
  expect(host.querySelectorAll('[data-testid=choose-tinting-frame]')).toHaveLength(1);
  expect(host.querySelector('[data-testid=buy-now-btn]').compareDocumentPosition(tintingButton)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(tintingButton.compareDocumentPosition(host.querySelector('[data-testid=product-optical-options]'))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(host.querySelector('[data-testid=product-optical-options] [data-testid=tinting-frame]')).toBeNull();
  await click(host.querySelector('[data-testid=choose-tinting-frame]'));
  expect(document.querySelector('[role=dialog]').textContent).toContain('Black');
  await click(document.querySelector('[role=dialog] input[type=radio]'));
  expect(document.querySelector('[role=dialog]')).toBeNull();
  expect(host.querySelector('[data-testid=tinting-details]').textContent).toContain('Black');
  const notes=host.querySelector('textarea');
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(notes,'Catatan per produk');notes.dispatchEvent(new Event('input',{bubbles:true}));});
  expect(api.patch).not.toHaveBeenCalled();expect(api.post).not.toHaveBeenCalled();
  await click(host.querySelector('[data-testid=add-to-cart-btn]'));await click(host.querySelector('[data-testid=addon-skip]'));
  expect(api.post).toHaveBeenCalledWith('/cart',expect.objectContaining({tinting_id:'black',prescription:expect.objectContaining({notes:'Catatan per produk'})}));
});

test('the tinting button follows the selected lens type setting and clears unavailable colors',async()=>{
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/tinting'?Promise.resolve({data:{items:[{id:'black',name:'Black',code:'04S',kind:'solid',hex_color:'#000000'}]}}):fallback(url,config));
  await mount();expect(host.querySelector('[data-testid=choose-tinting-frame]')).toBeNull();
  await click(host.querySelector('[data-testid=product-lens-type-clear]'));
  await click(host.querySelector('[data-testid=choose-tinting-frame]'));
  await click(document.querySelector('[role=dialog] input[type=radio]'));
  expect(host.querySelector('[data-testid=tinting-details]')).not.toBeNull();
  await click(host.querySelector('[data-testid=product-lens-type-uv420]'));
  expect(host.querySelector('[data-testid=choose-tinting-frame]')).toBeNull();
  expect(host.querySelector('[data-testid=tinting-details]')).toBeNull();
  await click(host.querySelector('[data-testid=product-lens-type-clear]'));
  expect(host.querySelector('[data-testid=choose-tinting-frame]')).not.toBeNull();
  expect(host.querySelector('[data-testid=tinting-details]')).toBeNull();
});

test('editing from checkout updates the owned row instead of adding a duplicate product',async()=>{
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/cart'?Promise.resolve({data:{items:[{id:'owned',product:{...product},variant_id:'v2',quantity:2,lens_type_id:'t1',prescription:{notes:'Saved notes'}}]}}):fallback(url,config));
  api.patch.mockResolvedValue({data:{cart_item:{id:'owned'}}});
  await mount({pathname:'/products/frame',search:'?cart_item_id=owned',state:{checkout_item_ids:['owned','another']}});
  expect(host.querySelector('textarea').value).toBe('Saved notes');
  await click(host.querySelector('[data-testid=product-lens-type-uv420]'));
  await click(host.querySelector('[data-testid=add-to-cart-btn]'));
  expect(api.patch).toHaveBeenCalledWith('/cart/owned/configuration',expect.objectContaining({variant_id:'v2',quantity:2,lens_type_id:'t2'}));
  expect(api.post).not.toHaveBeenCalled();expect(mockNavigate).toHaveBeenCalledWith('/checkout',{state:{selected_item_ids:['owned','another']}});
});

const usePackageProduct=()=>{
  const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/products/frame'?Promise.resolve({data:{product:{...product,product_type:'package'},breadcrumb:[],reviews:[],related:[]}}):fallback(url,config));
};
const chooseLens=async()=>click(host.querySelector('[data-testid=product-lens-type-clear]'));
const enterNotes=async(value)=>act(async()=>{
  const notes=host.querySelector('textarea');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(notes,value);
  notes.dispatchEvent(new Event('input',{bubbles:true}));
});

test.each(['add-to-cart-btn','buy-now-btn'])('package %s blocks missing lens and prescription before any upload or addon selection',async button=>{
  usePackageProduct();await mount();
  expect(host.querySelector('[data-testid=product-optical-options]').textContent).toContain('Resep per Item (Wajib)');
  expect(host.querySelector('[data-testid=product-lens-type-clear]').required).toBe(true);
  await click(host.querySelector(`[data-testid=${button}]`));
  expect(host.querySelectorAll('[role=alert]')).toHaveLength(2);
  expect(host.querySelector('[data-testid=addon-skip]')).toBeNull();
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Lensa dan resep'));
  expect(api.post).not.toHaveBeenCalled();expect(mockNavigate).not.toHaveBeenCalled();
  await chooseLens('');
  await click(host.querySelector(`[data-testid=${button}]`));
  expect(host.querySelector('[role=alert]').textContent).toContain('Resep wajib');
  expect(api.post).not.toHaveBeenCalled();
});

test('package requires an actual lens index and rejects whitespace-only prescription notes',async()=>{
  usePackageProduct();await mount();
  await enterNotes('OD SPH -1; OS SPH -1');
  await click(host.querySelector('[data-testid=add-to-cart-btn]'));
  expect(host.querySelectorAll('[role=alert]')).toHaveLength(1);
  expect(host.querySelector('[role=alert]').textContent).toContain('Jenis Lensa');
  await chooseLens();await enterNotes(' \n ');
  await click(host.querySelector('[data-testid=buy-now-btn]'));
  expect(host.querySelectorAll('[role=alert]')).toHaveLength(1);
  expect(host.querySelector('[role=alert]').textContent).toContain('Resep wajib');
  expect(host.querySelector('[data-testid=addon-skip]')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});

test.each(['notes','photo','profile'])('package with lens and %s prescription proceeds through Buy Now',async source=>{
  usePackageProduct();
  if(source==='profile'){
    const fallback=api.get.getMockImplementation();
    api.get.mockImplementation((url,config)=>url==='/customer/profile'?Promise.resolve({data:{profile:{prescription:{id:'profile-rx',od:{sph:0},os:{sph:0}}}}}):fallback(url,config));
  }
  URL.createObjectURL=jest.fn(()=> 'blob:rx');URL.revokeObjectURL=jest.fn();
  await mount();await chooseLens();
  if(source==='notes')await enterNotes('OD SPH -1; OS SPH -1');
  else if(source==='profile')await click([...host.querySelectorAll('button')].find(button=>button.textContent==='Gunakan resep dari Profil'));
  else {
    const input=host.querySelector('input[type=file]');
    Object.defineProperty(input,'files',{value:[new File(['photo'],'resep.png',{type:'image/png'})],configurable:true});
    await act(async()=>input.dispatchEvent(new Event('change',{bubbles:true})));
    api.post.mockResolvedValueOnce({data:{id:'private-rx'}}).mockResolvedValueOnce({data:{ok:true}});
  }
  await click(host.querySelector('[data-testid=buy-now-btn]'));
  await click(host.querySelector('[data-testid=addon-skip]'));
  const rx=source==='notes'?{notes:'OD SPH -1; OS SPH -1'}:source==='photo'?{attachment_upload_id:'private-rx'}:{od_sph:0,os_sph:0};
  expect(api.post).toHaveBeenCalledWith('/cart',expect.objectContaining({lens_type_id:'t1',prescription:expect.objectContaining(rx)}));
  expect(mockNavigate).toHaveBeenCalledWith('/cart');
});

test('editing a package cannot remove the prescription or lens before returning to checkout',async()=>{
  usePackageProduct();const fallback=api.get.getMockImplementation();
  api.get.mockImplementation((url,config)=>url==='/cart'?Promise.resolve({data:{items:[{id:'owned',product:{...product,product_type:'package'},variant_id:'v1',quantity:1,lens_type_id:'t1',prescription:{notes:'Resep tersimpan'}}]}}):fallback(url,config));
  await mount('/products/frame?cart_item_id=owned');await enterNotes('');
  await click(host.querySelector('[data-testid=add-to-cart-btn]'));
  expect(api.patch).not.toHaveBeenCalled();expect(mockNavigate).not.toHaveBeenCalled();
  expect(host.querySelector('[role=alert]').textContent).toContain('Resep wajib');
  await enterNotes('Resep baru');await chooseLens();
  await click(host.querySelector('[data-testid=buy-now-btn]'));
  expect(api.patch).toHaveBeenCalledWith('/cart/owned/configuration',expect.objectContaining({lens_type_id:'t1',prescription:expect.objectContaining({notes:'Resep baru'})}));

});
