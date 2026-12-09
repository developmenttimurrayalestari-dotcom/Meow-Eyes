import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,useNavigate} from 'react-router-dom';
import {TranslationBoundary,StandaloneTranslation} from './PageTranslation';
import {startPageTranslation,translationSnapshot,resetPageTranslation,requestPageLanguage} from '../lib/pageTranslation';

let host,root,navigate;
const click=async node=>act(async()=>node.click());
const panel=()=>host.querySelector('[data-testid=translation-panel]');
const toggle=()=>host.querySelector('[aria-controls=meow-translation-panel]');
const tick=async time=>act(async()=>jest.advanceTimersByTime(time));
function Content(){navigate=useNavigate();return <main>Halaman pelanggan<input aria-label="Catatan" defaultValue="pribadi"/><p data-conveythis-private>Resep pribadi</p></main>;}
async function mount(){await act(async()=>root.render(<MemoryRouter><TranslationBoundary><Content/></TranslationBoundary></MemoryRouter>));}
async function nativeWidget({ready=true}={}){
  const control=document.createElement('select');control.className='gt_selector';
  for(const lang of ['id','en']){const option=document.createElement('option');option.value='id|'+lang;option.textContent=lang;control.appendChild(option);}
  const translator={libReady:ready,finished:false,error:false};
  const change=jest.fn(pair=>{translator.finished=false;translator.error=false;if(pair==='id|id')document.documentElement.lang='id';});
  await act(async()=>{
    document.getElementById('meow-gtranslate-widget').appendChild(control);
    window.__GT={translator};window.doGTranslate=change;
    control.addEventListener('change',()=>change(control.value));
    document.getElementById('meow-gtranslate-script').dispatchEvent(new Event('load'));
    jest.advanceTimersByTime(250);
  });
  return {control,translator,change};
}
async function choose(control,language){await act(async()=>{control.value='id|'+language;control.dispatchEvent(new Event('change',{bubbles:true}));});}

beforeEach(()=>{
  jest.useFakeTimers();window.history.replaceState(null,'','/');resetPageTranslation();
  host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());resetPageTranslation();host.remove();jest.useRealTimers();});

test('the existing left dock owns the inline native widget and does not load ConveyThis',async()=>{
  await mount();
  expect(toggle().getAttribute('aria-expanded')).toBe('false');
  expect(panel().hasAttribute('inert')).toBe(true);
  expect(document.querySelectorAll('#meow-gtranslate-script')).toHaveLength(1);
  expect(document.getElementById('meow-conveythis-script')).toBeNull();
  expect(window.gtranslateSettings).toMatchObject({default_language:'id',languages:['id','en'],horizontal_position:'inline',url_structure:'none'});
  await nativeWidget();await click(toggle());expect(panel().getAttribute('aria-hidden')).toBe('false');
});

test('English closes the panel only after actual engine completion and Indonesian restores the original',async()=>{
  await mount();const native=await nativeWidget();await click(toggle());await choose(native.control,'en');
  expect(native.change).toHaveBeenCalledWith('id|en');
  expect(translationSnapshot().phase).toBe('translating');
  await tick(500);expect(panel().getAttribute('aria-hidden')).toBe('false');
  native.translator.finished=true;await tick(250);
  expect(translationSnapshot().language).toBe('en');expect(document.documentElement.lang).toBe('en');
  expect(panel().getAttribute('aria-hidden')).toBe('true');expect(document.activeElement).toBe(toggle());
  await click(toggle());await choose(native.control,'id');await tick(250);
  expect(translationSnapshot().language).toBe('id');expect(native.change).toHaveBeenCalledWith('id|id');
});

test('widget script load does not mean the engine is ready',async()=>{
  await mount();const native=await nativeWidget({ready:false});
  expect(native.control.disabled).toBe(true);expect(translationSnapshot().phase).toBe('loading');
  expect(document.getElementById('meow-gtranslate-engine').src).toBe('https://cdn.gtranslate.net/widgets/latest/lib.min.js');
  expect(requestPageLanguage('en')).toBe(false);
  native.translator.libReady=true;await tick(250);expect(native.control.disabled).toBe(false);
  expect(requestPageLanguage('fr')).toBe(false);
});

test('network and translation failures remain visible and do not falsely confirm English',async()=>{
  await mount();const native=await nativeWidget();await click(toggle());await choose(native.control,'en');
  native.translator.error=true;await tick(250);
  expect(translationSnapshot().phase).toBe('error');expect(translationSnapshot().language).toBe('id');
  expect(panel().textContent).toContain('belum berhasil');
  expect(panel().getAttribute('aria-hidden')).toBe('false');
});

test('blocked script and missing translation completion have a bounded wait',async()=>{
  await mount();await act(async()=>document.getElementById('meow-gtranslate-script').dispatchEvent(new Event('error')));
  expect(translationSnapshot().phase).toBe('error');
  const native=await nativeWidget();await choose(native.control,'en');await tick(30000);
  expect(translationSnapshot().phase).toBe('error');expect(translationSnapshot().language).toBe('id');
});

test('inputs and marked private data, including later insertions, are excluded',async()=>{
  await mount();expect(host.querySelector('input').getAttribute('translate')).toBe('no');
  expect(host.querySelector('[data-conveythis-private]').classList.contains('notranslate')).toBe(true);
  const privateRow=document.createElement('p');privateRow.setAttribute('data-translation-private','');
  await act(async()=>host.appendChild(privateRow));expect(privateRow.getAttribute('translate')).toBe('no');
});

test('route navigation closes the dock and preserves the single widget',async()=>{
  await mount();const native=await nativeWidget();await click(toggle());
  await act(async()=>navigate('/shop-now'));
  expect(panel().getAttribute('aria-hidden')).toBe('true');
  expect(document.querySelectorAll('#meow-gtranslate-script')).toHaveLength(1);
  expect(document.querySelector('.gt_selector')).toBe(native.control);
});

test('Escape and outside clicks close the menu and restore keyboard focus',async()=>{
  await mount();await click(toggle());
  await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  expect(panel().getAttribute('aria-hidden')).toBe('true');expect(document.activeElement).toBe(toggle());
  await click(toggle());await act(async()=>document.body.dispatchEvent(new Event('pointerdown',{bubbles:true})));
  expect(panel().getAttribute('aria-hidden')).toBe('true');
});

test.each(['/admin/products','/ADMIN/products'])('admin pages never initialize a translator: %s',async path=>{
  window.history.replaceState(null,'',path);
  await act(async()=>root.render(<MemoryRouter initialEntries={[path]}><TranslationBoundary><h1>Admin</h1></TranslationBoundary></MemoryRouter>));
  expect(document.getElementById('meow-gtranslate-script')).toBeNull();expect(toggle()).toBeNull();
  expect(startPageTranslation()).toBe(false);expect(requestPageLanguage('en')).toBe(false);
});

test('standalone measurement uses the same widget and disabled flag prevents injection',async()=>{
  expect(startPageTranslation({enabled:false})).toBe(false);
  await act(async()=>root.render(<StandaloneTranslation><main>Meowsurement</main></StandaloneTranslation>));
  await nativeWidget();await act(async()=>window.dispatchEvent(new Event('meow:open-translation')));
  expect(panel().getAttribute('aria-hidden')).toBe('false');
});
