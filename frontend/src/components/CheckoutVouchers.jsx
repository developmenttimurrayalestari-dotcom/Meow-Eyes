import React,{useEffect,useState} from 'react';
import {api,apiError,formatIDR} from '../lib/api';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './ui/dialog';
import {voucherLimitText} from '../lib/vouchers';

export const voucherKind=row=>row.discount_type==='free_shipping'?'free_shipping':row.voucher_type||'discount';
const names={discount:'Diskon',cashback:'Cashback Poin',free_shipping:'Gratis Ongkir'};
export default function CheckoutVouchers({selectedIds,selected,onChange,disabled=false}) {
  const [rows,setRows]=useState([]),[draft,setDraft]=useState(''),[open,setOpen]=useState(false);
  const [loading,setLoading]=useState(false),[error,setError]=useState('');
  const key=JSON.stringify(selectedIds);
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');
    api.post('/checkout/vouchers',{selected_item_ids:JSON.parse(key)},{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setRows(data.vouchers||[]);})
      .catch(err=>{if(!controller.signal.aborted)setError(apiError(err,'Daftar voucher belum dapat dimuat.'));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();},[key]);
  const apply=row=>{setError('');if(disabled)return;if(!row.eligible){setError(row.eligibility_reason);return;}
    if(selected.some(item=>voucherKind(item)===voucherKind(row))){setError(`Hanya satu voucher ${names[voucherKind(row)]}. Hapus voucher sejenis yang sudah dipakai terlebih dahulu.`);return;}
    onChange([...selected,row]);setDraft('');setOpen(false);};
  const manual=async()=>{if(disabled||loading||!draft.trim())return;setLoading(true);setError('');try{
    const{data}=await api.post('/checkout/vouchers',{selected_item_ids:selectedIds,code:draft.trim()});
    const row=data.vouchers?.find(row=>row.code.toUpperCase()===draft.trim().toUpperCase());
    if(!row){setError('Voucher tidak ditemukan atau tidak tersedia untuk akun ini.');return;}apply(row);
  }catch(err){setError(apiError(err,'Kode voucher belum dapat diperiksa.'));}finally{setLoading(false);}};
  const count=disabled?0:rows.filter(row=>row.eligible).length;
  return <div className="space-y-3">
    <label className="block text-xs font-bold">Kode voucher<div className="flex gap-2 mt-1"><input value={draft} disabled={disabled} maxLength={128} onChange={e=>setDraft(e.target.value.toUpperCase())} placeholder="Masukkan kode voucher" className="min-w-0 flex-1 p-3 rounded-xl border bg-meow-bg" data-testid="voucher-input"/><button type="button" disabled={disabled||loading} onClick={manual} className="btn-secondary text-xs px-4">Terapkan</button></div></label>
    <div className="flex justify-between items-center text-sm"><p role="status">{loading?'Memeriksa voucher…':`${count} voucher tersedia`}</p><button type="button" disabled={disabled||loading} onClick={()=>setOpen(true)} className="font-bold text-meow-salmon underline">Pilih Voucher</button></div>
    <p className="text-xs text-meow-gray">Bisa memakai satu voucher Diskon, satu Cashback, dan satu Gratis Ongkir sekaligus. Cashback berupa poin untuk pembelian berikutnya.</p>
    {selected.map(row=><div key={row.code} className="flex justify-between gap-3 rounded-xl border p-3 text-sm"><p>{names[voucherKind(row)]}: <b>{row.code}</b></p><button type="button" disabled={disabled} className="underline" aria-label={`Hapus voucher ${row.code}`} onClick={()=>onChange(selected.filter(item=>item.code!==row.code))}>Hapus</button></div>)}
    {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85dvh] overflow-y-auto rounded-2xl"><DialogTitle>Pilih Voucher</DialogTitle><DialogDescription>Maksimal satu voucher per jenis. Persyaratan diperiksa kembali saat membuat pesanan.</DialogDescription>
      {rows.map(row=><article key={row.id} className={`border p-4 rounded-xl space-y-2 ${row.eligible?'':'bg-gray-100 text-gray-500'}`}><h3 className="font-bold">{row.code} · {names[voucherKind(row)]}</h3><p className="text-sm">{row.name}</p><p className="text-sm">{voucherKind(row)==='free_shipping'?'Gratis ongkir':`${voucherKind(row)==='cashback'?'Cashback':'Potongan'} ${row.discount_type==='percent'?`${row.discount_value}%`:formatIDR(row.discount_value)}`}</p><p className="text-xs">Minimum belanja {formatIDR(row.min_purchase)} · Berlaku hingga {new Date(row.end_at).toLocaleDateString('id-ID')}</p>
        <p className="text-xs font-semibold">{voucherLimitText(row)}</p>
        {!row.eligible&&<p className="text-xs">{row.eligibility_reason}</p>}
        <button type="button" className="btn-secondary text-sm disabled:opacity-40" disabled={!row.eligible||disabled||selected.some(item=>voucherKind(item)===voucherKind(row))} onClick={()=>apply(row)}>{selected.some(item=>voucherKind(item)===voucherKind(row))?'Jenis ini sudah dipakai':'Pakai Voucher'}</button>
      </article>)}{!rows.length&&<p>Belum ada voucher aktif.</p>}
      <button type="button" className="btn-secondary" onClick={()=>setOpen(false)}>Tutup</button>
    </DialogContent></Dialog>
  </div>;
}
