import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import FacebookAuthButton from './FacebookAuthButton';
import { api } from '../lib/api';
import { navigateToFacebook } from '../lib/facebookIdentity';
jest.mock('../lib/api', () => ({ api: { get: jest.fn(), post: jest.fn() }, apiError: (error, fallback) => error.response?.data?.detail || fallback }));
jest.mock('../lib/facebookIdentity', () => ({ navigateToFacebook: jest.fn() }));
let host, root;
const url='https://www.facebook.com/v27.0/dialog/oauth?state=example';
beforeEach(() => {
  jest.resetAllMocks();sessionStorage.clear();
  api.get.mockResolvedValue({data:{enabled:true}});
  api.post.mockResolvedValue({data:{authorization_url:url}});
  host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
async function mount(props={}){await act(async()=>root.render(<FacebookAuthButton returnTo="/checkout" {...props}/>));}
const click=()=>act(async()=>host.querySelector('[data-testid=facebook-login-btn]').click());

test('the single Facebook button redirects in the same tab and preserves referral and checkout',async()=>{
  sessionStorage.setItem('meow_referral','REF123');await mount();
  expect(host.querySelectorAll('button')).toHaveLength(1);
  expect(host.textContent).not.toContain('Lanjutkan tanpa popup');
  await click();
  expect(api.post).toHaveBeenCalledWith('/auth/facebook/redirect/start',{referral_code:'REF123'},
    expect.objectContaining({withCredentials:true,timeout:15000,signal:expect.any(AbortSignal)}));
  expect(navigateToFacebook).toHaveBeenCalledWith(url);
  expect(JSON.parse(sessionStorage.getItem('meow_post_auth_return')).path).toBe('/checkout');
});

test('double clicks only start one login',async()=>{
  api.post.mockImplementation(()=>new Promise(()=>{}));await mount();
  await act(async()=>{const button=host.querySelector('button');button.click();button.click();});
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(host.querySelector('button').disabled).toBe(true);
  expect(host.textContent).toContain('Mengarahkan ke Facebook');
});

test('a failed start shows the backend error and allows a fresh attempt',async()=>{
  api.post.mockRejectedValueOnce({response:{data:{detail:'Atur PUBLIC_FRONTEND_URL'}}});
  await mount();await click();expect(host.querySelector('[role=alert]').textContent).toBe('Atur PUBLIC_FRONTEND_URL');
  expect(host.querySelector('button').disabled).toBe(false);expect(navigateToFacebook).not.toHaveBeenCalled();
  await click();expect(navigateToFacebook).toHaveBeenCalledWith(url);
});

test('missing Meta configuration disables login',async()=>{
  api.get.mockResolvedValue({data:{enabled:false}});await mount();await click();
  expect(host.querySelector('button').disabled).toBe(true);
  expect(host.textContent).toContain('belum tersedia');expect(api.post).not.toHaveBeenCalled();
});

test('configuration failures can be retried',async()=>{
  api.get.mockRejectedValueOnce(new Error('offline'));await mount();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  await act(async()=>[...host.querySelectorAll('button')].find(node=>node.textContent==='Muat ulang Facebook').click());
  expect(host.querySelector('[data-testid=facebook-login-btn]').disabled).toBe(false);
});

test('disabled login does not start a request',async()=>{
  await mount({disabled:true});await click();expect(api.post).not.toHaveBeenCalled();
});

test('unmount aborts the start request and ignores a late response',async()=>{
  let finish;api.post.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  await mount();await click();const signal=api.post.mock.calls[0][2].signal;
  await act(async()=>root.render(<p>Other page</p>));expect(signal.aborted).toBe(true);
  await act(async()=>finish({data:{authorization_url:url}}));expect(navigateToFacebook).not.toHaveBeenCalled();
});
