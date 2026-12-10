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
  const control=document.querySelector('#meow-gtranslate-widget .gt_selector');
  const translator={libReady:ready,finished:false,error:false};
  const change=jest.fn((source,target)=>{translator.finished=false;translator.error=false;if(source===target)document.documentElement.lang='id';return true;});
  translator.translate=change;
  await act(async()=>{
    window.__GT={translator};
    document.getElementById('meow-gtranslate-script').dispatchEvent(new Event('load'));
    jest.advanceTimersByTime(250);
  });
  return {control,translator,change};
}
async function choose(control,language){await act(async()=>{control.value='id|'+language;control.dispatchEvent(new Event('change',{bubbles:true}));});}

beforeEach(()=>{
  jest.useFakeTimers();window.history.replaceState(null,'','/');resetPageTranslation();localStorage.clear();
  host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());resetPageTranslation();host.remove();jest.useRealTimers();});

test('the existing dock owns its native control and loads only the GTranslate engine',async()=>{
  await mount();
  expect(toggle().getAttribute('aria-expanded')).toBe('false');
  expect(panel().hasAttribute('inert')).toBe(true);
  expect(document.querySelectorAll('#meow-gtranslate-script')).toHaveLength(1);
  expect(document.getElementById('meow-conveythis-script')).toBeNull();
  const script=document.getElementById('meow-gtranslate-script');
  expect(script.src).toBe('https://cdn.gtranslate.net/widgets/latest/lib.min.js');
  // The CDN currently does not return Access-Control-Allow-Origin for this script.
  expect(script.hasAttribute('crossorigin')).toBe(false);
  expect([...document.querySelector('.gt_selector').options].map(option=>option.value)).toEqual(['id|id','id|en']);
  await nativeWidget();await click(toggle());expect(panel().getAttribute('aria-hidden')).toBe('false');
});

test('English closes the panel only after actual engine completion and Indonesian restores the original',async()=>{
  await mount();const native=await nativeWidget();await click(toggle());await choose(native.control,'en');
  expect(native.change).toHaveBeenCalledWith('id','en');
  expect(translationSnapshot().phase).toBe('translating');
  await tick(500);expect(panel().getAttribute('aria-hidden')).toBe('false');
  native.translator.finished=true;await tick(250);
  expect(translationSnapshot().language).toBe('en');expect(document.documentElement.lang).toBe('en');
  expect(panel().getAttribute('aria-hidden')).toBe('true');expect(document.activeElement).toBe(toggle());
  await click(toggle());await choose(native.control,'id');await tick(250);
  expect(translationSnapshot().language).toBe('id');expect(native.change).toHaveBeenCalledWith('id','id');
  expect(panel().getAttribute('aria-hidden')).toBe('true');
});

test('widget script load does not mean the engine is ready',async()=>{
  await mount();const native=await nativeWidget({ready:false});
  expect(native.control.disabled).toBe(true);expect(translationSnapshot().phase).toBe('loading');
  expect(document.querySelectorAll('script[src*="cdn.gtranslate.net"]')).toHaveLength(1);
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

test('hover and focus do not invoke the broken third-party dropdown loader or translate',async()=>{
  await mount();const native=await nativeWidget();await click(toggle());
  const errors=[];const report=event=>errors.push(event.error);
  window.addEventListener('error',report);
  await act(async()=>{
    const wrapper=document.getElementById('meow-gtranslate-widget');
    wrapper.dispatchEvent(new Event('pointerenter'));
    native.control.focus();
    native.control.dispatchEvent(new Event('focusin',{bubbles:true}));
  });
  window.removeEventListener('error',report);
  expect(errors).toEqual([]);expect(native.change).not.toHaveBeenCalled();
  expect(document.querySelector('script[src*="dropdown.js"]')).toBeNull();
  expect(panel().getAttribute('aria-hidden')).toBe('false');
});

test.each(['throws','false'])('engine refusing a translation (%s) becomes an inline error',async mode=>{
  await mount();const native=await nativeWidget();await click(toggle());
  if(mode==='throws')native.change.mockImplementation(()=>{throw new Error('provider unavailable');});
  else native.change.mockReturnValue(false);
  await choose(native.control,'en');
  expect(translationSnapshot().phase).toBe('error');expect(translationSnapshot().language).toBe('id');
  expect(native.control.value).toBe('id|id');expect(panel().getAttribute('aria-hidden')).toBe('false');
});

test('restores supported engine preference without enabling other languages',async()=>{
  localStorage.setItem('__GT_TRANSLATE_LANGS',JSON.stringify({srcLang:'id',tgtLang:'en'}));
  await mount();const native=await nativeWidget();
  expect(native.control.value).toBe('id|en');expect(translationSnapshot().phase).toBe('translating');
  native.translator.finished=true;await tick(250);expect(translationSnapshot().language).toBe('en');
});

test('ignores old unsupported translation preferences',async()=>{
  localStorage.setItem('__GT_TRANSLATE_LANGS',JSON.stringify({srcLang:'id',tgtLang:'fr'}));
  await mount();await nativeWidget();
  expect(localStorage.getItem('__GT_TRANSLATE_LANGS')).toBeNull();
  expect(document.querySelector('.gt_selector').value).toBe('id|id');
});
