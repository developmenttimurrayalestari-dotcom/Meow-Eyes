import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import {AdminLensIndexes} from './AdminContent';
import AdminLayout from '../../components/Layout/AdminLayout';
import {api} from '../../lib/api';
jest.mock('../../lib/api',()=>({api:{get:jest.fn()}}));
jest.mock('../../contexts/AuthContext',()=>({useAuth:()=>({user:{role:'admin',name:'Admin'},logout:jest.fn()})}));
jest.mock('../../components/RichTextEditor',()=>()=>null);
jest.mock('../../components/ImagePicker',()=>({__esModule:true,default:()=>null,resolveImageUrl:value=>value}));
jest.mock('sonner',()=>({toast:{success:jest.fn()}}));
let host,root;
beforeEach(()=>{jest.clearAllMocks();api.get.mockResolvedValue({data:{games:[]}});host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});

test('the old Lens Indexes URL redirects to the unified lens products page without loading the old editor',async()=>{
  await act(async()=>root.render(<MemoryRouter initialEntries={['/admin/lens-indexes']}><Routes><Route path="/admin/lens-indexes" element={<AdminLensIndexes/>}/><Route path="/admin/lens-products" element={<p data-testid="unified-lenses">Produk Lensa & Harga</p>}/></Routes></MemoryRouter>));
  expect(host.querySelector('[data-testid=unified-lenses]')).not.toBeNull();
  expect(api.get).not.toHaveBeenCalled();
});

test('the admin navigation has one lens management menu',async()=>{
  await act(async()=>root.render(<MemoryRouter initialEntries={['/admin/lens-products']}><AdminLayout/></MemoryRouter>));
  const sidebar=host.querySelector('aside');
  expect(sidebar.querySelectorAll('a[href="/admin/lens-products"]')).toHaveLength(1);
  expect(sidebar.querySelector('a[href="/admin/lens-products"]').textContent).toContain('Produk Lensa & Harga');
  expect(host.querySelector('[data-testid=admin-nav-lens]')).toBeNull();
  expect(host.querySelector('a[href="/admin/lens-indexes"]')).toBeNull();
});
