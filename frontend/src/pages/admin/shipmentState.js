export function shipmentBookingState(order){
  if(order?.tracking_number||(order?.shipment_status&&order.shipment_status!=='pending')||order?.shipment_booking_state==='created')return 'created';
  return order?.shipment_booking_state==='requested'?'requested':'not_requested';
}

export function canBookShipment(order){
  return order?.shipment_provider==='everpro'&&['paid','cod_pending'].includes(order.payment_status)&&['paid','processing'].includes(order.status)&&shipmentBookingState(order)==='not_requested';
}

// Some older responses include only `shipment`; map its public fields too.
export function shipmentOrder(order,response){
  const result={...order,...response.order};
  const shipment=response.shipment;
  if(shipment){
    for(const [field,key]of [['tracking_number','tracking_number'],['shipment_status','status'],['shipment_provider','provider'],['shipment_label_url','label_url'],['carrier_status','carrier_status'],['shipment_checked_at','last_checked_at']]){
      if(shipment[key]!=null)result[field]=shipment[key];
    }
    if(shipment.external_id)result.shipment_booking_state='created';
  }
  result.tracking_number=result.tracking_number||order.tracking_number;
  // A response with an accepted booking must not regress to a pending state.
  if(shipmentBookingState(order)==='created'){
    result.shipment_booking_state='created';
    if(result.shipment_status==='pending'&&order.shipment_status&&order.shipment_status!=='pending')result.shipment_status=order.shipment_status;
  }
  result.shipment_booking_state=shipmentBookingState(result);
  return result;
}

export function shipmentMessage(order,refresh=false){
  if(order.tracking_number)return `${refresh?'Nomor resi diperbarui':'Pengiriman berhasil dibuat'}. Resi: ${order.tracking_number}.`;
  if(shipmentBookingState(order)==='created')return 'Pengiriman sudah dibuat. Nomor resi masih menunggu penerbitan kurir. Gunakan Perbarui resi & pelacakan; tidak perlu membuat pengiriman lagi.';
  if(shipmentBookingState(order)==='requested')return 'Permintaan pengiriman sudah tercatat dan sedang dikonfirmasi. Gunakan Perbarui resi & pelacakan untuk memeriksa hasilnya.';
  return refresh?'Status pengiriman diperbarui. Belum ada permintaan pengiriman yang tercatat.':'Permintaan pengiriman telah dikirim. Gunakan Perbarui resi & pelacakan untuk memeriksa hasilnya.';
}
