import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { api, apiError } from '../lib/api';
import { authDestination, navigateAfterAuthentication, rememberAuthReturn } from '../lib/authReturn';
import { loadFacebookIdentity, navigateToFacebook } from '../lib/facebookIdentity';
import { referralCode } from '../lib/referral';

export default function FacebookAuthButton({ returnTo = '', disabled = false }) {

  const { loginWithFacebook } = useAuth();
  const navigate = useNavigate();
  const [phase, setPhase] = useState('loading'),[error, setError] = useState(''),[attempt, setAttempt] = useState(0);
  const [configured, setConfigured] = useState(false);
  const sdk = useRef(null),live = useRef(false),busy = useRef(false);
  const operation = useRef(null);
  useEffect(() => {
    let disposed = false;live.current = true;
    const controller = new AbortController();setPhase('loading');setError('');setConfigured(false);
    (async () => {
      try {
        const { data } = await api.get('/auth/facebook/config', { signal: controller.signal, timeout: 15000 });
        if (disposed) return;
        if (!data?.enabled) {setPhase('unconfigured');return;}
        setConfigured(true);
        const fb = await loadFacebookIdentity();if (disposed) return;
        fb.init({ appId: data.app_id, version: data.version, cookie: false, xfbml: false, autoLogAppEvents: false });
        sdk.current = fb;if(!busy.current)setPhase('ready');
      } catch (err) {if (!disposed && !busy.current) {setError(apiError(err, err.message || 'Facebook gagal dimuat'));setPhase('error');}}
    })();
    return () => {disposed = true;live.current = false;controller.abort();
      clearTimeout(operation.current?.timer);operation.current?.controller.abort();operation.current=null;busy.current=false;};
  }, [attempt]);
  const redirectLogin = async () => {
    if (!configured || disabled || operation.current?.kind==='redirect' || phase === 'redirecting' || phase === 'busy') return;
    clearTimeout(operation.current?.timer);operation.current?.controller.abort();
    const current={controller:new AbortController(),timer:null,kind:'redirect'};operation.current=current;
    busy.current=true;setPhase('redirecting');setError('');
    try {
      const ref=referralCode();
      const {data}=await api.post('/auth/facebook/redirect/start', {referral_code:ref || null},
        {withCredentials:true,timeout:15000,signal:current.controller.signal});
      if (!live.current || operation.current!==current) return;
      rememberAuthReturn(returnTo);
      navigateToFacebook(data.authorization_url);
    } catch(err) {
      if(live.current && operation.current===current){operation.current=null;busy.current=false;setPhase(sdk.current?'ready':'error');setError(apiError(err,'Login Facebook tanpa popup belum dapat dimulai. Silakan coba lagi.'));}
    }
  };
  const login = () => {
    if (!sdk.current || disabled || busy.current) return;
    busy.current = true;setPhase('waiting');setError('');
    const current = { controller: new AbortController(), timer: null };
    operation.current = current;
    const expire = message => {
      if (operation.current !== current || !live.current) return;
      operation.current = null;current.controller.abort();busy.current=false;setPhase('ready');setError(message);
    };
    current.timer = setTimeout(() => expire('Facebook belum menyelesaikan login. Pastikan popup terbuka dan izinkan popup di browser, lalu coba lagi.'), 120000);
    let handled = false;
    try {
      // Keep FB.login directly within the click gesture so browsers allow its popup.
      sdk.current.login((response) => {
        if (!live.current || handled || operation.current !== current) return;
        handled = true;
        clearTimeout(current.timer);
        const token = response?.authResponse?.accessToken;
        if (!token) {operation.current=null;busy.current = false;setPhase('ready');setError('Login Facebook dibatalkan atau izin belum diberikan.');return;}
        setPhase('busy');
        current.timer = setTimeout(() => expire('Verifikasi Facebook terlalu lama. Periksa koneksi lalu coba lagi.'), 45000);
        (async () => {
          try {
            const user = await loginWithFacebook(token, {signal:current.controller.signal});
            if (!live.current || operation.current !== current) return;
            rememberAuthReturn('');toast.success(`Selamat datang, ${user.name}!`);
            navigateAfterAuthentication(authDestination(returnTo, user.has_pin, user), navigate);
          } catch (err) {if (live.current && operation.current === current) {setError(apiError(err, err.code === 'ECONNABORTED' ? 'Verifikasi Facebook terlalu lama. Silakan coba lagi.' : 'Gagal masuk dengan Facebook. Silakan coba lagi.'));setPhase('ready');}} finally
          {clearTimeout(current.timer);if(operation.current===current){operation.current=null;busy.current = false;}}
        })();
      }, { scope: 'public_profile,email', auth_type: 'rerequest' });
    } catch {clearTimeout(current.timer);operation.current=null;busy.current = false;setPhase('error');setError('Jendela Facebook gagal dibuka. Silakan coba lagi.');}
  };
  return <div className="mt-3" data-testid="facebook-login">
    <button type="button" onClick={login} disabled={disabled || phase !== 'ready'} data-testid="facebook-login-btn"
    className="w-full flex items-center justify-center gap-3 rounded-full bg-[#1877F2] px-4 py-3 font-bold text-white disabled:opacity-50">
      <span aria-hidden="true" className="text-xl">{"f"}</span>{phase === 'redirecting' ? "Mengarahkan ke Facebook..." : phase === 'busy' ? "Memverifikasi akun Facebook..." : phase === 'waiting' ? "Selesaikan login di popup Facebook..." : "Masuk dengan Facebook"}
    </button>
    {configured && <div className="mt-2 text-center text-sm">
      <button type="button" onClick={redirectLogin} disabled={disabled || phase==='busy' || phase==='redirecting'} className="font-bold underline disabled:opacity-50" data-testid="facebook-redirect-btn">Lanjutkan tanpa popup</button>
      <p className="mt-1 text-xs text-meow-gray">Jika jendela Facebook tidak muncul, lanjutkan login di tab ini.</p>
    </div>}
    {phase === 'unconfigured' && <p className="mt-2 text-center text-sm text-meow-gray">{"Login Facebook belum tersedia."}</p>}
    {error && <p role="alert" className="mt-2 text-center text-sm text-red-600">{error}</p>}
    {phase === 'error' && <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-2 w-full text-sm font-bold text-meow-salmon">{"Muat ulang Facebook"}</button>}
  </div>;
}
