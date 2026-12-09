import React,{useEffect,useRef} from 'react';
import {useLocation} from 'react-router-dom';
import {isAdminPath,startPageTranslation} from '../lib/pageTranslation';
import TranslationDock from './TranslationDock';

export function TranslationButtons(){return null;}
export function StandaloneTranslation({children}){
  useEffect(()=>{startPageTranslation();},[]);
  return <>{children}<TranslationDock/></>;
}

export function TranslationBoundary({children}){
  const {pathname,search,hash,key}=useLocation();
  const initialAdmin=useRef(isAdminPath(pathname));
  const admin=isAdminPath(pathname),crossing=admin!==initialAdmin.current;
  useEffect(()=>{
    if(crossing)window.location.replace(pathname+search+hash);
    else if(!admin)startPageTranslation();
  },[admin,crossing,pathname,search,hash]);
  if(crossing)return <main role="status" className="p-6">Membuka halaman...</main>;
  if(admin)return children;
  return <>{children}<TranslationDock closeKey={key}/></>;
}
