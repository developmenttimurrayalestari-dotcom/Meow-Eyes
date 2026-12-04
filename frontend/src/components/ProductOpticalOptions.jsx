import React, { useEffect, useState, useRef } from 'react';
import { api, apiError } from '../lib/api';
import FormField from './FormField';
import {productLensChoices} from './ProductLensTypeChoices';
import PrescriptionPhotoInput from './PrescriptionPhotoInput';
import PrescriptionDetails from './PrescriptionDetails';
import { profilePrescriptionValues } from './PrescriptionForm';
import { TintingPicker } from './CheckoutTinting';

export const emptyOptical = () => ({lens_type_id:'',prescription:{notes:''},file:null,tinting:null});
export const hasOpticalPrescription = value => Boolean(value.file ||
  ['od_sph','os_sph','od_cyl','os_cyl','od_axis','os_axis','od_add','os_add','pd','pd_total','pd_right','pd_left','notes','attachment_upload_id']
    .some(key=>{const entry=value.prescription?.[key];return entry!=null && entry!=='' && (typeof entry!=='string'||Boolean(entry.trim()));}));
const control='w-full rounded-xl border border-meow-midnight/10 bg-white px-3 py-2.5 text-sm';

export default function ProductOpticalOptions({product,quantity,value,onChange,disabled,onBusyChange,validationErrors={}}) {
  const chosenPrice=productLensChoices(product).find(row=>row.lens_type_id===value.lens_type_id);
  const isPackage=product.product_type==='package'&&!chosenPrice?.frame_only;
  const prescriptionErrorId=`product-prescription-error-${product.id}`;
  const [colors,setColors]=useState(null),[loadingColors,setLoadingColors]=useState(false),[colorError,setColorError]=useState('');
  const [profileError,setProfileError]=useState(''),[profileLoading,setProfileLoading]=useState(false);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const showTinting=Boolean(chosenPrice?.enable_tinting&&!chosenPrice.frame_only);
  useEffect(()=>{if(!showTinting&&value.tinting)onChange({...value,tinting:null});},[showTinting,value,onChange]);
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
      <div><h2 className="font-bold text-lg">Resep per Item ({isPackage?'Wajib':'Opsional'})</h2><p className="mt-1 text-xs text-meow-gray">{isPackage?'Lengkapi resep untuk paket dengan lensa.':'Resep boleh dikosongkan jika membeli frame saja.'} Satu resep berlaku untuk seluruh jumlah produk pada baris ini.</p></div>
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
      <p className="text-xs text-meow-gray">Pilih warna untuk mengidentifikasi tinting lensa yang diinginkan. Warna pada layar merupakan ilustrasi.</p>
      <TintingPicker item={{id:product.id,product,quantity,tinting:value.tinting}} colors={colors} loading={loadingColors} load={loadColors} loadError={colorError} disabled={disabled||profileLoading} onSelect={tinting=>onChange({...value,tinting})}/>
    </section>}
  </div>;
}
