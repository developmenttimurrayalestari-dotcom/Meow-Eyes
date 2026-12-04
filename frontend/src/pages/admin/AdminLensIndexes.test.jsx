import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import AdminCategories from './AdminCategories';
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

test('the lens type master owns the private simulator mapping form',async()=>{
  api.get.mockResolvedValue({data:{categories:[{id:'clear',name:'Clear',group_type:'lens_type',code:'clear',is_active:true}],brands:[],product_types:[]}});
  await act(async()=>root.render(<AdminCategories/>));
  await act(async()=>[...host.querySelectorAll('[role=tab]')].find(node=>node.textContent==='Jenis Lensa').click());
  await act(async()=>[...host.querySelectorAll('button')].find(node=>node.textContent==='Tambah Jenis Lensa').click());
  const modal=host.querySelector('[role=dialog]');
  expect(modal.textContent).toContain('Master SKU Simulator');
  const skuLabel=[...modal.querySelectorAll('label')].find(node=>node.textContent==='Master SKU simulator (opsional)');
  expect(modal.querySelector(`[id="${skuLabel.htmlFor}"]`).tagName).toBe('SELECT');
  expect(modal.textContent).not.toContain('Harga lensa');
});

test('the admin navigation contains categories and no retired lens management menus',async()=>{
  await act(async()=>root.render(<MemoryRouter initialEntries={['/admin/lens-products']}><AdminLayout/></MemoryRouter>));
  const sidebar=host.querySelector('aside');
  expect(sidebar.querySelectorAll('a[href="/admin/lens-products"]')).toHaveLength(0);
  expect(sidebar.querySelector('a[href="/admin/categories"]')).not.toBeNull();
  expect(host.querySelector('[data-testid=admin-nav-lens]')).toBeNull();
  expect(host.querySelector('a[href="/admin/lens-indexes"]')).toBeNull();
});
