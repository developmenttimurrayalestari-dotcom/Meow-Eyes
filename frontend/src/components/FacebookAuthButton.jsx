import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { api, apiError } from '../lib/api';
import { authDestination, navigateAfterAuthentication, rememberAuthReturn } from '../lib/authReturn';
import { loadFacebookIdentity } from '../lib/facebookIdentity';

export default function FacebookAuthButton({ returnTo = '', disabled = false }) {

  const { loginWithFacebook } = useAuth();
  const navigate = useNavigate();
  const [phase, setPhase] = useState('loading'),[error, setError] = useState(''),[attempt, setAttempt] = useState(0);
  const sdk = useRef(null),live = useRef(false),busy = useRef(false);
  const operation = useRef(null);
  useEffect(() => {
    let disposed = false;live.current = true;
    const controller = new AbortController();setPhase('loading');setError('');
    (async () => {
      try {
        const { data } = await api.get('/auth/facebook/config', { signal: controller.signal, timeout: 15000 });
        if (disposed) return;
        if (!data?.enabled) {setPhase('unconfigured');return;}
        const fb = await loadFacebookIdentity();if (disposed) return;
        fb.init({ appId: data.app_id, version: data.version, cookie: false, xfbml: false, autoLogAppEvents: false });
        sdk.current = fb;setPhase('ready');
      } catch (err) {if (!disposed) {setError(apiError(err, err.message || 'Facebook gagal dimuat'));setPhase('error');}}
    })();
    return () => {disposed = true;live.current = false;controller.abort();
      clearTimeout(operation.current?.timer);operation.current?.controller.abort();operation.current=null;busy.current=false;};
  }, [attempt]);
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
      <span aria-hidden="true" className="text-xl">{"f"}</span>{phase === 'busy' ? "Memverifikasi akun Facebook..." : phase === 'waiting' ? "Selesaikan login di popup Facebook..." : "Masuk dengan Facebook"}
    </button>
    {phase === 'unconfigured' && <p className="mt-2 text-center text-sm text-meow-gray">{"Login Facebook belum tersedia."}</p>}
    {error && <p role="alert" className="mt-2 text-center text-sm text-red-600">{error}</p>}
    {phase === 'error' && <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-2 w-full text-sm font-bold text-meow-salmon">{"Muat ulang Facebook"}</button>}
  </div>;
}
