import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import StorefrontFooter from './StorefrontFooter';
import {api} from '../../lib/api';
import {DEFAULT_FOOTER} from '../../lib/footer';
jest.mock('../../lib/api',()=>({api:{get:jest.fn()}}));
jest.mock('./FooterPages',()=>()=>null);
let host,root;
const mount=()=>act(async()=>root.render(<MemoryRouter><StorefrontFooter menus={[]} user={null}/></MemoryRouter>));
beforeEach(()=>{jest.clearAllMocks();host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});

test('uses the existing footer text as fallback when settings cannot load',async()=>{
  api.get.mockRejectedValue(new Error('offline'));await mount();
  expect(host.querySelector('[data-testid=footer-description]').textContent).toBe(DEFAULT_FOOTER.description);
  expect(host.querySelector('[data-testid=footer-copyright]').textContent).toContain(String(new Date().getFullYear()));
});

test('renders managed text safely and refreshes saved changes on focus without reviving empty fields',async()=>{
  const description='<img src=x onerror=alert(1)>\nTeks biasa';
  api.get.mockResolvedValue({data:{...DEFAULT_FOOTER,brand_name:'Nama Toko',description,copyright:'© {year} Toko',help_heading:'Layanan',faq_label:'Pertanyaan',contact_label:'Hubungi Kami'}});
  await mount();expect(host.textContent).toContain('Nama Toko');
  const paragraph=host.querySelector('[data-testid=footer-description]');
  expect(paragraph.textContent).toBe(description);expect(paragraph.querySelector('img')).toBeNull();
  expect(host.querySelector('[data-testid=footer-faq]').textContent).toBe('Pertanyaan');
  expect(host.querySelector('[data-testid=footer-contact]').getAttribute('href')).toBe('/contact');
  expect(host.querySelector('[data-testid=footer-copyright]').textContent).toBe(`© ${new Date().getFullYear()} Toko`);
  api.get.mockResolvedValue({data:{...DEFAULT_FOOTER,description:'',copyright:''}});
  await act(async()=>window.dispatchEvent(new Event('focus')));
  expect(host.querySelector('[data-testid=footer-description]')).toBeNull();expect(host.querySelector('[data-testid=footer-copyright]')).toBeNull();
  const signal=api.get.mock.calls.at(-1)[1].signal;
  await act(async()=>root.render(null));expect(signal.aborted).toBe(true);
  const count=api.get.mock.calls.length;await act(async()=>window.dispatchEvent(new Event('focus')));
  expect(api.get).toHaveBeenCalledTimes(count);
});
