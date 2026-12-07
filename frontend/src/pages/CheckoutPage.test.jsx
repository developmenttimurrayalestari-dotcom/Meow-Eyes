import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import CheckoutPage from "./CheckoutPage";
import { api } from "../lib/api";

jest.mock("../lib/api", () => ({ api: { get: jest.fn(), post: jest.fn(), patch: jest.fn() }, apiError: (err, fallback) => err.response?.data?.detail || fallback, imageSrc: (value) => value, formatIDR: (value) => `Rp ${value || 0}` }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../contexts/AuthContext", () => ({ useAuth: () => ({ user: { user_id: "customer", has_pin: true, points_balance: 10 }, refreshMe: jest.fn(), refreshCartCount: jest.fn() }) }));

let host;
let root;
const flush = async () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const click = async (node) => act(async () => node.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const type = async (node, value) => act(async () => {
  const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(node, value);
  node.dispatchEvent(new Event("input", { bubbles: true }));
});
const quote = { quote_id: "quote-owned", courier_code: "jne", service_code: "REG", courier_name: "JNE", service_label: "Reguler", cost: 10000, expires_at: "2099-01-01T00:00:00Z", provider: "everpro" };
beforeEach(() => {
  jest.clearAllMocks(); sessionStorage.clear();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  api.get.mockImplementation((url) => Promise.resolve({ data: {
    "/addresses": { addresses: [{ id: "address-owned", label: "Rumah", recipient: "Customer", city: "Bandung", province: "Jawa Barat", postal_code: "40111", is_default: true }] },
    "/cart": { items: [{ id: "cart-owned", quantity: 1, unit_price: 100000, subtotal: 100000, product: { name: "Frame", main_image: "frame.png" } }] },
    "/integrations/status": { payment: { provider: "doku", ready: true, mock: false }, shipping: { provider: "everpro", ready: true, mock: false } },
    "/roulette/my-rewards": { spins: [] },
  }[url] }));
  api.post.mockImplementation((url) => {
    if (url === "/checkout/shipping-options") return Promise.resolve({ data: { options: [quote] } });
    if (url === "/checkout/vouchers") return Promise.resolve({data:{vouchers:[{id:"promo",code:"PROMO",voucher_type:"discount",eligible:true}]}});
    if (url === "/checkout/preview") return Promise.resolve({ data: { subtotal: 100000, total: 110000, shipping: { cost: 10000 } } });
    return Promise.reject(new Error("Network timeout"));
  });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
async function mountCheckout(selected = ["cart-owned"]) {
  await act(async () => root.render(<MemoryRouter initialEntries={[{ pathname: "/checkout", state: { selected_item_ids: selected } }]}><CheckoutPage /></MemoryRouter>));
  await flush(); await flush();
}

test.each([10000,0])('shipping voucher only labels a zero remaining fare as free: %s', async remaining => {
  const previous = api.post.getMockImplementation();
  api.post.mockImplementation((url, body) => url === '/checkout/preview'
    ? Promise.resolve({data:{subtotal:100000,total:100000+remaining,free_shipping:true,
        shipping_discount:20000-remaining,shipping:{cost:remaining}}}) : previous(url, body));
  await mountCheckout();
  expect(host.textContent.includes('Ongkir (GRATIS)')).toBe(remaining === 0);
  expect(host.textContent).toContain('Potongan Ongkir');
  expect(host.querySelector('[data-testid=checkout-total]').textContent).toBe(`Rp ${100000+remaining}`);
});

test('selecting a shipping type updates the exact quote and authoritative checkout total',async()=>{
  const regular={...quote,service_type:'regular'};
  const cargo={...quote,quote_id:'cargo-quote',service_type:'cargo',courier_code:'JTC',service_code:'FT',service_label:'Fast Track',cost:36000};
  api.post.mockImplementation((url,body)=>{
    if(url==='/checkout/shipping-options') return Promise.resolve({data:{options:[regular,cargo]}});
    if(url==='/checkout/preview') return Promise.resolve({data:{subtotal:100000,total:body.shipping_quote_id==='cargo-quote'?136000:110000,shipping:{cost:body.shipping_quote_id==='cargo-quote'?36000:10000}}});
    return Promise.reject(new Error('unexpected request'));
  });
  await mountCheckout();
  expect(host.querySelector('[data-testid=checkout-total]').textContent).toBe('Rp 110000');
  await click(host.querySelector('[data-testid=shipping-type-cargo]'));
  await flush(); await flush();
  expect(host.querySelector('[data-testid=shipping-group-cargo] input').checked).toBe(true);
  expect(host.querySelector('[data-testid=checkout-total]').textContent).toBe('Rp 136000');
  expect(api.post).toHaveBeenCalledWith('/checkout/preview',expect.objectContaining({shipping_quote_id:'cargo-quote',courier_code:'JTC',service_code:'FT'}),expect.any(Object));
});


test('reloading shipping clears the previous weight until the new quote arrives',async()=>{
  let pending;
  const previous=api.post.getMockImplementation();
  api.post.mockImplementation((url,body)=>url==='/checkout/shipping-options'?Promise.resolve({data:{options:[quote],items_weight_gram:500,weight_gram:500}}):previous(url,body));
  await mountCheckout();
  expect(host.querySelector('[data-testid="shipping-items-weight"]').textContent).toBe('500 gram');
  api.post.mockImplementation((url,body)=>url==='/checkout/shipping-options'?new Promise(resolve=>{pending=resolve;}):previous(url,body));
  await click([...host.querySelectorAll('button')].find(button=>button.textContent==='Cek ulang'));
  expect(host.querySelector('[data-testid="shipping-weight"]')).toBeNull();
  await act(async()=>pending({data:{options:[quote],items_weight_gram:750,weight_gram:750}}));
  expect(host.querySelector('[data-testid="shipping-items-weight"]').textContent).toBe('750 gram');
});


test("flash sale checkout disables other promotions and submits no stacked discounts", async () => {
  const originalGet = api.get.getMockImplementation();
  api.get.mockImplementation(async url => {
    const response = await originalGet(url);
    if (url === "/cart") response.data.items[0].flash_sale_active = true;
    return response;
  });
  await mountCheckout();
  expect(host.querySelector('[data-testid="voucher-input"]').disabled).toBe(true);
  expect(host.querySelector('[data-testid="points-input"]').disabled).toBe(true);
  expect(host.textContent).toContain("Flash Sale diprioritaskan");
  const calls = api.post.mock.calls.filter(([url]) => url === "/checkout/preview");
  expect(calls[calls.length - 1][1]).toEqual(expect.objectContaining({ voucher_codes: [], use_points: 0, roulette_spin_id: null }));
});


test("checkout sends the owned shipping quote and reuses the same request key after network failure", async () => {
  await mountCheckout();
  for (let i = 0; i < 6; i += 1) await type(host.querySelector(`[data-testid="checkout-pin-${i}"]`), String(i + 1));
  const submit = host.querySelector('[data-testid="submit-order-btn"]');
  expect(submit.disabled).toBe(false);
  await click(submit); await flush();
  await click(submit); await flush();
  const calls = api.post.mock.calls.filter(([url]) => url === "/checkout/confirm");
  expect(calls).toHaveLength(2);
  expect(calls[0][1]).toEqual(expect.objectContaining({ shipping_quote_id: "quote-owned", address_id: "address-owned", selected_item_ids: ["cart-owned"], pin: "123456" }));
  expect(calls[0][2].headers["Idempotency-Key"]).toBeTruthy();
  expect(calls[0][2].headers["Idempotency-Key"]).toEqual(calls[1][2].headers["Idempotency-Key"]);
  expect(sessionStorage.getItem("meow_checkout_request_customer")).not.toContain("123456");
});


test("changing a voucher blocks checkout until a fresh server price returns", async () => {
  await mountCheckout();
  let resolvePreview;
  const original=api.post.getMockImplementation();
  api.post.mockImplementation((url,body) => url === "/checkout/preview" ? new Promise((resolve) => { resolvePreview = resolve; }) : original(url,body));
  await type(host.querySelector('[data-testid="voucher-input"]'), "PROMO");
  await click([...host.querySelectorAll("button")].find((button) => button.textContent === "Terapkan"));
  expect(host.querySelector('[data-testid="submit-order-btn"]').disabled).toBe(true);
  expect(host.querySelector('[data-testid="checkout-total"]').textContent).toBe("Menghitung…");
  await act(async () => resolvePreview({ data: { subtotal: 100000, voucher_discount: 10000, total: 100000, shipping: { cost: 10000 } } }));
  expect(host.querySelector('[data-testid="submit-order-btn"]').disabled).toBe(false);
  expect(host.querySelector('[data-testid="checkout-total"]').textContent).toBe("Rp 100000");
});


test('editing the same address clears the old quote and fetches new shipping options after saving', async () => {
  const originalGet = api.get.getMockImplementation();
  api.get.mockImplementation((url, config) => {
    const rows = { '/shipping/locations/provinces': [{ id: 'p', name: 'Jawa Barat' }], '/shipping/locations/cities': [{ id: 'c', name: 'Bandung' }],
      '/shipping/locations/districts': [{ id: 'd', name: 'Bandung Wetan' }], '/shipping/locations/subdistricts': [{ id: 'v', name: 'Citarum', postal_code: '40115' }] };
    return rows[url] ? Promise.resolve({ data: { locations: rows[url] } }) : originalGet(url, config);
  });
  const updated = { id: 'address-owned', label: 'Rumah', recipient: 'Customer', phone: '081234567890', street: 'Jl. QA Baru', province: 'Jawa Barat', city: 'Bandung', district: 'Bandung Wetan', subdistrict: 'Citarum', postal_code: '40115' };
  api.patch.mockResolvedValue({ data: { address: updated } });
  await mountCheckout();
  const before = api.post.mock.calls.filter(([url]) => url === '/checkout/shipping-options').length;
  await click(host.querySelector('[data-testid="checkout-edit-address-address-owned"]')); await flush();
  expect(host.querySelector('[data-testid="submit-order-btn"]').disabled).toBe(true);
  for (const [name, value] of [['district', 'd'], ['subdistrict', 'v']]) await act(async () => { const node = host.querySelector('[data-testid="addr-' + name + '"]'); node.value = value; node.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => host.querySelector('[data-testid="address-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await flush();
  expect(api.patch).toHaveBeenCalledWith('/addresses/address-owned', expect.objectContaining({ postal_code: '40115', subdistrict: 'Citarum' }));
  expect(api.post.mock.calls.filter(([url]) => url === '/checkout/shipping-options').length).toBeGreaterThan(before);
  expect(host.querySelector('[data-testid="address-section"]').textContent).toContain('Citarum');
});

test('checkout displays saved lenses, tinting and prescriptions per row without configuration forms',async()=>{
  const previous=api.get.getMockImplementation();
  api.get.mockImplementation(url=>url==='/cart'?Promise.resolve({data:{items:[
    {id:'cart-owned',quantity:2,product:{name:'Frame A',product_type:'frame',slug:'frame-a'},frame_price:100000,lens_price:60000,unit_price:160000,subtotal:320000,
     lens_index:{id:'clear161',index_value:'1.61',name:'Internal Lens Name'},prescription:{notes:'Resep A',attachment_upload_id:'private-photo'},tinting:{id:'black',code:'04S',name:'Black',kind:'solid',hex_color:'#000000',additional_price:60000}},
    {id:'second',quantity:1,product:{name:'Paket B',product_type:'package',slug:'paket-b'},unit_price:200000,subtotal:200000,prescription:{notes:'Resep B'}},
  ]}}):previous(url));
  await mountCheckout(['cart-owned','second']);
  const section=host.querySelector('[data-testid=checkout-products]');
  expect(section.textContent).toContain('Indeks 1.61');expect(section.textContent).not.toContain('Internal Lens Name');expect(section.textContent).toContain('04S');
  expect(section.textContent).toContain('Resep A');expect(section.textContent).toContain('Resep B');
  expect(section.querySelectorAll('[data-testid=prescription-details]')).toHaveLength(2);
  expect(host.querySelector('input[type=file]')).toBeNull();expect(host.querySelector('textarea')).toBeNull();
  expect(host.querySelector('[data-testid=checkout-prescriptions]')).toBeNull();expect(host.querySelector('[data-testid=checkout-tinting]')).toBeNull();
  expect(section.querySelector('[data-testid=tinting-details]').textContent).not.toContain('Rp');
  expect(host.querySelector('[data-testid=checkout-tinting-subtotal]')).toBeNull();
  expect(section.querySelector('a[href="/products/frame-a?cart_item_id=cart-owned"]')).not.toBeNull();
});
