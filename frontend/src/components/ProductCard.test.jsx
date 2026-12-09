import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import ProductCard from './ProductCard';
jest.mock('../lib/api', () => ({ imageSrc: value => value, formatIDR: value => `Rp ${value}` }));

let host, root;
const product = { slug: 'frame', name: 'Frame', price: 100000, sold_count: 598, variants: [
  { stock: 10, reserved: 2, is_active: true }, { stock: 7, reserved: 3 }, { stock: 100, reserved: 0, is_active: false },
] };
const mount = value => act(async () => root.render(<MemoryRouter><ProductCard product={value} /></MemoryRouter>));
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

test('card shows sold units plus available stock across active variants', async () => {
  await mount(product);
  expect(host.textContent).toContain('Terjual 598');
  expect(host.querySelector('[data-testid=product-card-stock]').textContent).toBe('Stok: 12');
  await mount({ ...product, available_stock: 0 });
  expect(host.querySelector('[data-testid=product-card-stock]').textContent).toBe('Stok: 0');
});

test('card stock obeys its setting independently of detail visibility', async () => {
  await mount({ ...product, stock_display: { cards: false, detail: true } });
  expect(host.querySelector('[data-testid=product-card-stock]')).toBeNull();
  expect(host.textContent).toContain('Terjual 598');
  await mount({ ...product, available_stock: 18, stock_display: { cards: true, detail: false } });
  expect(host.querySelector('[data-testid=product-card-stock]').textContent).toBe('Stok: 18');
});
