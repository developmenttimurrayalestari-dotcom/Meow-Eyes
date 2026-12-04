import React from 'react';
import FormField from './FormField';

export default function ProductLensPrices({categories,form,onChange}) {
  const rows=form.lens_type_prices||[];
  const update=(kind,values)=>onChange({...form,lens_type_prices:[...rows.filter(row=>row.lens_type_id!==kind.id),{lens_type_id:kind.id,price:'',discount_price:null,is_active:true,...rows.find(row=>row.lens_type_id===kind.id),...values}],category_ids:[...new Set([...(form.category_ids||[]),kind.id])]});
  return <fieldset className="border rounded-2xl p-4 space-y-3"><legend className="px-2 font-bold">Harga Produk per Jenis Lensa</legend>
    <p className="text-xs text-meow-gray">Semua harga normal dan diskon diatur per Jenis Lensa dan sudah mencakup produk beserta lensanya. Produk aktif wajib memiliki minimal satu pilihan harga. Gunakan Frame Only / Tanpa Lensa untuk produk tanpa lensa, termasuk aksesori dan Add On. Tinting hanya mengidentifikasi warna lensa.</p>
    {categories.filter(kind=>kind.group_type==='lens_type'&&(kind.is_active||rows.some(row=>row.lens_type_id===kind.id))).map(kind=>{const row=rows.find(row=>row.lens_type_id===kind.id);return <div key={kind.id} className="border rounded-xl p-3 space-y-2">
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={Boolean(row?.is_active)} disabled={!kind.is_active} onChange={e=>update(kind,{is_active:e.target.checked})}/>{kind.name}</label>
      {row?.is_active&&<div className="grid sm:grid-cols-2 gap-3"><FormField label={`Harga normal ${kind.name}`}><input type="number" min="0" step="0.01" required value={row.price} onChange={e=>update(kind,{price:e.target.value})} className="w-full border rounded-xl p-2"/></FormField>
        <FormField label={`Harga diskon ${kind.name} (opsional)`}><input type="number" min="0" max={row.price} step="0.01" value={row.discount_price??''} onChange={e=>update(kind,{discount_price:e.target.value===''?null:e.target.value})} className="w-full border rounded-xl p-2"/></FormField></div>}
    </div>;})}
  </fieldset>;
}
