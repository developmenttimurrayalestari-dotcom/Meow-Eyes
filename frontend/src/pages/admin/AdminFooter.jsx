import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {api,apiError} from '../../lib/api';
import {useAuth} from '../../contexts/AuthContext';
import {footerText,footerCopyright} from '../../lib/footer';
import FormField from '../../components/FormField';
import {toast} from 'sonner';

const control='rounded-xl border border-meow-midnight/10 bg-white px-3 py-2.5 text-sm';

export default function AdminFooter(){
  const {user}=useAuth();
  const canEdit=user?.role!=='staff'||user.permissions?.includes('setting.update');
  const [form,setForm]=useState(null),[version,setVersion]=useState(0),[reload,setReload]=useState(0);
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');setForm(null);
    api.get('/admin/footer',{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted){setForm(footerText(data));setVersion(data.version);}})
      .catch(err=>{if(!controller.signal.aborted)setError(apiError(err,'Pengaturan footer belum dapat dimuat.'));})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[reload]);
  const set=(key,value)=>setForm(current=>({...current,[key]:value}));
  const save=async event=>{
    event.preventDefault();if(!canEdit||saving||loading||!form)return;
    setSaving(true);setError('');
    try{
      const {data}=await api.put('/admin/footer',{...form,version});
      setForm(footerText(data));setVersion(data.version);
      window.dispatchEvent(new Event('meow:footer-updated'));toast.success('Footer dan copyright tersimpan');
    }catch(err){setError(apiError(err,'Footer belum berhasil disimpan. Perubahan Anda tetap ada di form.'));}
    finally{setSaving(false);}
  };
  return <div className="max-w-5xl space-y-5" data-testid="admin-footer">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="font-heading text-3xl font-black">Footer & Copyright</h1><p className="mt-2 text-sm text-meow-gray">Atur teks bagian bawah website pelanggan dan lihat pratinjau sebelum menyimpan.</p></div><button type="button" disabled={loading||saving} onClick={()=>setReload(value=>value+1)} className="btn-secondary text-sm">Muat ulang</button></div>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {loading&&<p role="status">Memuat pengaturan footer…</p>}
    {form&&<>
      <form onSubmit={save} className="rounded-3xl border bg-white p-5 space-y-4" data-testid="footer-form">
        <fieldset disabled={!canEdit||saving} className="min-w-0 space-y-4">
          <FormField label="Nama toko di footer"><input required maxLength={100} value={form.brand_name} onChange={event=>set('brand_name',event.target.value)} className={control}/></FormField>
          <FormField label="Teks deskripsi footer" hint="Teks biasa; baris baru didukung. Kosongkan untuk menyembunyikan deskripsi."><textarea rows={4} maxLength={2000} value={form.description} onChange={event=>set('description',event.target.value)} className={control}/></FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Judul kolom Bantuan"><input required maxLength={80} value={form.help_heading} onChange={event=>set('help_heading',event.target.value)} className={control}/></FormField>
            <FormField label="Judul kolom Eksplorasi"><input required maxLength={80} value={form.explore_heading} onChange={event=>set('explore_heading',event.target.value)} className={control}/></FormField>
            <FormField label="Teks tautan FAQ"><input required maxLength={80} value={form.faq_label} onChange={event=>set('faq_label',event.target.value)} className={control}/></FormField>
            <FormField label="Teks tautan Kontak"><input required maxLength={80} value={form.contact_label} onChange={event=>set('contact_label',event.target.value)} className={control}/></FormField>
          </div>
          <FormField label="Teks copyright" hint="Gunakan {year} untuk tahun otomatis. Contoh: © {year} Meow Eyes. Kosongkan untuk menyembunyikan copyright."><textarea rows={2} maxLength={500} value={form.copyright} onChange={event=>set('copyright',event.target.value)} className={control}/></FormField>
        </fieldset>
        <p className="text-xs text-meow-gray">Tautan Eksplorasi dapat diatur di <Link to="/admin/menus" className="underline">Manage Menu</Link>. Tautan halaman Bantuan mengikuti halaman yang dipublikasikan di <Link to="/admin/pages" className="underline">CMS Pages</Link>.</p>
        {canEdit?<button type="submit" disabled={saving} className="btn-primary" data-testid="save-footer">{saving?'Menyimpan…':'Simpan Footer'}</button>:<p className="text-sm text-meow-gray">Akses Anda hanya untuk melihat pengaturan footer.</p>}
      </form>
      <section aria-label="Pratinjau footer" className="space-y-3"><h2 className="font-bold text-lg">Pratinjau Footer</h2>
        <div className="rounded-3xl bg-meow-midnight p-6 text-white" data-testid="footer-preview">
          <div className="grid gap-6 sm:grid-cols-2"><div className="min-w-0"><p className="text-2xl font-black break-words">{form.brand_name}</p><p className="mt-3 text-sm text-white/70 whitespace-pre-line break-words">{form.description}</p></div><div className="grid grid-cols-2 gap-4 text-sm"><div className="min-w-0 break-words"><p className="font-bold text-meow-amber">{form.help_heading}</p><p className="mt-3 text-white/70">{form.faq_label}</p><p className="mt-2 text-white/70">{form.contact_label}</p></div><p className="font-bold text-meow-amber break-words">{form.explore_heading}</p></div></div>
          {form.copyright&&<p className="mt-8 text-center text-xs text-white/50 whitespace-pre-line break-words">{footerCopyright(form.copyright)}</p>}
        </div>
      </section>
    </>}
  </div>;
}
