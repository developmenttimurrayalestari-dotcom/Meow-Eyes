import {AdminModalBackdrop} from "../../components/AdminDialog";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, formatIDR } from "../../lib/api";
import { toast } from "sonner";
import { RefreshCw, Truck } from "lucide-react";
import { adminError, inputClass } from "./adminUtils";
import {OrderProducts, OrderTotals, OrderAddress, OrderPayment, orderDate, orderStatusLabel} from './AdminOrderDetails';
import {canBookShipment, shipmentBookingState, shipmentMessage, shipmentOrder} from './shipmentState';

const STATUSES = ["all", "pending_payment", "paid", "processing", "shipped", "completed", "cancelled", "expired"];

export default function AdminOrders() {
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState("all");
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pickup, setPickup] = useState(null);
  const [pickupTime, setPickupTime] = useState("");
  const [shipmentNotice, setShipmentNotice] = useState(null);
  const [bookingLocks, setBookingLocks] = useState(()=>new Set());
  const shipmentInFlight = useRef(false);
  const load = useCallback(async (preserveError=false) => {
    setLoading(true); if(!preserveError)setError("");
    try {
      const { data } = await api.get("/admin/orders", { params: tab === "all" ? {} : { status: tab } });
      setOrders(data.orders || []);
      return data.orders || [];
    } catch (err) { if(!preserveError)setError(adminError(err, "Pesanan belum dapat dimuat.")); return null; }
    finally { setLoading(false); }
  }, [tab]);
  useEffect(() => { load(); }, [load]);
  const open = order => { setDetail(order); setPickup(null); setPickupTime(""); setError(""); setShipmentNotice(null); };
  const updateOrder = order => {
    setDetail(current=>current?.id===order.id?order:current);
    setOrders(current=>current.map(row=>row.id===order.id?order:row));
  };
  const unlockBooking = id => setBookingLocks(current=>{const next=new Set(current);next.delete(id);return next;});
  const canBook = canBookShipment(detail)&&!bookingLocks.has(detail?.id);
  const setStatus = async status => {
    setBusy(true);
    try {
      await api.post(`/admin/orders/${detail.id}/status`, { status });
      toast.success("Status diperbarui"); const refreshed = await load(); if(refreshed)setDetail(refreshed.find(o => o.id === detail.id) || null);
    } catch (err) { toast.error(adminError(err)); }
    finally { setBusy(false); }
  };
  const prepareShipment = async () => {
    if(busy||!canBook)return;
    setBusy(true); setError("");
    try { const { data } = await api.get(`/admin/orders/${detail.id}/shipment/pickup-times`); setPickup(data); setPickupTime(""); }
    catch (err) { setError(adminError(err, "Pengiriman belum dapat disiapkan.")); }
    finally { setBusy(false); }
  };
  const shipmentAction = async refresh => {
    if(shipmentInFlight.current||busy||(!refresh&&!canBook))return;
    if (!refresh && pickup?.shipment_type === "PICKUP" && !pickupTime) return setError("Pilih jadwal penjemputan terlebih dahulu.");
    const original=detail;
    const pending=refresh?original:{...original,shipment_booking_state:'requested'};
    shipmentInFlight.current=true;
    if(!refresh){setBookingLocks(current=>new Set(current).add(original.id));updateOrder(pending);}
    setShipmentNotice({tone:'info',text:refresh?'Memperbarui resi dan pelacakan…':'Mengirim permintaan pengiriman. Mohon tunggu…'});
    setBusy(true); setError("");
    try {
      const body = !refresh && pickup?.shipment_type === "PICKUP" ? { pickup_time: Number(pickupTime) } : {};
      const { data } = await api.post(`/admin/orders/${original.id}/shipment${refresh ? "/refresh" : ""}`, body);
      let updated=shipmentOrder(pending,data||{});
      updateOrder(updated);setPickup(null);setPickupTime('');
      const text=shipmentMessage(updated,refresh);
      setShipmentNotice({tone:shipmentBookingState(updated)==='requested'?'info':'success',text});
      toast.success(text);
      const refreshed=await load(true),fresh=refreshed?.find(order=>order.id===original.id);
      if(fresh){updated=shipmentOrder(updated,{order:fresh});updateOrder(updated);setShipmentNotice({tone:shipmentBookingState(updated)==='requested'?'info':'success',text:shipmentMessage(updated,refresh)});}
      if(refresh&&fresh&&shipmentBookingState(updated)==='not_requested')unlockBooking(original.id);
    } catch (err) {
      const message=adminError(err,"Hasil permintaan pengiriman belum dapat dikonfirmasi.");
      const refreshed=await load(true),fresh=refreshed?.find(order=>order.id===original.id);
      if(!refresh&&fresh&&shipmentBookingState(fresh)==='created'){
        updateOrder(fresh);setPickup(null);setPickupTime('');
        const text=shipmentMessage(fresh);setShipmentNotice({tone:'success',text});toast.success(text);
        return;
      }
      const status=err?.response?.status;
      const rejected=(status>=400&&status<500&&![408,409].includes(status))||fresh?.shipment_booking_state==='rejected';
      if(fresh)updateOrder(fresh);else if(rejected)updateOrder(original);
      if(!refresh&&rejected)unlockBooking(original.id);
      const text=!refresh&&!rejected?`${message} Gunakan Perbarui resi & pelacakan untuk memeriksa permintaan yang sama.`:message;
      setError(message);setShipmentNotice({tone:'error',text});toast.error(text);
    }
    finally { shipmentInFlight.current=false;setBusy(false); }
  };
  const bookingState=shipmentBookingState(detail);
  const bookingNotice=shipmentNotice||(detail&&bookingState!=='not_requested'&&!detail.tracking_number?{tone:'info',text:shipmentMessage(detail)}:bookingLocks.has(detail?.id)?{tone:'info',text:'Hasil permintaan pengiriman belum terkonfirmasi. Gunakan Perbarui resi & pelacakan sebelum mencoba membuat pengiriman.'}:null);
  return <div data-testid="admin-orders" className="space-y-4">
    <header className="flex justify-between items-center"><h1 className="font-heading text-3xl font-black">Pesanan</h1><button type="button" disabled={loading || busy} onClick={() => load()} className="btn-secondary text-sm inline-flex items-center gap-2"><RefreshCw size={15} /> Perbarui</button></header>
    <div className="flex gap-2 overflow-x-auto pb-2" data-testid="admin-order-tabs">{STATUSES.map(status => <button key={status} onClick={() => setTab(status)} className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap ${tab === status ? "bg-meow-midnight text-white" : "bg-white border border-zinc-200"}`} data-testid={`admin-tab-${status}`}>{status.replaceAll("_", " ")}</button>)}</div>
    {error && !detail && <p role="alert" className="bg-red-50 text-red-700 rounded-xl p-3">{error}</p>}
    <div className="bg-white rounded-3xl border border-zinc-200 overflow-x-auto"><table className="w-full text-sm" data-testid="admin-orders-table"><thead className="bg-meow-bg text-xs uppercase text-meow-gray"><tr>{["Order #", "Customer", "Tanggal", "Total", "Pembayaran", "Status", "Aksi"].map(label => <th key={label} className="text-left px-4 py-3">{label}</th>)}</tr></thead><tbody>{orders.map(order => <tr key={order.id} className="border-t border-zinc-100" data-testid={`admin-order-${order.order_number}`}><td className="px-4 py-3 font-mono text-xs">{order.order_number}</td><td className="px-4 py-3">{order.address?.recipient}</td><td className="px-4 py-3">{order.created_at?.slice(0, 10)}</td><td className="px-4 py-3 font-bold whitespace-nowrap">{formatIDR(order.total)}</td><td className="px-4 py-3 text-xs">{order.payment_status}</td><td className="px-4 py-3 text-xs">{order.status}</td><td className="px-4 py-3"><button onClick={() => open(order)} className="text-meow-salmon font-bold text-xs" data-testid={`admin-detail-${order.order_number}`}>Detail</button></td></tr>)}</tbody></table>{loading ? <p role="status" className="text-center p-6 text-meow-gray">Memuat pesanan…</p> : orders.length === 0 && <p className="text-center text-meow-gray p-8">Tidak ada pesanan pada status ini.</p>}</div>
    {detail && <AdminModalBackdrop className="fixed inset-0 bg-black/60 z-50 grid place-items-center p-3 sm:p-4"><section role="dialog" aria-modal="true" aria-labelledby="admin-order-title" className="bg-white rounded-3xl p-4 sm:p-6 max-w-6xl w-full max-h-[92dvh] overflow-y-auto space-y-5" onClick={e => e.stopPropagation()} data-testid="admin-order-detail-modal">
      <div className="flex justify-between gap-4"><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-meow-gray">Detail Pesanan</p><h2 id="admin-order-title" className="font-heading font-extrabold text-xl break-all">{detail.order_number}</h2><p className="text-xs text-meow-gray mt-1">Dibuat {orderDate(detail.created_at)}</p><div className="flex flex-wrap gap-2 mt-2 text-xs font-semibold"><span className="rounded-full bg-meow-amber/15 px-3 py-1">Pesanan: {orderStatusLabel(detail.status)}</span><span className="rounded-full bg-meow-mint/10 px-3 py-1">Pembayaran: {orderStatusLabel(detail.payment_status)}</span></div>{detail.completed_at&&<p className="text-xs text-meow-gray mt-2">Selesai {orderDate(detail.completed_at)}</p>}</div><button type="button" className="text-sm font-semibold self-start shrink-0" disabled={busy} onClick={() => setDetail(null)}>Tutup</button></div>
      {error && <p role="alert" className="bg-red-50 text-red-700 rounded-xl p-3 text-sm">{error}</p>}
      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 min-w-0 space-y-5">
          <OrderProducts order={detail}/>
          <OrderAddress address={detail.address}/>
      <section className="rounded-2xl border p-4 space-y-3"><h3 className="font-bold flex items-center gap-2"><Truck size={18} /> Pengiriman</h3><p className="text-sm">{(detail.shipping_courier || detail.courier_code)?.toUpperCase()} · {detail.shipping_details?.service_label || detail.shipping_service || detail.service_code || "—"}</p><dl className="text-sm space-y-1"><div><dt className="inline text-meow-gray">Status: </dt><dd className="inline font-semibold">{orderStatusLabel(detail.shipment_status)}</dd></div>{detail.shipping_details?.weight_gram!=null&&<div><dt className="inline text-meow-gray">Berat perhitungan ongkir: </dt><dd className="inline font-semibold">{Number(detail.shipping_details.weight_gram).toLocaleString('id-ID')} gram</dd></div>}{detail.shipping_details?.estimated_delivery&&<div><dt className="inline text-meow-gray">Estimasi saat checkout: </dt><dd className="inline font-semibold">{detail.shipping_details.estimated_delivery}</dd></div>}</dl><p className="text-sm">Resi: <strong>{detail.tracking_number || "Menunggu penerbitan"}</strong></p>{detail.carrier_status && <p className="text-sm text-meow-gray">{detail.carrier_status}</p>}{detail.shipment_checked_at&&<p className="text-xs text-meow-gray">Pelacakan diperiksa {orderDate(detail.shipment_checked_at)}</p>}{detail.shipment_label_url && /^https:\/\//i.test(detail.shipment_label_url) && <a href={detail.shipment_label_url} target="_blank" rel="noopener noreferrer" className="text-sm text-meow-salmon font-bold inline-block">Buka label pengiriman</a>}
        {bookingNotice&&<p role={bookingNotice.tone==='error'?'alert':'status'} className={`rounded-xl p-3 text-sm ${bookingNotice.tone==='error'?'bg-red-50 text-red-700':bookingNotice.tone==='success'?'bg-emerald-50 text-emerald-800':'bg-blue-50 text-blue-900'}`} data-testid="admin-shipment-notice">{bookingNotice.text}</p>}
        <div className="flex flex-wrap gap-2">{canBook && <button type="button" disabled={busy} onClick={prepareShipment} className="btn-primary text-sm disabled:opacity-50">Siapkan pengiriman</button>}{detail.shipment_provider === "everpro" && <button type="button" disabled={busy} onClick={() => shipmentAction(true)} className="btn-secondary text-sm disabled:opacity-50">Perbarui resi & pelacakan</button>}</div>
        {pickup && canBook && <div className="bg-zinc-50 rounded-xl p-3 space-y-3"><p className="text-sm font-bold">{pickup.shipment_type === "PICKUP" ? "Jadwal penjemputan paket" : "Pengiriman drop-off"}</p>{pickup.shipment_type === "PICKUP" ? <label className="block text-xs">Jadwal tersedia<select value={pickupTime} onChange={e => setPickupTime(e.target.value)} className={`${inputClass} mt-1`}><option value="">Pilih jadwal</option>{(pickup.times || []).map(time => <option key={time.value} value={time.value}>{time.label}</option>)}</select>{!pickup.times?.length && <span className="text-amber-800 block mt-2">Belum ada jadwal tersedia. Periksa kembali nanti.</span>}</label> : <p className="text-xs text-meow-gray">Setelah pemesanan terkonfirmasi, serahkan paket ke gerai kurir sesuai layanan yang dipilih.</p>}<button type="button" disabled={busy || (pickup.shipment_type === "PICKUP" && !pickupTime)} onClick={() => shipmentAction(false)} className="btn-primary text-sm disabled:opacity-50">{busy ? "Memproses…" : "Pesan pengiriman"}</button></div>}
      </section>
        </div>
        <aside className="min-w-0 space-y-5">
          <OrderTotals order={detail}/>
          <OrderPayment order={detail}/>
          {detail.payment_provider === "doku" && <section className="rounded-xl bg-zinc-50 p-3 space-y-2 text-sm">{detail.payment_reconciliation_required && <p className="text-amber-800">Perlu pemeriksaan pembayaran dan ledger sebelum pemenuhan dilanjutkan.</p>}<button type="button" disabled={busy} className="text-meow-salmon font-bold disabled:opacity-50" onClick={async () => { setBusy(true); setError(""); try { const { data } = await api.post(`/admin/orders/${detail.id}/payment/refresh`); if (data.order) setDetail(data.order); await load(); toast.success("Status pembayaran diperiksa"); } catch (err) { setError(adminError(err)); } finally { setBusy(false); } }}>Periksa status DOKU</button></section>}
        </aside>
      </div>
      <div className="flex flex-wrap gap-2">{detail.status === "paid" && <button type="button" disabled={busy} onClick={() => setStatus("processing")} className="btn-secondary text-sm" data-testid={`admin-set-processing-${detail.order_number}`}>Mulai proses pesanan</button>}{detail.status === "shipped" && <button type="button" disabled={busy} onClick={() => setStatus("completed")} className="btn-secondary text-sm" data-testid={`admin-set-completed-${detail.order_number}`}>Tandai selesai</button>}{detail.status === "pending_payment" && detail.payment_provider !== "doku" && <button type="button" disabled={busy} onClick={() => setStatus("cancelled")} className="text-sm font-bold text-red-600">Batalkan pesanan</button>}</div>
      <button type="button" disabled={busy} onClick={() => setDetail(null)} className="w-full btn-secondary text-sm">Tutup</button>
    </section></AdminModalBackdrop>}
  </div>;
}
