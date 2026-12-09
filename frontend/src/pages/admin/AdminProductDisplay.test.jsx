import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import AdminProductDisplay from './AdminProductDisplay';
import { api } from '../../lib/api';
jest.mock('../../lib/api', () => ({ api: { get: jest.fn(), put: jest.fn() }, apiError: (err, fallback) => err.response?.data?.detail || fallback }));
let mockUser;
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn() } }));
let host, root;
const initial = { version: 3, show_stock_on_cards: true, show_stock_on_detail: true };
const form = () => host.querySelector('form');
const field = key => host.querySelector(`[data-testid=${key}]`);
const submit = () => act(async () => form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
const mount = () => act(async () => root.render(<AdminProductDisplay />));
beforeEach(() => { jest.clearAllMocks(); mockUser = { role: 'super_admin' }; api.get.mockResolvedValue({ data: initial }); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

test('independent labeled switches save booleans with the loaded settings version', async () => {
  await mount();
  expect(field('show_stock_on_cards').labels[0].textContent).toContain('card produk');
  expect(field('show_stock_on_detail').labels[0].textContent).toContain('detail produk');
  await act(async () => field('show_stock_on_cards').click());
  const changed = { ...initial, show_stock_on_cards: false };
  api.put.mockResolvedValue({ data: { ...changed, version: 4 } });
  await submit();
  expect(api.put).toHaveBeenCalledWith('/admin/product-display', changed);
  expect(field('show_stock_on_cards').checked).toBe(false);
  expect(field('show_stock_on_detail').checked).toBe(true);
});

test('a failed save retains choices and read-only staff cannot save', async () => {
  await mount(); await act(async () => field('show_stock_on_detail').click());
  api.put.mockRejectedValue({ response: { data: { detail: 'Muat ulang sebelum menyimpan.' } } });
  await submit();
  expect(field('show_stock_on_detail').checked).toBe(false);
  expect(host.querySelector('[role=alert]').textContent).toContain('Muat ulang');
  mockUser = { role: 'staff', permissions: ['setting.view'] };
  await mount(); expect(host.querySelector('fieldset').disabled).toBe(true);
  api.put.mockClear(); await submit(); expect(api.put).not.toHaveBeenCalled();
});

test('failed load does not display editable default switches', async () => {
  api.get.mockRejectedValue(new Error('network')); await mount();
  expect(form()).toBeNull(); expect(host.querySelector('[role=alert]')).not.toBeNull();
});
