import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import AdminFooter from './AdminFooter';
import {api} from '../../lib/api';
import {DEFAULT_FOOTER} from '../../lib/footer';
jest.mock('../../lib/api',()=>({api:{get:jest.fn(),put:jest.fn()},apiError:(err,fallback)=>err.response?.data?.detail||fallback}));
let mockUser;
jest.mock('../../contexts/AuthContext',()=>({useAuth:()=>({user:mockUser})}));
jest.mock('sonner',()=>({toast:{success:jest.fn()}}));
let host,root;
const form=()=>host.querySelector('[data-testid=footer-form]');
const field=label=>[...form().querySelectorAll('label')].find(node=>node.textContent.startsWith(label)).control;
const type=async(node,value)=>act(async()=>{
  Object.getOwnPropertyDescriptor(node instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(node,value);
  node.dispatchEvent(new Event('input',{bubbles:true}));
});
const mount=()=>act(async()=>root.render(<MemoryRouter><AdminFooter/></MemoryRouter>));
const submit=()=>act(async()=>form().dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
beforeEach(()=>{jest.clearAllMocks();mockUser={role:'super_admin'};api.get.mockResolvedValue({data:{version:0,...DEFAULT_FOOTER}});host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});

test('previews plain footer text and automatic copyright year, then saves the loaded version',async()=>{
  await mount();await type(field('Teks deskripsi footer'),'Deskripsi baru\nBaris kedua');
  await type(field('Teks copyright'),'© {year} Toko Baru');
  const preview=host.querySelector('[data-testid=footer-preview]');
  expect(preview.textContent).toContain('Deskripsi baru\nBaris kedua');
  expect(preview.textContent).toContain(`© ${new Date().getFullYear()} Toko Baru`);
  const changed={...DEFAULT_FOOTER,description:'Deskripsi baru\nBaris kedua',copyright:'© {year} Toko Baru'};
  api.put.mockResolvedValue({data:{version:1,...changed}});
  await submit();expect(api.put).toHaveBeenCalledWith('/admin/footer',{version:0,...changed});
  expect(field('Teks deskripsi footer').value).toBe(changed.description);
});

test('a conflicting save retains the draft and reports the backend message',async()=>{
  await mount();await type(field('Teks deskripsi footer'),'Draft belum disimpan');
  api.put.mockRejectedValue({response:{data:{detail:'Footer sudah diubah. Muat ulang.'}}});
  await submit();expect(field('Teks deskripsi footer').value).toBe('Draft belum disimpan');
  expect(host.querySelector('[role=alert]').textContent).toContain('Muat ulang');
});

test('read-only staff cannot submit, and an initial load failure offers retry without a writable form',async()=>{
  mockUser={role:'staff',permissions:['setting.view']};await mount();
  expect(host.querySelector('[data-testid=save-footer]')).toBeNull();expect(form().querySelector('fieldset').disabled).toBe(true);
  await submit();expect(api.put).not.toHaveBeenCalled();
  api.get.mockRejectedValue(new Error('network'));
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='Muat ulang').click());
  expect(form()).toBeNull();expect(host.querySelector('[role=alert]')).not.toBeNull();
  api.get.mockResolvedValue({data:{version:1,...DEFAULT_FOOTER}});
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='Muat ulang').click());
  expect(form()).not.toBeNull();
});
