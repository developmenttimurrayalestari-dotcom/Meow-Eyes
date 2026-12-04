import React, { useEffect, useState, useRef } from 'react';
import { api, apiError, formatIDR } from '../lib/api';
import FormField from './FormField';
import PrescriptionPhotoInput from './PrescriptionPhotoInput';
import PrescriptionDetails from './PrescriptionDetails';
import { profilePrescriptionValues } from './PrescriptionForm';
import { TintingPicker } from './CheckoutTinting';

export const emptyOptical = () => ({lens_index_id:'',lens_type_id:'',lens_type:'',prescription:{notes:''},file:null,tinting:null,replace_lens_product:false});
export const hasOpticalPrescription = value => Boolean(value.file ||
  ['od_sph','os_sph','od_cyl','os_cyl','od_axis','os_axis','od_add','os_add','pd','pd_total','pd_right','pd_left','notes','attachment_upload_id']
    .some(key=>{const entry=value.prescription?.[key];return entry!=null && entry!=='' && (typeof entry!=='string'||Boolean(entry.trim()));}));
const labels={clear:'Clear',uv420:'UV420',photochromic:'Photochromic','uv420-photochromic':'UV420 + Photochromic'};
const control='w-full rounded-xl border border-meow-midnight/10 bg-white px-3 py-2.5 text-sm';

export default function ProductOpticalOptions({product,quantity,value,onChange,disabled,onBusyChange,validationErrors={}}) {
  const chosenPrice=(product.lens_type_prices||[]).find(row=>row.lens_type_id===value.lens_type_id);
  const isPackage=product.product_type==='package'&&!chosenPrice?.frame_only;
  const lensErrorId=`product-lens-error-${product.id}`,prescriptionErrorId=`product-prescription-error-${product.id}`;
  const [options,setOptions]=useState(null),[error,setError]=useState(''),[type,setType]=useState('');
  const [colors,setColors]=useState(null),[loadingColors,setLoadingColors]=useState(false),[colorError,setColorError]=useState('');
  const [profileError,setProfileError]=useState(''),[profileLoading,setProfileLoading]=useState(false);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{
    const controller=new AbortController();setOptions(null);setError('');setType('');
    api.get(`/products/${product.id}/optical-options`,{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setOptions(data);})
      .catch(err=>{if(!controller.signal.aborted)setError(apiError(err,'Pilihan lensa belum dapat dimuat.'));});
    return()=>controller.abort();
  },[product.id]);
  const groups=[];
  for(const index of options?.items || []) {
    const types=(index.lens_types || []).filter(kind=>kind.is_active!==false && kind.code);
    for(const kind of types){const key=kind.code || kind.id;let group=groups.find(group=>group.key===key);if(!group){group={key,id:kind.id,enable_tinting:kind.enable_tinting,name:labels[key] || kind.name,items:[]};groups.push(group);}group.items.push(index);}
  }
  const prices=options?.lens_type_prices||[];
  if(prices.length){const allowed=new Set(prices.map(row=>row.lens_type_id));for(let i=groups.length-1;i>=0;i--)if(!allowed.has(groups[i].id))groups.splice(i,1);for(const row of prices){let group=groups.find(group=>group.id===row.lens_type_id);if(!group){group={key:row.code,id:row.lens_type_id,name:row.name,items:[]};groups.push(group);}Object.assign(group,row);}}
  const inferred=groups.find(group=>group.items.some(index=>index.id===value.lens_index_id))?.key || '';
  const activeType=type || prices.find(row=>row.lens_type_id===value.lens_type_id)?.code || inferred;
  const activeGroup=groups.find(group=>group.key===activeType);
  const showTinting=Boolean(activeGroup&&!activeGroup.frame_only&&activeGroup.enable_tinting!==false);
  useEffect(()=>{if(options&&!showTinting&&value.tinting)onChange({...value,tinting:null});},[options,showTinting,value,onChange]);
  const selected=(options?.items || []).find(index=>index.id===value.lens_index_id);
  const useProfile=async()=>{
    if(disabled||profileLoading)return;setProfileLoading(true);setProfileError('');onBusyChange?.(true);
    try{const{data}=await api.get('/customer/profile');if(!alive.current)return;if(!data.profile?.prescription?.id)throw new Error('missing');
      onChange({...value,prescription:profilePrescriptionValues(data.profile.prescription),file:null});
    }catch(err){if(alive.current)setProfileError(apiError(err,'Resep profil belum tersedia. Anda bisa menambahkan catatan atau foto.'));}
    finally{if(alive.current){setProfileLoading(false);onBusyChange?.(false);}}
  };
  const loadColors=async()=>{if(loadingColors)return;setLoadingColors(true);setColorError('');try{const{data}=await api.get('/tinting');setColors(data.items||[]);}catch(err){setColorError(apiError(err,'Warna tinting belum dapat dimuat.'));}finally{setLoadingColors(false);}};
  return <div className="space-y-4" data-testid="product-optical-options">
    <section className="rounded-3xl border bg-meow-amber/10 p-4 space-y-4">
      <div><h2 className="font-bold text-lg">Lensa & Resep per Item ({isPackage?'Wajib':'Opsional'})</h2><p className="mt-1 text-xs text-meow-gray">{isPackage?'Untuk produk Paket, pilih jenis dan indeks lensa, lalu isi resep sebelum melanjutkan pembelian.':'Pilih jenis lensa dahulu, kemudian indeksnya. Frame boleh dibeli tanpa lensa.'} Satu konfigurasi berlaku untuk seluruh jumlah produk pada baris ini.</p></div>
      {['frame','package'].includes(product.product_type) && <>
        <FormField label={isPackage?'Jenis lensa':'Jenis lensa (opsional)'}><select value={activeType} required={isPackage||prices.length>0} aria-invalid={validationErrors.lens?true:undefined} aria-describedby={validationErrors.lens?lensErrorId:undefined} disabled={disabled||profileLoading||!options} className={control} data-testid="product-lens-type"
          onChange={event=>{setType(event.target.value);const group=groups.find(group=>group.key===event.target.value);onChange({...value,lens_type:event.target.value,lens_type_id:prices.length?(group?.id||''):'',lens_index_id:'',tinting:null,replace_lens_product:true});}}>
          <option value="">{!options?'Memuat jenis lensa…':value.lens_index_id&&!inferred?'Pilihan lensa lama — pilih jenis untuk mengganti':isPackage?'Pilih jenis lensa':'Tanpa lensa / beli frame saja'}</option>
          {groups.map(group=><option key={group.key} value={group.key}>{group.name}</option>)}
        </select></FormField>
        {activeGroup && !activeGroup.frame_only && <FormField label="Indeks lensa"><select value={value.lens_index_id} required={isPackage} aria-invalid={validationErrors.lens?true:undefined} aria-describedby={validationErrors.lens?lensErrorId:undefined} disabled={disabled||profileLoading} className={control} data-testid="product-lens-index"
          onChange={event=>{setType(activeType);onChange({...value,lens_type:activeType,lens_index_id:event.target.value,replace_lens_product:true});}}>
          <option value="">Pilih indeks lensa</option>
          {activeGroup.items.map(index=><option key={index.id} value={index.id}>{`Indeks ${index.index_value} — ${prices.length||product.product_type==='package'?'Termasuk harga produk':formatIDR(index.additional_price)}`}</option>)}
        </select></FormField>}
        {activeType&&!activeGroup?.frame_only&&!value.lens_index_id&&<p className="text-xs text-amber-700">Pilih indeks sebelum menambahkan produk ke keranjang.</p>}
        {selected&&<p className="text-xs font-semibold">Lensa dipilih: Indeks {selected.index_value} · {prices.length||product.product_type==='package'?'Termasuk harga produk':`+${formatIDR(selected.additional_price)} / produk`}</p>}
        {value.lens_index_id&&options&&!selected&&<p className="text-xs text-amber-700">Pilihan lensa sebelumnya tersimpan. Pilih jenis dan indeks baru untuk menggantinya, atau hapus pilihan lensa.</p>}
        {!prices.length&&product.product_type==='frame'&&value.lens_index_id&&<button type="button" disabled={disabled||profileLoading} className="underline text-xs" onClick={()=>{setType('');onChange({...value,lens_type:'',lens_index_id:'',replace_lens_product:true});}}>Tanpa lensa / beli frame saja</button>}
        {options&&!groups.length&&<p className="text-xs text-meow-gray">{isPackage?'Pilihan lensa paket belum tersedia. Hubungi toko agar pilihan lensa diaktifkan sebelum membeli paket.':'Pilihan kombinasi lensa belum tersedia untuk produk ini. Anda tetap dapat melanjutkan tanpa pilihan tambahan.'}</p>}
        {product.product_type==='package'&&<p className="text-xs text-meow-gray">Pilihan lensa mengikuti Jenis Lensa paket. Harga lensa sudah termasuk paket; tinting tetap dihitung terpisah.</p>}
        {error&&<p role="alert" className="text-xs text-red-600">{error}</p>}
        {validationErrors.lens&&<p id={lensErrorId} role="alert" className="text-xs text-red-600">{validationErrors.lens}</p>}
      </>}
      <fieldset className="min-w-0 space-y-3" tabIndex={-1} aria-invalid={validationErrors.prescription?true:undefined} aria-describedby={validationErrors.prescription?prescriptionErrorId:undefined}>
      <legend className="mb-2 text-sm font-bold">Resep {isPackage?'(wajib untuk Paket)':'(opsional)'}</legend>
      {isPackage&&<p className="text-xs text-meow-gray">Cukup isi salah satu: gunakan resep dari Profil, upload foto resep, atau tuliskan ukuran resep pada catatan.</p>}
      {validationErrors.prescription&&<p id={prescriptionErrorId} role="alert" className="text-xs text-red-600">{validationErrors.prescription}</p>}
      <button type="button" disabled={disabled||profileLoading} onClick={useProfile} className="btn-secondary text-xs">{profileLoading?'Memuat resep…':'Gunakan resep dari Profil'}</button>
      {profileError&&<p role="alert" className="text-xs text-red-600">{profileError}</p>}
      <FormField label="Catatan resep (opsional)"><textarea rows={3} maxLength={10000} value={value.prescription?.notes || ''} disabled={disabled||profileLoading} className={control} onChange={event=>onChange({...value,prescription:{...value.prescription,notes:event.target.value}})}/></FormField>
      {(value.prescription?.attachment_upload_id || Object.entries(value.prescription || {}).some(([key,v])=>key!=='notes'&&key!=='attachment_upload_id'&&v!==''&&v!=null)) && <div className="rounded-xl bg-white p-3 space-y-2"><PrescriptionDetails prescription={value.prescription}/>
        {value.prescription.attachment_upload_id&&<button type="button" disabled={disabled||profileLoading} className="underline text-xs" onClick={()=>onChange({...value,prescription:{...value.prescription,attachment_upload_id:null}})}>Hapus foto tersimpan</button>}
        <button type="button" disabled={disabled||profileLoading} className="block underline text-xs" onClick={()=>onChange({...value,prescription:{notes:value.prescription.notes,attachment_upload_id:value.prescription.attachment_upload_id}})}>Gunakan catatan/foto saja (hapus ukuran)</button>
      </div>}
      <PrescriptionPhotoInput file={value.file} disabled={disabled||profileLoading} onChange={file=>onChange({...value,file,prescription:{...value.prescription,attachment_upload_id:null}})}/>
      </fieldset>
      <p className="text-xs text-meow-gray">Pilihan, catatan, dan foto disimpan bersama produk saat Tambah ke Keranjang / Beli Sekarang.</p>
    </section>
    {showTinting&&<section className="rounded-3xl border bg-white p-4 space-y-3"><h2 className="font-bold text-lg">Tinting Lensa (Opsional)</h2>
      <p className="text-xs text-meow-gray">Warna merupakan ilustrasi. Biaya tinting per produk dihitung terpisah dari harga lensa.</p>
      <TintingPicker item={{id:product.id,product,quantity,tinting:value.tinting}} colors={colors} loading={loadingColors} load={loadColors} loadError={colorError} disabled={disabled||profileLoading} onSelect={tinting=>onChange({...value,tinting})}/>
    </section>}
  </div>;
}
