import React from 'react';
import {Download, Glasses} from 'lucide-react';
import {toast} from 'sonner';
import {api, formatIDR, imageSrc} from '../../lib/api';
import {TintingDetails} from '../../components/TintingSwatch';
import {itemPriceRows, orderPriceTotals} from './orderPricing';

const labels={pending_payment:'Menunggu pembayaran',paid:'Sudah dibayar',processing:'Diproses',shipped:'Dikirim',completed:'Selesai',cancelled:'Dibatalkan',expired:'Kedaluwarsa',refunded:'Dikembalikan',pending:'Menunggu',cod_pending:'Menunggu pembayaran COD',failed:'Gagal',created:'Pengiriman dibuat',picked_up:'Diambil kurir',in_transit:'Dalam perjalanan',delivered:'Diterima',returned:'Dikembalikan ke toko'};
export const orderStatusLabel=value=>labels[value]||value||'—';
export const orderDate=value=>{
  if(!value)return '—';
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'—':date.toLocaleString('id-ID');
};
const filled=value=>value!=null&&value!=='';
function Row({label,value,testId,total=false}){
  return <div className={`flex justify-between gap-4 ${total?'border-t pt-3 mt-3 font-bold':''}`}><dt className={total?'':'text-meow-gray'}>{label}</dt><dd className={`text-right break-words ${total?'font-heading text-xl text-meow-salmon':'font-semibold'}`} data-testid={testId}>{value}</dd></div>;
}

function PrescriptionDetails({prescription}){
  if(!prescription)return <p className="text-xs text-meow-gray mt-3">Tanpa resep.</p>;
  const download=async()=>{
    try{
      const {data}=await api.get(`/prescriptions/uploads/${encodeURIComponent(prescription.attachment_upload_id)}`,{responseType:'blob'});
      const extension=data.type==='image/png'?'png':data.type==='image/webp'?'webp':'jpg';
      const url=URL.createObjectURL(data),anchor=document.createElement('a');
      anchor.href=url;anchor.download=`resep.${extension}`;document.body.appendChild(anchor);anchor.click();anchor.remove();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    }catch{toast.error('Lampiran resep belum dapat diunduh atau akses tidak diizinkan');}
  };
  const hasMeasurements=['od','os'].some(eye=>['sph','cyl','axis','add'].some(key=>filled(prescription[`${eye}_${key}`])));
  const pd=prescription.pd_total??prescription.pd;
  return <section className="bg-meow-bg rounded-xl p-3 mt-3 space-y-2 text-xs" aria-label="Resep pesanan">
    <h4 className="font-bold">Resep saat checkout</h4>
    {hasMeasurements&&<div className="overflow-x-auto"><table className="w-full text-left"><caption className="sr-only">Ukuran resep kacamata</caption><thead><tr>{['Mata','SPH','CYL','AXIS','ADD'].map(label=><th key={label} className="py-1 pr-2">{label}</th>)}</tr></thead><tbody>{[['od','Kanan (OD)'],['os','Kiri (OS)']].map(([eye,label])=><tr key={eye}><th className="font-medium py-1 pr-2">{label}</th>{['sph','cyl','axis','add'].map(key=><td key={key} className="pr-2">{filled(prescription[`${eye}_${key}`])?prescription[`${eye}_${key}`]:'—'}</td>)}</tr>)}</tbody></table></div>}
    {filled(pd)&&<p>PD total: {pd} mm</p>}
    {(filled(prescription.pd_right)||filled(prescription.pd_left))&&<p>PD per mata: Kanan {prescription.pd_right??'—'} / Kiri {prescription.pd_left??'—'} mm</p>}
    {prescription.notes&&<p className="whitespace-pre-wrap break-words"><strong>Catatan resep:</strong> {prescription.notes}</p>}
    {prescription.attachment_upload_id&&<button type="button" onClick={download} className="text-meow-salmon font-bold inline-flex items-center gap-1"><Download size={13}/> Unduh foto resep</button>}
    {!hasMeasurements&&!filled(pd)&&!filled(prescription.pd_right)&&!filled(prescription.pd_left)&&!prescription.notes&&!prescription.attachment_upload_id&&<p className="text-meow-gray">Tidak ada catatan atau foto resep.</p>}
  </section>;
}

export function OrderProducts({order}){
  return <section className="rounded-2xl border p-4 sm:p-5" aria-labelledby="admin-order-products-title">
    <h3 id="admin-order-products-title" className="font-heading font-bold text-lg">Produk Pilihan</h3>
    <p className="text-xs text-meow-gray mt-1">{order.items?.length||0} item · {(order.items||[]).reduce((total,item)=>total+Number(item.quantity||0),0)} produk utama</p>
    <ul className="divide-y">{(order.items||[]).map(item=>{
      const rows=itemPriceRows(item);
      return <li key={item.id} className="py-4" data-testid={`admin-order-item-${item.id}`}>
        <div className="flex items-start gap-3">
          {item.main_image?<img src={imageSrc(item.main_image)} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover"/>:<span className="h-16 w-16 shrink-0 rounded-xl bg-meow-bg grid place-items-center"><Glasses className="h-7 w-7 text-meow-gray"/></span>}
          <div className="min-w-0 flex-1 space-y-1"><p className="font-bold text-sm break-words">{item.product_name}</p>{item.sku&&<p className="text-xs text-meow-gray break-all">SKU: {item.sku}</p>}{item.variant_label&&<p className="text-xs text-meow-gray break-words">Varian: {item.variant_label}</p>}<p className="text-sm">{item.quantity} × {formatIDR(item.unit_price)}</p><p className="text-[11px] text-meow-gray">Harga satuan termasuk pilihan tambahan.</p></div>
          <strong className="text-sm whitespace-nowrap text-meow-salmon">{formatIDR(item.subtotal)}</strong>
        </div>
        {rows?<div className="overflow-x-auto mt-3"><table className="w-full text-xs text-left"><caption className="sr-only">Rincian harga {item.product_name}</caption><thead className="text-meow-gray"><tr><th className="py-2 pr-3">Rincian</th><th className="py-2 pr-3 text-right">Harga satuan</th><th className="py-2 px-2 text-right">Qty</th><th className="py-2 text-right">Subtotal</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-zinc-100"><td className="py-2 pr-3 min-w-[140px]"><span className="font-semibold">{row.label}</span><span className="block text-meow-gray break-words">{row.name}</span>{row.kind!=='product'&&row.variant&&<span className="block text-meow-gray">Varian: {row.variant}</span>}{row.kind!=='product'&&row.sku&&<span className="block text-meow-gray break-all">SKU: {row.sku}</span>}{row.kind==='lens'&&row.unit===0&&<span className="block text-meow-mint">Termasuk harga produk</span>}</td><td className="py-2 pr-3 text-right whitespace-nowrap">{formatIDR(row.unit/100)}</td><td className="py-2 px-2 text-right">{row.quantity}</td><td className="py-2 text-right whitespace-nowrap font-semibold">{formatIDR(row.amount/100)}</td></tr>)}</tbody></table></div>:<div className="mt-3 space-y-1 text-xs text-meow-gray">{(item.components||[]).map(component=><p key={component.id}>{component.component_type==='add_on'?'Add On: ':component.component_type==='lens'?'Lensa: ':''}{component.product_name}{component.lens_index_name?` · Lensa: ${component.lens_index_name}`:''}{component.variant_label?` · ${component.variant_label}`:''}</p>)}<p>Rincian harga per komponen tidak tersimpan lengkap pada pesanan ini.</p></div>}
        {item.lens_type_price&&<p className="text-xs text-meow-mint">Jenis Lensa: {item.lens_type_price.lens_type_name} · Harga normal {formatIDR(item.lens_type_price.price)}{item.lens_type_price.discount_price!=null?` · Harga diskon ${formatIDR(item.lens_type_price.discount_price)}`:''}</p>}
        <TintingDetails tinting={item.tinting}/>
        <PrescriptionDetails prescription={item.prescription}/>
      </li>;
    })}</ul>
  </section>;
}

export function OrderTotals({order}){
  const totals=orderPriceTotals(order);
  return <section className="rounded-2xl bg-meow-bg p-4 sm:p-5" aria-labelledby="admin-order-summary-title" data-testid="admin-order-summary">
    <h3 id="admin-order-summary-title" className="font-heading font-extrabold text-lg mb-4">Ringkasan Pesanan</h3>
    <dl className="space-y-2 text-sm">
      {totals&&<><Row label="Harga produk" value={formatIDR(totals.product)} testId="admin-order-product-subtotal"/><Row label="Tambahan lensa" value={formatIDR(totals.lens)} testId="admin-order-lens-subtotal"/>{totals.addon>0&&<Row label="Add On" value={formatIDR(totals.addon)} testId="admin-order-addon-subtotal"/>}{totals.tinting>0&&<Row label="Tinting" value={formatIDR(totals.tinting)} testId="admin-order-tinting-subtotal"/>}</>}
      <Row label="Subtotal" value={formatIDR(order.subtotal)} testId="admin-order-subtotal"/>
      {order.vouchers?.map(voucher=><Row key={voucher.voucher_id} label={`${voucher.voucher_type==='cashback'?'Cashback':voucher.voucher_type==='free_shipping'?'Gratis ongkir':'Diskon'} · ${voucher.code}`} value={voucher.voucher_type==='cashback'?`${voucher.cashback_points} poin${voucher.credited_at?' (diterima)':' setelah pesanan selesai'}`:formatIDR(voucher.discount_amount)}/>)}
      <Row label={<><span>Voucher</span>{order.voucher_code&&<span className="block text-xs break-all">{order.voucher_code}</span>}</>} value={`−${formatIDR(order.voucher_discount)}`}/>
      <Row label={`Poin (${Number(order.points_used||0).toLocaleString('id-ID')})`} value={`−${formatIDR(order.points_discount)}`}/>
      <Row label="Reward Roulette" value={`−${formatIDR(order.roulette_discount)}`}/>
      <Row label={`Ongkir${Number(order.shipping_cost)===0?' (Gratis)':''}`} value={formatIDR(order.shipping_cost)}/>
      <Row label="Total" value={formatIDR(order.total)} testId="admin-order-total" total/>
    </dl>
  </section>;
}

export function OrderAddress({address}){
  return <section className="rounded-2xl border p-4 sm:p-5 text-sm space-y-2" aria-labelledby="admin-order-address-title">
    <h3 id="admin-order-address-title" className="font-heading font-bold text-lg">Alamat Pengiriman</h3>
    {address?.recipient?<><p className="font-bold break-words">{address.recipient}{address.label?` · ${address.label}`:''}</p><p>{address.phone||'—'}</p><p className="text-meow-gray break-words">{[address.street,address.subdistrict,address.district,address.city,address.province,address.postal_code].filter(Boolean).join(', ')}</p></>:<p className="text-meow-gray">Alamat pengiriman tidak tercatat.</p>}
  </section>;
}

export function OrderPayment({order}){
  return <section className="rounded-2xl border p-4 sm:p-5" aria-labelledby="admin-order-payment-title">
    <h3 id="admin-order-payment-title" className="font-heading font-bold text-lg mb-3">Informasi Pembayaran</h3>
    <dl className="text-sm space-y-2"><Row label="Cara bayar" value={order.payment_mode==='cod'?'COD · Bayar di Tempat':'Bayar Online'}/><Row label="Penyedia" value={order.payment_provider?.toUpperCase()||'—'}/><Row label="Metode" value={[order.payment_method,order.payment_channel].filter(Boolean).join(' · ')||'—'}/><Row label="Status" value={orderStatusLabel(order.payment_status)}/>{order.payment_paid_at&&<Row label="Dibayar pada" value={orderDate(order.payment_paid_at)}/>}{order.payment_expires_at&&<Row label="Batas pembayaran" value={orderDate(order.payment_expires_at)}/>}</dl>
    {order.payment_mode==='cod'&&<p className="text-xs text-meow-gray mt-3">{order.payment_status==='paid'?'Pembayaran COD sudah diterima.':'Pembayaran dilakukan kepada kurir saat pesanan diterima.'}</p>}
  </section>;
}
