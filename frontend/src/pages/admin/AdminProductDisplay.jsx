import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api, apiError } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';

export default function AdminProductDisplay() {
  const { user } = useAuth();
  const canEdit = ['admin', 'super_admin'].includes(user?.role) || user?.permissions?.includes('setting.update');
  const [form, setForm] = useState(null), [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setForm(null);
    api.get('/admin/product-display', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setForm(data); })
      .catch(err => { if (!controller.signal.aborted) setError(apiError(err, 'Pengaturan tampilan produk belum dapat dimuat.')); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  const save = async event => {
    event.preventDefault(); if (!canEdit || saving || loading || !form) return;
    setSaving(true); setError('');
    try {
      const { data } = await api.put('/admin/product-display', form);
      setForm(data); toast.success('Pengaturan tampilan stok tersimpan');
    } catch (err) { setError(apiError(err, 'Pengaturan belum berhasil disimpan. Pilihan Anda tetap ada di form.')); }
    finally { setSaving(false); }
  };
  return <div className="max-w-3xl space-y-5" data-testid="admin-product-display">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="font-heading text-3xl font-black">Tampilan Produk</h1><button type="button" className="btn-secondary text-sm" disabled={loading || saving} onClick={() => setReload(value => value + 1)}>Muat ulang</button></div>
    <p className="text-sm text-meow-gray">Atur informasi stok yang dilihat pelanggan. Pengaturan berlaku untuk semua produk setelah halaman pelanggan dimuat ulang.</p>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {loading && <p role="status">Memuat pengaturan…</p>}
    {form && <form onSubmit={save} className="rounded-3xl border bg-white p-5 space-y-5" data-testid="product-display-form">
      <fieldset disabled={!canEdit || saving} className="space-y-4">
        <legend className="mb-4 font-bold text-lg">Informasi Stok</legend>
        {[
          ['show_stock_on_cards', 'Tampilkan stok di card produk', 'Menampilkan total stok tersedia dari seluruh varian aktif pada card di beranda, katalog, Flash Sale, dan produk terkait.'],
          ['show_stock_on_detail', 'Tampilkan stok di detail produk', 'Menampilkan stok tersedia dari varian yang sedang dipilih pelanggan.'],
        ].map(([key, label, hint]) => <div key={key} className="rounded-2xl border p-4">
          <label className="flex items-center gap-3 font-semibold text-sm"><input type="checkbox" checked={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.checked }))} data-testid={key} />{label}</label>
          <p className="mt-2 text-xs text-meow-gray">{hint}</p>
        </div>)}
      </fieldset>
      <p className="text-xs text-meow-gray">Stok tersedia dihitung setelah dikurangi stok yang sedang dipesan. Menyembunyikan informasi stok hanya mengubah tampilan; batas jumlah pembelian dan validasi stok tetap berjalan.</p>
      {canEdit ? <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Menyimpan…' : 'Simpan Pengaturan'}</button> : <p className="text-sm text-meow-gray">Akses Anda hanya untuk melihat pengaturan.</p>}
    </form>}
  </div>;
}
