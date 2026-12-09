// GTranslate's public widget/engine own translation and language persistence.
const WIDGET_ID='meow-gtranslate-script',ENGINE_ID='meow-gtranslate-engine';
const listeners=new Set();
let state={language:'id',phase:'idle',configured:false,message:''};
let observer,poll,deadline,started=false,pending='';
const update=patch=>{if(Object.keys(patch).every(key=>state[key]===patch[key]))return;state={...state,...patch};listeners.forEach(fn=>fn());};
export const translationSnapshot=()=>state;
export const subscribeTranslation=fn=>{listeners.add(fn);return()=>listeners.delete(fn);};
export const isAdminPath=path=>/^\/admin(?:\/|$)/i.test(path);
const allowed=language=>['id','en'].includes(language);
const engine=()=>window.__GT?.translator;
const selector=()=>document.querySelector('#meow-gtranslate-widget .gt_selector');

export function protectTranslationInputs(){
  document.querySelectorAll('input,textarea,select,[data-conveythis-private],[data-translation-private]').forEach(element=>{
    if(!element.classList.contains('notranslate'))element.classList.add('notranslate');
    if(element.getAttribute('translate')!=='no')element.setAttribute('translate','no');
  });
}

function fail(message='Penerjemah belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.'){
  clearTimeout(deadline);pending='';update({phase:'error',message});
}

function confirm(language){
  clearTimeout(deadline);pending='';document.documentElement.lang=language;
  update({language,phase:'ready',message:''});
  document.dispatchEvent(new CustomEvent('meow:translation-changed',{detail:{language}}));
}

function begin(language){
  pending=language;clearTimeout(deadline);update({phase:'translating',message:''});
  deadline=setTimeout(()=>fail('Terjemahan belum selesai. Silakan pilih bahasa kembali atau muat ulang halaman.'),30000);
}

function check(){
  if(isAdminPath(window.location.pathname))return;
  const control=selector(),translator=engine();
  if(control)control.disabled=!translator?.libReady;
  if(!translator?.libReady||!control)return;
  if(pending){
    if(pending==='id'){confirm('id');return;}
    if(translator.error){fail('Terjemahan belum berhasil. Silakan pilih bahasa kembali.');return;}
    if(translator.finished)confirm(pending);
  }else if(state.phase==='loading'){
    const selected=control.value.split('|')[1];
    if(selected==='en'){
      if(translator.error)fail('Terjemahan belum berhasil. Silakan pilih bahasa kembali.');
      else if(translator.finished)confirm('en');else begin('en');
    }else{clearTimeout(deadline);update({phase:'ready',message:''});}
  }
}

function nativeChoice(event){
  if(isAdminPath(window.location.pathname)||event.target!==selector())return;
  const language=event.target.value.split('|')[1];
  if(!allowed(language)||!engine()?.libReady)return;
  // The native control invokes doGTranslate on change. Watch the engine's
  // actual completion/error flags, not just the selected option or cookie.
  begin(language);
  setTimeout(check,0);
}

export function connectTranslationDock(){
  if(isAdminPath(window.location.pathname))return false;
  protectTranslationInputs();
  if(!observer){observer=new MutationObserver(protectTranslationInputs);observer.observe(document.body,{childList:true,subtree:true});}
  return true;
}

export function startPageTranslation({enabled=process.env.REACT_APP_GTRANSLATE_ENABLED!=='false'}={}){
  if(!enabled||isAdminPath(window.location.pathname))return false;
  connectTranslationDock();
  if(started)return true;
  // Wait until React has committed the widget's persistent host.
  if(!document.getElementById('meow-gtranslate-widget'))return false;
  started=true;update({configured:true,phase:'loading',message:''});
  window.gtranslateSettings={default_language:'id',languages:['id','en'],url_structure:'none',
    wrapper_selector:'#meow-gtranslate-widget',native_language_names:true,detect_browser_language:false,
    horizontal_position:'inline',select_language_label:'Pilih bahasa'};
  document.addEventListener('change',nativeChoice,true);
  const script=document.createElement('script');script.id=WIDGET_ID;
  script.src='https://cdn.gtranslate.net/widgets/latest/dropdown.js';script.async=true;
  script.onerror=()=>fail();
  script.onload=()=>{
    const control=selector();if(control)control.disabled=true;
    // Preload the engine instead of waiting for hover/focus. This avoids the
    // widget's load_tlib race when a customer chooses a language immediately.
    if(!window.gt_translate_script){
      const library=document.createElement('script');library.id=ENGINE_ID;
      library.src='https://cdn.gtranslate.net/widgets/latest/lib.min.js';library.async=true;
      library.onerror=()=>fail();window.gt_translate_script=library;document.body.appendChild(library);
    }else window.gt_translate_script.addEventListener('error',()=>fail(),{once:true});
    check();
  };
  deadline=setTimeout(()=>fail(),30000);poll=setInterval(check,250);
  document.head.appendChild(script);return true;
}

export function requestPageLanguage(language){
  if(!allowed(language)||isAdminPath(window.location.pathname)||!engine()?.libReady||!selector()||typeof window.doGTranslate!=='function')return false;
  if(language===state.language&&state.phase==='ready')return true;
  begin(language);
  try{window.doGTranslate('id|'+language);selector().value='id|'+language;check();return true;}
  catch{fail('Terjemahan belum berhasil. Silakan pilih bahasa kembali.');return false;}
}

// Isolated tests only. A live admin/customer boundary uses a document reload
// because a third-party translation observer cannot be safely unloaded.
export function resetPageTranslation(){
  observer?.disconnect();observer=null;clearInterval(poll);clearTimeout(deadline);
  document.removeEventListener('change',nativeChoice,true);
  document.getElementById(WIDGET_ID)?.remove();document.getElementById(ENGINE_ID)?.remove();
  window.gt_translate_script=undefined;window.gtranslateSettings=undefined;window.__GT=undefined;window.doGTranslate=undefined;
  started=false;pending='';document.documentElement.lang='id';
  update({language:'id',phase:'idle',configured:false,message:''});
}
