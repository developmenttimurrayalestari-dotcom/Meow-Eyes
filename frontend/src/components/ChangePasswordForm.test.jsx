import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { TextEncoder } from 'util';
import ChangePasswordForm from './ChangePasswordForm';
import ProfilePage from '../pages/ProfilePage';
import { api } from '../lib/api';

jest.mock('../lib/api', () => ({ api: { post: jest.fn() }, apiError: (err, fallback) => err.response?.data?.detail || fallback }));
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { user_id: 'customer', name: 'Customer', email: 'customer@example.test', has_password: true, has_pin: true }, refreshMe: jest.fn() }) }));
jest.mock('./CustomerProfileForm', () => () => <p>Data dan resep profil</p>);
jest.mock('./AccountBenefits', () => () => null);

let host, root;
const field = name => host.querySelector(`input[name="${name}"]`);
const type = (name, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field(name), value);
  field(name).dispatchEvent(new Event('input', { bubbles: true }));
});
const submit = () => act(async () => host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
const mount = props => act(async () => root.render(<MemoryRouter><ChangePasswordForm {...props} /></MemoryRouter>));
const fill = async () => { await type('current_password', 'OriginalPassword123'); await type('password', 'UpdatedPassword456'); await type('confirm_password', 'UpdatedPassword456'); };
beforeEach(() => {
  global.TextEncoder = TextEncoder;
  jest.clearAllMocks(); api.post.mockResolvedValue({ data: { ok: true } });
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

test('profile exposes the form separately from profile and prescription editing with labelled fields', async () => {
  await act(async () => root.render(<MemoryRouter><ProfilePage /></MemoryRouter>));
  expect(host.querySelector('[data-testid=change-password-section]')).not.toBeNull();
  for (const input of host.querySelectorAll('input')) {
    expect([...host.querySelectorAll('label')].some(label => label.htmlFor === input.id)).toBe(true);
    expect(input.type).toBe('password');
  }
  expect(field('current_password').autocomplete).toBe('current-password');
  expect(field('password').autocomplete).toBe('new-password');
  expect(host.querySelector('a[href="/forgot-password"]')).not.toBeNull();
});

test('saves the current and confirmed new password, clears secrets, and leaves the profile open', async () => {
  await mount(); await fill(); await submit();
  expect(api.post).toHaveBeenCalledWith('/auth/password/change', { current_password: 'OriginalPassword123', password: 'UpdatedPassword456', confirm_password: 'UpdatedPassword456' });
  expect([...host.querySelectorAll('input')].every(input => input.value === '')).toBe(true);
  expect(host.querySelector('[role=status]').textContent).toContain('berhasil diperbarui');
  expect(host.querySelector('[role=alert]')).toBeNull();
});

test.each([
  ['confirm_password', 'Mismatch123', 'tidak cocok'],
  ['password', 'short', 'minimal 8'],
  ['current_password', '', 'Isi password saat ini'],
])('invalid %s is explained without sending a request', async (name, value, message) => {
  await mount(); await fill(); await type(name, value); await submit();
  expect(api.post).not.toHaveBeenCalled(); expect(host.querySelector('[role=alert]').textContent).toContain(message);
});

test('rejects multibyte passwords beyond the bcrypt limit and an unchanged password', async () => {
  await mount(); await fill(); await type('password', '🐱'.repeat(20)); await type('confirm_password', '🐱'.repeat(20)); await submit();
  expect(api.post).not.toHaveBeenCalled(); expect(host.querySelector('[role=alert]').textContent).toContain('72 byte');
  await type('password', 'OriginalPassword123'); await type('confirm_password', 'OriginalPassword123'); await submit();
  expect(api.post).not.toHaveBeenCalled(); expect(host.querySelector('[role=alert]').textContent).toContain('berbeda');
});

test('wrong current password shows the backend message and permits correcting and retrying', async () => {
  api.post.mockRejectedValueOnce({ response: { status: 400, data: { detail: 'Password saat ini salah.' } } });
  await mount(); await fill(); await submit();
  expect(host.querySelector('[role=alert]').textContent).toBe('Password saat ini salah.');
  expect(field('password').value).toBe('UpdatedPassword456');
  await type('current_password', 'CorrectedPassword123'); await submit();
  expect(host.querySelector('[role=alert]')).toBeNull(); expect(host.querySelector('[role=status]')).not.toBeNull();
});

test('pending requests disable input and cannot submit twice; eye controls do not submit', async () => {
  let finish; api.post.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await mount(); await fill();
  await act(async () => host.querySelector('[aria-label="Tampilkan password saat ini"]').click());
  expect(field('current_password').type).toBe('text'); expect(api.post).not.toHaveBeenCalled();
  await submit(); await submit(); expect(host.querySelector('fieldset').disabled).toBe(true);
  expect(api.post).toHaveBeenCalledTimes(1);
  await act(async () => finish({ data: { ok: true } }));
  expect(host.querySelector('fieldset').disabled).toBe(false);
});

test('accounts without a password receive a setup link instead of a change form', async () => {
  await mount({ hasPassword: false }); expect(host.querySelector('form')).toBeNull();
  expect(host.querySelector('a[href="/setup-password"]')).not.toBeNull();
});
