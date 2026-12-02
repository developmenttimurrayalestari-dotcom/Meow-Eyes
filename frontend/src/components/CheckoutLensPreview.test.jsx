import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import CheckoutLensPreview from './CheckoutLensPreview';
import {api} from '../lib/api';

const mockViewer={getThicknessMetrics:jest.fn(()=>({valid:true,pair:{centerMinMm:1.5,centerMaxMm:1.5,edgeMinMm:1.5,edgeMaxMm:3,maxMm:3}})),destroy:jest.fn(),setView:jest.fn(),setAutoRotate:jest.fn(),reset:jest.fn()};
jest.mock('../lib/lensPreview/viewer',()=>({__esModule:true,default:function(){return mockViewer;}}));
jest.mock('../lib/api',()=>({api:{get:jest.fn()},apiError:(error,fallback)=>error.response?.data?.detail||fallback}));
let host,root;
const item={id:'cart-a',product:{name:'Frame A'},lens_index:{id:'index'}};
const data={mode:'plano',index:1.67,frame:{a:52,b:38,dbl:18,actual_dimensions:true,points:[],contour_mode:'raster'},eyes:{R:{sph:0,cyl:0,axis:0},L:{sph:0,cyl:0,axis:0}},optical_centers:{R:{x:0,y:0},L:{x:0,y:0}},optical_profiles:{R:{},L:{}},appearance:{hex_color:'#FF0000',kind:'solid'},pd_source:'centered',notice:'Ilustrasi umum menggunakan resep 0.00 / plano.',sku_name:'Leinz Secret Lens'};
const click=node=>act(async()=>node.click());
beforeEach(()=>{jest.clearAllMocks();mockViewer.getThicknessMetrics.mockReturnValue({valid:true,pair:{centerMinMm:1.5,centerMaxMm:1.5,edgeMinMm:1.5,edgeMaxMm:3,maxMm:3}});api.get.mockResolvedValue({data});host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});

test('preview loads only on demand, uses the owned cart row and never renders internal catalog names',async()=>{
  await act(async()=>root.render(<CheckoutLensPreview item={item}/>));
  expect(api.get).not.toHaveBeenCalled();
  expect(host.textContent).toContain('Preview Hasil Jadi Kacamata Anda');
  expect(document.querySelector('[role=dialog]')).toBeNull();
  await click(host.querySelector('button'));
  expect(api.get).toHaveBeenCalledWith('/cart/cart-a/lens-preview',expect.objectContaining({signal:expect.anything()}));
  const dialog=document.querySelector('[role=dialog]');
  expect(dialog).not.toBeNull();expect(dialog.textContent).toContain('Frame A');
  expect(dialog.textContent).toContain('Tanpa minus/plus (0.00)');expect(dialog.textContent).toContain('Lebar lensa 52,00 mm');
  expect(dialog.textContent).not.toContain('Leinz');expect(dialog.textContent).not.toContain('Secret Lens');
  expect(host.querySelector('canvas')).toBeNull();expect(dialog.querySelector('canvas')).not.toBeNull();
  expect(dialog.querySelector('[data-testid=lens-preview-thickness]').textContent).toContain('3,00 mm');
  await click([...dialog.querySelectorAll('button')].find(node=>node.textContent==='Samping'));
  expect(mockViewer.setView).toHaveBeenCalledWith('side');
  await click([...dialog.querySelectorAll('button')].find(node=>node.textContent==='Tutup'));
  expect(document.querySelector('[role=dialog]')).toBeNull();expect(mockViewer.destroy).toHaveBeenCalled();
});

test('frames bought without lenses do not show a preview option',async()=>{
  await act(async()=>root.render(<CheckoutLensPreview item={{id:'frame-only',product:{name:'Frame only'}}}/>));
  expect(host.textContent).toBe('');expect(api.get).not.toHaveBeenCalled();
});

test('a preview error can be retried without changing the cart or payment flow',async()=>{
  api.get.mockRejectedValueOnce(new Error('offline'));
  await act(async()=>root.render(<CheckoutLensPreview item={item}/>));await click(host.querySelector('button'));
  const dialog=document.querySelector('[role=dialog]');
  expect(dialog.textContent).toContain('tetap dapat melanjutkan checkout');
  await click([...dialog.querySelectorAll('button')].find(node=>node.textContent==='Coba preview lagi'));
  expect(dialog.querySelector('canvas')).not.toBeNull();expect(api.get).toHaveBeenCalledTimes(2);
});
