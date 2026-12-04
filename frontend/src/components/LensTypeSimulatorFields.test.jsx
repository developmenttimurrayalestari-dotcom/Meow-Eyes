import React,{act,useState} from 'react';
import {createRoot} from 'react-dom/client';
import LensTypeSimulatorFields from './LensTypeSimulatorFields';
import {api} from '../lib/api';
jest.mock('../lib/api',()=>({api:{get:jest.fn()},apiError:()=> 'Katalog tidak tersedia'}));
let host,root;
const click=node=>act(async()=>node.click());
const change=(node,value)=>act(async()=>{node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));});
const field=label=>[...host.querySelectorAll('label')].find(node=>node.textContent.startsWith(label)).control;
function Harness({initial={}}){const[value,setValue]=useState(initial);return <><LensTypeSimulatorFields value={value} onChange={setValue}/><output>{JSON.stringify(value)}</output></>;}
beforeEach(()=>{api.get.mockReset();host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
test('maps a lens type to a simulator SKU and an allowed index without exposing a separate price master',async()=>{
  api.get.mockResolvedValue({data:{skus:[{id:'sku',name:'Internal Material',code:'SV167',active:true,indices:['1.60','1.67']}]}});
  await act(async()=>root.render(<Harness/>));
  expect(api.get).not.toHaveBeenCalled();await click(host.querySelector('button'));
  await change(field('Master SKU simulator'),'sku');await change(field('Indeks bahan'),'1.67');
  expect(JSON.parse(host.querySelector('output').textContent)).toEqual({simulator_sku_id:'sku',simulator_index:'1.67'});
  expect(api.get).toHaveBeenCalledWith('/admin/lens-simulator/catalog');
  expect(host.textContent).not.toContain('Harga lensa');
});
test('keeps saved mapping when the reference database is unavailable and permits explicit removal',async()=>{
  api.get.mockRejectedValue(new Error('offline'));
  await act(async()=>root.render(<Harness initial={{simulator_sku_id:'saved',simulator_index:'1.60',simulation_design:'single_vision'}}/>));
  await click(host.querySelector('button'));expect(host.querySelector('[role=alert]').textContent).toContain('Katalog tidak tersedia');
  expect(field('Indeks bahan').value).toBe('1.60');
  await change(field('Master SKU simulator'),'');
  expect(JSON.parse(host.querySelector('output').textContent).simulator_sku_id).toBeNull();
  expect(host.textContent).not.toContain('Indeks bahan untuk preview');
});
