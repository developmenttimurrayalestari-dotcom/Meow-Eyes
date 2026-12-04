import React,{useEffect,useState} from 'react';
import {AdminModalBackdrop} from './AdminDialog';
import FormField from './FormField';
import ImagePicker from './ImagePicker';
import {api,apiError} from '../lib/api';

export default function AdminCreateReview({onClose,onSaved}) {
  const [q,setQ]=useState(''),[products,setProducts]=useState([]),[loading,setLoading]=useState(false);
  const [form,setForm]=useState({product_id:'',user_name:'',rating:5,body:'',status:'approved',images:[],created_at:''});
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  useEffect(()=>{const controller=new AbortController();const timer=setTimeout(()=>{setLoading(true);api.get('/admin/products',{params:{q,limit:20},signal:controller.signal})
    .then(({data})=>{if(!controller.signal.aborted)setProducts(data.products||data.items||[]);}).catch(err=>{if(!controller.signal.aborted)setError(apiError(err));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});},250);
    return()=>{clearTimeout(timer);controller.abort();};},[q]);
  const submit=async event=>{event.preventDefault();if(saving)return;setError('');setSaving(true);try{
    await api.post('/admin/reviews',{...form,created_at:form.created_at?new Date(form.created_at).toISOString():null,images:form.images.filter(Boolean)});onSaved();
  }catch(err){setError(apiError(err));}finally{setSaving(false);}};
  return <AdminModalBackdrop className="fixed inset-0 z-50 bg-black/60 p-4 grid place-items-center"><form role="dialog" aria-modal="true" aria-labelledby="manual-review-title" onSubmit={submit} className="bg-white rounded-3xl p-6 w-full max-w-lg max-h-[90dvh] overflow-y-auto space-y-4">
    <h2 id="manual-review-title" className="text-xl font-bold">Tambah Review</h2><p className="text-xs text-meow-gray">Review ini ditandai “Ditambahkan toko” dan tidak ditandai sebagai pembelian terverifikasi.</p>
    <FormField label="Cari produk"><input value={q} onChange={e=>setQ(e.target.value)} className="w-full border p-2 rounded-xl" placeholder="Nama atau SKU produk"/></FormField>
    <FormField label="Produk"><select required value={form.product_id} onChange={e=>setForm({...form,product_id:e.target.value})} className="w-full border p-2 rounded-xl"><option value="">{loading?'Memuat…':'Pilih produk'}</option>{products.map(product=><option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</select></FormField>
    <FormField label="Nama reviewer"><input required maxLength={255} value={form.user_name} onChange={e=>setForm({...form,user_name:e.target.value})} className="w-full border p-2 rounded-xl"/></FormField>
    <FormField label="Rating (1–5 bintang)"><select value={form.rating} onChange={e=>setForm({...form,rating:Number(e.target.value)})} className="w-full border p-2 rounded-xl">{[5,4,3,2,1].map(value=><option key={value} value={value}>{value} bintang</option>)}</select></FormField>
    <FormField label="Isi review"><textarea required maxLength={10000} rows={4} value={form.body} onChange={e=>setForm({...form,body:e.target.value})} className="w-full border p-2 rounded-xl"/></FormField>
    <FormField label="Tanggal review (opsional)" hint="Kosongkan untuk memakai waktu saat ini."><input type="datetime-local" value={form.created_at} onChange={e=>setForm({...form,created_at:e.target.value})} className="w-full border p-2 rounded-xl"/></FormField>
    <FormField label="Status publikasi"><select value={form.status} onChange={e=>setForm({...form,status:e.target.value})} className="w-full border p-2 rounded-xl"><option value="approved">Published / Aktif</option><option value="pending">Menunggu moderasi</option><option value="hidden">Disembunyikan</option></select></FormField>
    {form.images.map((url,index)=><div key={index}><ImagePicker label={`Foto review ${index+1}`} value={url} onChange={value=>setForm({...form,images:form.images.map((entry,i)=>i===index?value:entry)})}/><button type="button" onClick={()=>setForm({...form,images:form.images.filter((_,i)=>i!==index)})} className="underline text-sm">Hapus foto {index+1}</button></div>)}
    {form.images.length<10&&<button type="button" onClick={()=>setForm({...form,images:[...form.images,'']})} className="underline text-sm">Tambah Foto Review</button>}
    {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}
    <div className="flex gap-3"><button type="button" disabled={saving} onClick={onClose} className="btn-secondary flex-1">Batalkan</button><button disabled={saving} className="btn-primary flex-1">{saving?'Menyimpan…':'Simpan Review'}</button></div>
  </form></AdminModalBackdrop>;
}
