import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { api, apiError } from '../lib/api';
import FormField from './FormField';

function PasswordField({ label, name, value, onChange, current = false }) {
  const [visible, setVisible] = useState(false);
  return <div className="relative">
    <FormField label={label}>
      <input required name={name} type={visible ? 'text' : 'password'}
        autoComplete={current ? 'current-password' : 'new-password'} minLength={current ? 1 : 8} maxLength={72}
        value={value} onChange={event => onChange(event.target.value)}
        className="rounded-xl border border-meow-midnight/15 bg-meow-bg px-3 py-3 pr-12 text-sm" />
    </FormField>
    <button type="button" aria-label={`${visible ? 'Sembunyikan' : 'Tampilkan'} ${label.toLowerCase()}`}
      aria-pressed={visible} onClick={() => setVisible(!visible)}
      className="absolute right-1 bottom-1 rounded-lg p-3 text-meow-gray focus-visible:ring-2 focus-visible:ring-meow-salmon">
      {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
    </button>
  </div>;
}

export default function ChangePasswordForm({ hasPassword = true }) {
  const [current, setCurrent] = useState(''), [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const submitting = useRef(false);
  const submit = async event => {
    event.preventDefault();
    if (submitting.current) return;
    setError(''); setMessage('');
    if (!current) { setError('Isi password saat ini.'); return; }
    if (password.length < 8) { setError('Password baru minimal 8 karakter.'); return; }
    if (password !== confirm) { setError('Konfirmasi password tidak cocok.'); return; }
    if ([current, password].some(value => new TextEncoder().encode(value).length > 72)) {
      setError('Password maksimal 72 byte UTF-8.'); return;
    }
    if (password === current) { setError('Password baru harus berbeda dari password saat ini.'); return; }
    submitting.current = true; setBusy(true);
    try {
      await api.post('/auth/password/change', { current_password: current, password, confirm_password: confirm });
      setCurrent(''); setPassword(''); setConfirm('');
      setMessage('Password berhasil diperbarui. Sesi di perangkat lain telah dikeluarkan.');
    } catch (err) { setError(apiError(err, 'Password belum berhasil diperbarui. Silakan coba lagi.')); }
    finally { submitting.current = false; setBusy(false); }
  };
  return <section className="mt-6 rounded-[32px] border border-meow-midnight/10 bg-white p-5 sm:p-6" aria-labelledby="change-password-title" data-testid="change-password-section">
    <h2 id="change-password-title" className="font-heading text-xl font-extrabold flex items-center gap-2"><KeyRound className="h-5 w-5 text-meow-salmon" aria-hidden="true" />Ubah Password</h2>
    {hasPassword ? <>
      <p className="mt-2 text-sm text-meow-gray" id="change-password-help">Gunakan minimal 8 karakter. Setelah disimpan, sesi di perangkat lain akan keluar. Anda tetap masuk di perangkat ini.</p>
      <form onSubmit={submit} aria-labelledby="change-password-title" aria-describedby="change-password-help" className="mt-5" data-testid="change-password-form">
        <fieldset disabled={busy} className="space-y-4 min-w-0">
          <PasswordField label="Password saat ini" name="current_password" value={current} onChange={setCurrent} current />
          <PasswordField label="Password baru" name="password" value={password} onChange={setPassword} />
          <PasswordField label="Konfirmasi password baru" name="confirm_password" value={confirm} onChange={setConfirm} />
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="text-sm text-green-800">{message}</p>}
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" className="btn-primary w-full sm:w-auto">{busy ? 'Menyimpan…' : 'Simpan Password'}</button>
            <Link to="/forgot-password" className="text-sm underline">Lupa password saat ini?</Link>
          </div>
        </fieldset>
      </form>
    </> : <p className="mt-3 text-sm text-meow-gray">Akun belum memiliki password. <Link className="underline" to="/setup-password">Buat password akun</Link> terlebih dahulu.</p>}
  </section>;
}
