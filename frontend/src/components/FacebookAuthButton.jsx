import React, { useEffect, useRef, useState } from 'react';
import { api, apiError } from '../lib/api';
import { rememberAuthReturn } from '../lib/authReturn';
import { navigateToFacebook } from '../lib/facebookIdentity';
import { referralCode } from '../lib/referral';

export default function FacebookAuthButton({ returnTo = '', disabled = false }) {
  const [phase, setPhase] = useState('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const operation = useRef(null);
  const live = useRef(false);

  useEffect(() => {
    let active = true;
    live.current = true;
    const controller = new AbortController();
    setPhase('loading');setError('');
    api.get('/auth/facebook/config', { signal: controller.signal, timeout: 15000 })
      .then(({ data }) => { if (active) setPhase(data?.enabled ? 'ready' : 'unconfigured'); })
      .catch(err => { if (active) {setError(apiError(err, 'Login Facebook belum dapat dimuat. Silakan coba lagi.'));setPhase('error');} });
    return () => {
      active = false;live.current = false;controller.abort();
      operation.current?.abort();operation.current = null;
    };
  }, [attempt]);

  const login = async () => {
    if (disabled || phase !== 'ready' || operation.current) return;
    const controller = new AbortController();operation.current = controller;
    setPhase('redirecting');setError('');
    try {
      const ref = referralCode();
      const { data } = await api.post('/auth/facebook/redirect/start', { referral_code: ref || null },
        { withCredentials: true, timeout: 15000, signal: controller.signal });
      if (!live.current || operation.current !== controller) return;
      rememberAuthReturn(returnTo);
      navigateToFacebook(data.authorization_url);
    } catch (err) {
      if (live.current && operation.current === controller) {
        operation.current = null;setPhase('ready');
        setError(apiError(err, 'Login Facebook belum dapat dimulai. Silakan coba lagi.'));
      }
    }
  };

  return <div className="mt-3" data-testid="facebook-login">
    <button type="button" onClick={login} disabled={disabled || phase !== 'ready'} data-testid="facebook-login-btn"
      className="w-full flex items-center justify-center gap-3 rounded-full bg-[#1877F2] px-4 py-3 font-bold text-white disabled:opacity-50">
      <span aria-hidden="true" className="text-xl">f</span>{phase === 'redirecting' ? 'Mengarahkan ke Facebook...' : 'Masuk dengan Facebook'}
    </button>
    {phase === 'unconfigured' && <p className="mt-2 text-center text-sm text-meow-gray">Login Facebook belum tersedia.</p>}
    {error && <p role="alert" className="mt-2 text-center text-sm text-red-600">{error}</p>}
    {phase === 'error' && <button type="button" onClick={() => setAttempt(value => value + 1)} className="mt-2 w-full text-sm font-bold text-meow-salmon">Muat ulang Facebook</button>}
  </div>;
}
