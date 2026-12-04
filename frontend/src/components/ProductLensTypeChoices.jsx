import React from 'react';

export const productLensChoices = product => product.lens_type_options || product.lens_type_prices || [];
export default function ProductLensTypeChoices({product,value,onChange,disabled,error,choiceRef}) {
  const choices=productLensChoices(product);
  if(!choices.length&&!product.lens_type_selection_required)return null;
  const required=product.lens_type_selection_required??Boolean(product.product_type==='package'||product.lens_type_prices?.length);
  const choose=id=>{if(id!==value.lens_type_id)onChange({...value,lens_type_id:id,tinting:null});};
  return <fieldset ref={choiceRef} className="space-y-2" aria-describedby={error?'product-lens-type-error':undefined} data-testid="product-lens-type-choices">
    <legend className="text-sm font-bold mb-2">Pilih Jenis Lensa{required?' *':':'}</legend>
    <div className="flex flex-wrap gap-2">
      {!required&&!choices.some(kind=>kind.frame_only)&&<label className={`cursor-pointer border-2 rounded-full px-4 py-2 text-xs font-semibold ${!value.lens_type_id?'border-meow-salmon bg-meow-salmon/10 text-meow-salmon':'border-meow-midnight/10'}`}>
        <input type="radio" name={`lens-kind-${product.id}`} className="sr-only" checked={!value.lens_type_id} disabled={disabled} onChange={()=>choose('')}/>Frame saja
      </label>}
      {choices.filter(kind=>kind.is_active!==false).map(kind=><label key={kind.lens_type_id} className={`cursor-pointer border-2 rounded-full px-4 py-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-meow-salmon/50 ${value.lens_type_id===kind.lens_type_id?'border-meow-salmon bg-meow-salmon/10 text-meow-salmon':'border-meow-midnight/10 hover:border-meow-salmon/40'} ${disabled?'opacity-50 cursor-default':''}`}>
        <input type="radio" name={`lens-kind-${product.id}`} className="sr-only" required={required} checked={value.lens_type_id===kind.lens_type_id} disabled={disabled} onChange={()=>choose(kind.lens_type_id)} data-testid={`product-lens-type-${kind.code}`}/>{kind.name}
      </label>)}
    </div>
    {required&&!choices.length&&<p className="text-xs text-amber-800">Pilihan Jenis Lensa belum tersedia. Hubungi toko.</p>}
    {error&&<p id="product-lens-type-error" role="alert" className="text-xs text-red-600">{error}</p>}
  </fieldset>;
}
