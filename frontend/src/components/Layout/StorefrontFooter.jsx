import React, {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../../lib/api';
import {DEFAULT_FOOTER,footerText,footerCopyright} from '../../lib/footer';
import FooterPages from './FooterPages';
import StorefrontMenus from '../StorefrontMenus';

export default function StorefrontFooter({menus,user}) {
  const [settings,setSettings]=useState(DEFAULT_FOOTER);
  useEffect(()=>{
    let controller;
    const load=()=>{
      controller?.abort();const request=new AbortController();controller=request;
      api.get('/footer',{signal:request.signal}).then(({data})=>{if(!request.signal.aborted)setSettings(footerText(data));}).catch(()=>{});
    };
    load();window.addEventListener('focus',load);window.addEventListener('meow:footer-updated',load);
    return()=>{controller?.abort();window.removeEventListener('focus',load);window.removeEventListener('meow:footer-updated',load);};
  },[]);
  return <footer className="bg-meow-midnight text-white mt-16 pt-12 pb-24 md:pb-12" data-testid="main-footer">
    <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-8 grid grid-cols-2 md:grid-cols-4 gap-8 text-sm">
      <div className="col-span-2">
        <div className="flex items-center gap-2 mb-4"><img src="/logo-meow.jpg" alt="" className="h-9 w-9 rounded-full object-cover"/><p className="font-heading text-2xl font-black break-words min-w-0">{settings.brand_name}</p></div>
        {settings.description&&<p className="text-white/70 max-w-sm leading-relaxed whitespace-pre-line break-words" data-testid="footer-description">{settings.description}</p>}
      </div>
      <div className="min-w-0"><p className="font-bold mb-3 text-meow-amber break-words">{settings.help_heading}</p>
        <ul className="space-y-2 text-white/70 break-words"><li><Link to="/faq" data-testid="footer-faq">{settings.faq_label}</Link></li><li><Link to="/contact" data-testid="footer-contact">{settings.contact_label}</Link></li><FooterPages/></ul>
      </div>
      <div className="min-w-0"><p className="font-bold mb-3 text-meow-amber break-words">{settings.explore_heading}</p><ul className="space-y-2 text-white/70 break-words"><StorefrontMenus items={menus} location="footer" user={user}/></ul></div>
    </div>
    {settings.copyright&&<div className="max-w-7xl mx-auto px-4 mt-12 text-center text-xs text-white/50 whitespace-pre-line break-words" data-testid="footer-copyright">{footerCopyright(settings.copyright)}</div>}
  </footer>;
}
