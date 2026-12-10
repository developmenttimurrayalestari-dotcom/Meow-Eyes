// Use GTranslate's engine directly. Its dropdown loader registers load_tlib as
// a focus/pointer listener, then mistakenly calls the DOM event as a callback.
const WIDGET_ID='meow-gtranslate-script',LANGUAGE_KEY='__GT_TRANSLATE_LANGS';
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
  clearTimeout(deadline);pending='';if(selector())selector().value='id|'+state.language;
  update({phase:'error',message});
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
  requestPageLanguage(language);
}

function preferredLanguage(){
  try{
    const saved=JSON.parse(localStorage.getItem(LANGUAGE_KEY));
    if(saved?.srcLang==='id'&&allowed(saved?.tgtLang))return saved.tgtLang;
    // Do not let an old widget restore an unsupported language on engine load.
    if(saved)localStorage.removeItem(LANGUAGE_KEY);
  }catch{/* Storage may be unavailable; the engine also tolerates this. */}
  return 'id';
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
  const host=document.getElementById('meow-gtranslate-widget');if(!host)return false;
  started=true;update({configured:true,phase:'loading',message:''});
  const control=document.createElement('select');control.className='gt_selector notranslate';
  control.setAttribute('aria-label','Pilih bahasa');control.setAttribute('translate','no');control.disabled=true;
  for(const [language,label] of [['id','Bahasa Indonesia'],['en','English']]){
    const option=document.createElement('option');option.value='id|'+language;option.textContent=label;control.appendChild(option);
  }
  control.value='id|'+preferredLanguage();host.appendChild(control);
  // Bubble after the dock's capture listener records the user's selection.
  // Restoring Indonesian can complete synchronously in the engine.
  document.addEventListener('change',nativeChoice);
  const script=document.createElement('script');script.id=WIDGET_ID;
  script.src='https://cdn.gtranslate.net/widgets/latest/lib.min.js';script.async=true;
  script.onerror=()=>fail();
  script.onload=check;
  deadline=setTimeout(()=>fail(),30000);poll=setInterval(check,250);
  document.head.appendChild(script);return true;
}

export function requestPageLanguage(language){
  const translator=engine();
  if(!allowed(language)||isAdminPath(window.location.pathname)||!translator?.libReady||!selector()||typeof translator.translate!=='function')return false;
  if(language===state.language&&state.phase==='ready')return true;
  begin(language);
  try{
    selector().value='id|'+language;
    if(translator.translate('id',language)===false){fail('Terjemahan belum berhasil. Silakan pilih bahasa kembali.');return false;}
    check();return true;
  }
  catch{fail('Terjemahan belum berhasil. Silakan pilih bahasa kembali.');return false;}
}

// Isolated tests only. A live admin/customer boundary uses a document reload
// because a third-party translation observer cannot be safely unloaded.
export function resetPageTranslation(){
  observer?.disconnect();observer=null;clearInterval(poll);clearTimeout(deadline);
  document.removeEventListener('change',nativeChoice);
  document.getElementById(WIDGET_ID)?.remove();selector()?.remove();window.__GT=undefined;
  started=false;pending='';document.documentElement.lang='id';
  update({language:'id',phase:'idle',configured:false,message:''});
}
