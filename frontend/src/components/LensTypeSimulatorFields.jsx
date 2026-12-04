import React,{useState} from 'react';
import {api,apiError} from '../lib/api';
import FormField from './FormField';

export default function LensTypeSimulatorFields({value,onChange,disabled}) {
  const [skus,setSkus]=useState(null),[query,setQuery]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const selected=skus?.find(sku=>sku.id===value.simulator_sku_id);
  const load=async()=>{setLoading(true);setError('');try{const{data}=await api.get('/admin/lens-simulator/catalog');setSkus(data.skus||[]);}catch(err){setError(apiError(err,'Katalog simulator belum dapat dimuat.'));}finally{setLoading(false);}};
  const choices=(skus||[]).filter(sku=>sku.active!==false&&(`${sku.code} ${sku.name}`.toLowerCase().includes(query.toLowerCase())||sku.id===value.simulator_sku_id));
  return <fieldset className="border rounded-xl p-3 space-y-3 min-w-0"><legend className="text-sm font-bold px-1">Preview 3D · Master SKU Simulator</legend>
    <p className="text-xs text-meow-gray">Pemetaan ini berlaku untuk semua produk yang memakai Jenis Lensa ini. SKU, nama bahan, dan indeks hanya ditampilkan di admin; tidak memengaruhi harga jual.</p>
    <button type="button" disabled={disabled||loading} onClick={load} className="underline text-sm">{loading?'Memuat…':'Muat Master SKU Simulator'}</button>
    {error&&<p role="alert" className="text-xs text-red-700">{error}</p>}
    {skus&&<FormField label="Cari SKU simulator"><input value={query} onChange={e=>setQuery(e.target.value)} disabled={disabled} className="w-full border rounded-xl p-2 text-sm"/></FormField>}
    <FormField label="Master SKU simulator (opsional)"><select value={value.simulator_sku_id||''} disabled={disabled||loading} onChange={e=>onChange({...value,simulator_sku_id:e.target.value||null,simulator_index:null})} className="w-full border rounded-xl p-2 text-sm">
      <option value="">Tanpa pemetaan</option>{value.simulator_sku_id&&!selected&&<option value={value.simulator_sku_id}>SKU tersimpan · muat katalog untuk melihat nama</option>}
      {choices.map(sku=><option key={sku.id} value={sku.id}>{`${sku.code} · ${sku.name}`}</option>)}
    </select></FormField>
    {value.simulator_sku_id&&<><FormField label="Indeks bahan untuk preview"><select required value={value.simulator_index||''} disabled={disabled} onChange={e=>onChange({...value,simulator_index:e.target.value||null})} className="w-full border rounded-xl p-2 text-sm"><option value="">Pilih indeks simulator</option>{!selected&&value.simulator_index&&<option value={value.simulator_index}>{value.simulator_index}</option>}{selected?.indices.map(index=><option key={index} value={index}>{index}</option>)}</select></FormField>
      <FormField label="Desain perhitungan preview"><select value={value.simulation_design||'single_vision'} disabled={disabled} onChange={e=>onChange({...value,simulation_design:e.target.value})} className="w-full border rounded-xl p-2 text-sm"><option value="single_vision">Single Vision · mengikuti resep tersimpan</option><option value="illustration">Ilustrasi desain khusus</option></select></FormField></>}
  </fieldset>;
}
