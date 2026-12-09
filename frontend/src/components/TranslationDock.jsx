import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronRight, Globe, X } from 'lucide-react';
import { connectTranslationDock, translationSnapshot, subscribeTranslation } from '../lib/pageTranslation';
import './TranslationDock.css';

export default function TranslationDock({ closeKey }) {
  const state = useSyncExternalStore(subscribeTranslation, translationSnapshot, translationSnapshot);
  const [open, setOpen] = useState(false);
  const root = useRef(null), trigger = useRef(null);
  const pendingChoice = useRef(false);
  const titleId = useId();
  const busy = ['loading', 'translating'].includes(state.phase);
  useEffect(() => { connectTranslationDock(); }, []);
  useEffect(() => { setOpen(false); }, [closeKey]);
  useEffect(() => {
    const reveal = () => { if (translationSnapshot().configured) setOpen(true); };
    window.addEventListener('meow:open-translation', reveal);
    return () => window.removeEventListener('meow:open-translation', reveal);
  }, []);
  useEffect(() => {
    if (!open) { pendingChoice.current = false; return; }
    const close = () => { setOpen(false); trigger.current?.focus(); };
    const confirmed = () => { if (pendingChoice.current) close(); };
    const choosing = event => { if (root.current?.contains(event.target) && event.target.matches?.('.gt_selector')) pendingChoice.current = true; };
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const keyboard = event => { if (event.key === 'Escape') { event.preventDefault(); close(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keyboard);
    document.addEventListener('meow:translation-changed', confirmed);
    document.addEventListener('change', choosing, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', keyboard);
      document.removeEventListener('meow:translation-changed', confirmed);
      document.removeEventListener('change', choosing, true);
    };
  }, [open]);
  return <div ref={root} hidden={!state.configured} className="meow-translation-dock notranslate" translate="no" data-testid="translation-dock" data-open={open}>
    <button ref={trigger} type="button" className="meow-translation-handle" aria-label="Translate — pilih bahasa" aria-expanded={open} aria-controls="meow-translation-panel" onClick={() => setOpen(value => !value)}>
      <Globe size={19} aria-hidden="true" /><span>Translate</span><ChevronRight size={14} aria-hidden="true" className={open ? 'meow-translation-chevron-open' : ''} />
    </button>
    <section id="meow-translation-panel" inert={!open} aria-hidden={!open} aria-labelledby={titleId} className="meow-translation-panel" data-testid="translation-panel" aria-busy={busy}>
      <div className="meow-translation-heading"><strong id={titleId}>Pilih bahasa</strong><button type="button" aria-label="Tutup pilihan bahasa" onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={18} aria-hidden="true" /></button></div>
      {busy && <p role="status">{state.phase === 'translating' ? 'Menerjemahkan halaman…' : 'Menyiapkan pilihan bahasa…'}</p>}
      {state.message && <p role="status">{state.message}</p>}
      {state.phase==='error'&&<button type="button" className="underline text-xs" onClick={()=>window.location.reload()}>Muat ulang halaman</button>}
      <div id="meow-gtranslate-widget" className="meow-translation-native notranslate" translate="no" />
    </section>
  </div>;
}
