import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import ImagePicker from './ImagePicker';
import {api} from '../lib/api';

jest.mock('../lib/api',()=>({api:{get:jest.fn(),post:jest.fn()}}));
jest.mock('sonner',()=>({toast:{success:jest.fn(),error:jest.fn()}}));
let host,root;
const click=node=>act(async()=>node.click());
beforeEach(()=>{jest.clearAllMocks();api.get.mockResolvedValue({data:{files:[]}});host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});

test('image picker retains URL draft on backdrop click and Escape until explicit cancel',async()=>{
  const changed=jest.fn();
  await act(async()=>root.render(<ImagePicker value="" onChange={changed} testId="photo"/>));
  await click(host.querySelector('[data-testid=photo-open]'));
  await click(host.querySelector('[data-testid=photo-tab-url]'));
  const modal=host.querySelector('[data-testid=photo-modal]');
  const input=modal.querySelector('input');
  await act(async()=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'https://example.com/unsaved.png');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await click(modal.parentElement);
  await act(async()=>input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
  expect(host.querySelector('[data-testid=photo-modal]')).toBe(modal);
  expect(input.value).toBe('https://example.com/unsaved.png');
  expect(changed).not.toHaveBeenCalled();
  await click([...modal.querySelectorAll('button')].find(button=>button.textContent.trim()==='Batalkan'));
  expect(host.querySelector('[data-testid=photo-modal]')).toBeNull();
  expect(changed).not.toHaveBeenCalled();
});
