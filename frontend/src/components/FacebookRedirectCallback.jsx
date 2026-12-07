import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { setToken } from '../lib/api';
import { authDestination, navigateAfterAuthentication, takeAuthReturn } from '../lib/authReturn';
import { clearReferral } from '../lib/referral';

const errors={
  cancelled:'Login Facebook dibatalkan. Anda dapat mencoba kembali.',
  expired:'Sesi login Facebook sudah tidak berlaku. Mulai login kembali.',
  inactive:'Akun Anda dinonaktifkan. Hubungi toko.',
  existing_account:'Email sudah terdaftar. Gunakan metode login akun sebelumnya.',
  email_required:'Facebook belum memberikan email. Izinkan akses email atau daftar menggunakan email.',
  unavailable:'Facebook sementara tidak dapat dihubungi. Silakan coba lagi.',
  failed:'Login Facebook belum berhasil. Silakan coba lagi.'
};

export default function FacebookRedirectCallback(){
  const {refreshMe}=useAuth();const location=useLocation(),navigate=useNavigate();
  const result=new URLSearchParams(location.search).get('result');
  const [error,setError]=useState('');const completed=useRef(false);
  useEffect(()=>{
    let active=true;
    if(result!=='success'){setError(errors[result]||errors.failed);return()=>{active=false;};}
    // The authenticated session arrives in an httpOnly cookie, never the URL.
    setToken(null);
    (async()=>{
      try{
        const user=await refreshMe();
        if(!active||completed.current)return;
        if(!user){setError('Sesi login belum terbaca. Pastikan browser mengizinkan cookie situs, lalu coba lagi.');return;}
        completed.current=true;clearReferral();
        navigateAfterAuthentication(authDestination(takeAuthReturn(),user.has_pin,user),navigate);
      }catch{if(active)setError(errors.failed);}
    })();
    return()=>{active=false;};
  },[result,refreshMe,navigate]);
  return <main className="max-w-md mx-auto px-6 py-16 text-center space-y-4">
    <h1 className="font-heading text-2xl font-bold">Login Facebook</h1>
    {error?<><p role="alert">{error}</p><Link to="/login" className="btn-secondary inline-block">Kembali ke Login</Link></>:<p role="status">Menyelesaikan login Facebook...</p>}
  </main>;
}
