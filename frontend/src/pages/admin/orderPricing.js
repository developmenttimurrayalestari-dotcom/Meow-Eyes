// Read purchase snapshots only. Never look up today's product or lens prices.
const cents=value=>value==null||value===''||!Number.isFinite(Number(value))?null:Math.round(Number(value)*100);
const sum=rows=>rows.reduce((total,row)=>total+row.amount,0);

export function itemPriceRows(item){
  const components=item.components||[];
  if(components.filter(component=>component.component_type==='primary').length!==1)return null;
  const rows=[];
  for(const component of components){
    const unit=cents(component.unit_price),amount=cents(component.subtotal),quantity=Number(component.quantity);
    const surcharge=cents(component.index_surcharge??0);
    if(unit==null||unit<0||amount!==unit*quantity||!Number.isInteger(quantity)||quantity<=0||surcharge==null||surcharge<0||surcharge>unit)return null;
    const base={id:component.id,name:component.product_name,sku:component.sku,variant:component.variant_label,quantity};
    if(component.component_type==='primary'){
      rows.push({...base,kind:'product',label:'Produk utama',unit:unit-surcharge,amount:(unit-surcharge)*quantity});
      if(component.lens_index_id||component.lens_index_name||surcharge>0)
        rows.push({...base,id:`${component.id}-lens`,kind:'lens',label:'Lensa',name:component.lens_index_name||'Pilihan lensa',sku:null,variant:null,unit:surcharge,amount:surcharge*quantity});
    }else if(component.component_type==='lens'){
      rows.push({...base,kind:'lens',label:'Lensa',name:[component.product_name,component.lens_index_name].filter(Boolean).join(' · '),unit,amount});
    }else if(component.component_type==='add_on'){
      rows.push({...base,kind:'addon',label:'Add On',unit,amount});
    }else return null;
  }
  if(item.tinting){
    const unit=cents(item.tinting.additional_price),quantity=Number(item.quantity);
    if(unit==null||unit<0||!Number.isInteger(quantity)||quantity<=0)return null;
    rows.push({id:`${item.id}-tinting`,kind:'tinting',label:'Tinting',name:[item.tinting.code,item.tinting.name].filter(Boolean).join(' · '),unit,quantity,amount:unit*quantity});
  }
  if(sum(rows)!==cents(item.subtotal))return null;
  return rows;
}

export function orderPriceTotals(order){
  if(!order.items?.length)return null;
  const groups=order.items.map(itemPriceRows);
  if(groups.some(rows=>rows===null))return null;
  const rows=groups.flat();
  if(sum(rows)!==cents(order.subtotal))return null;
  return Object.fromEntries(['product','lens','addon','tinting'].map(kind=>[kind,sum(rows.filter(row=>row.kind===kind))/100]));
}
