import React,{useEffect,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {api,apiError,setToken} from '../lib/api';
import FormField from '../components/FormField';

export default function PasswordResetPage({reset=false}) {
  const navigate=useNavigate();
  const [token]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('token')||new URLSearchParams(window.location.search).get('token')||'');
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState('');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  useEffect(()=>{if(reset)window.history.replaceState(window.history.state,'',window.location.pathname);},[reset]);
  const submit=async event=>{event.preventDefault();if(busy)return;setError('');setMessage('');
    if(reset&&(password!==confirm||new TextEncoder().encode(password).length>72)){setError(password!==confirm?'Konfirmasi password tidak cocok.':'Password maksimal 72 byte.');return;}
    setBusy(true);try{const{data}=await api.post(`/auth/${reset?'reset':'forgot'}-password`,reset?{token,password,confirm_password:confirm}:{email});
      if(reset){setToken(null);window.dispatchEvent(new Event('meow:unauthorized'));navigate('/login',{replace:true,state:{passwordReset:true}});}else setMessage(data.message);
    }catch(err){setError(apiError(err,'Permintaan belum berhasil diproses.'));}finally{setBusy(false);}};
  return <div className="max-w-md mx-auto my-12 p-6 rounded-3xl bg-white border"><h1 className="text-2xl font-bold">{reset?'Buat Password Baru':'Lupa Password'}</h1>
    <p className="text-sm text-meow-gray mt-2">{reset?'Gunakan minimal 8 karakter. Setelah berhasil, silakan masuk kembali.':'Masukkan email akun Anda. Tautan berlaku 60 menit dan hanya dapat dipakai sekali.'}</p>
    <form onSubmit={submit} className="space-y-4 mt-6">
      {reset?<><FormField label="Password baru"><input required minLength={8} maxLength={72} autoComplete="new-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} className="w-full border p-3 rounded-xl"/></FormField>
        <FormField label="Konfirmasi password baru"><input required minLength={8} maxLength={72} autoComplete="new-password" type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} className="w-full border p-3 rounded-xl"/></FormField></>:
        <FormField label="Email terdaftar"><input required type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} className="w-full border p-3 rounded-xl"/></FormField>}
      {reset&&!token&&<p role="alert">Tautan tidak lengkap. <Link to="/forgot-password" className="underline">Minta tautan baru</Link>.</p>}
      {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}{message&&<p role="status" className="text-green-800 text-sm">{message}</p>}
      <button disabled={busy||(reset&&!token)} className="btn-primary w-full disabled:opacity-50">{busy?'Memproses…':reset?'Simpan Password':'Kirim Tautan Reset'}</button>
      <Link to="/login" className="block text-center underline text-sm">Kembali ke Login</Link>
    </form>
  </div>;
}
