import React, {act, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Dialog, DialogContent, DialogTitle, DialogDescription} from './AdminDialog';
import {DialogContent as PublicDialogContent} from './ui/dialog';

let host, root;
const dialog=()=>document.querySelector('[role=dialog]');
const click=node=>act(async()=>node.click());
const type=(node,value)=>act(async()=>{
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,value);
  node.dispatchEvent(new Event('input',{bubbles:true}));
});
const outside=()=>act(async()=>document.body.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,button:0})));
const escape=()=>act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
function Editor({Content=DialogContent}){
  const[open,setOpen]=useState(true),[draft,setDraft]=useState('Original');
  return <Dialog open={open} onOpenChange={setOpen}><Content>
    <DialogTitle>Edit content</DialogTitle><DialogDescription>Test editor</DialogDescription>
    <label>Title<input value={draft} onChange={event=>setDraft(event.target.value)}/></label>
    <button type="button" onClick={()=>setOpen(false)}>Batalkan</button>
  </Content></Dialog>;
}
const mount=async(Content)=>{
  await act(async()=>root.render(<Editor Content={Content}/>));
  // Radix installs its document pointer listener on the next task.
  await act(async()=>new Promise(resolve=>setTimeout(resolve,0)));
};
beforeEach(()=>{host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});

test('admin drafts survive outside interaction and Escape, and close through Batalkan',async()=>{
  await mount();
  const original=dialog();
  await type(original.querySelector('input'),'Unsaved changes');
  await outside();await escape();
  await act(async()=>document.body.dispatchEvent(new FocusEvent('focusin',{bubbles:true})));
  expect(dialog()).toBe(original);
  expect(dialog().querySelector('input').value).toBe('Unsaved changes');
  expect([...dialog().querySelectorAll('button')].map(button=>button.textContent)).toEqual(['Batalkan']);
  await click(dialog().querySelector('button'));
  expect(dialog()).toBeNull();
});

test.each([['outside interaction',outside],['Escape',escape]])('public dialogs retain dismissal by %s',async(_,dismiss)=>{
  await mount(PublicDialogContent);
  expect(dialog()).not.toBeNull();
  await dismiss();
  expect(dialog()).toBeNull();
});
