import React,{useEffect,useRef,useState} from 'react';
import {Box,RotateCcw,Rotate3D,X} from 'lucide-react';
import {api,apiError,imageSrc} from '../lib/api';
import {Dialog,DialogTrigger,DialogContent,DialogTitle,DialogDescription,DialogClose} from './ui/dialog';

const mm=value=>Number.isFinite(value)?value.toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
const range=(a,b)=>a===b?mm(a):`${mm(a)}–${mm(b)}`;

function LensCanvas({preview,showFrame}){
  const canvas=useRef(null),viewer=useRef(null);
  const frameVisible=useRef(showFrame);frameVisible.current=showFrame;
  const[metrics,setMetrics]=useState(null),[error,setError]=useState(''),[rotating,setRotating]=useState(false),[frameStatus,setFrameStatus]=useState('');
  useEffect(()=>{
    let alive=true,image,timer;
    setError('');setMetrics(null);setRotating(false);setFrameStatus('');
    import('../lib/lensPreview/viewer').then(({default:LensViewer})=>{
      if(!alive)return;
      const tint=preview.appearance;
      const options={widthMm:preview.frame.a,heightMm:preview.frame.b,bridgeMm:preview.frame.dbl,index:preview.index,
        shapePoints:preview.frame.points,shapePointsByEye:preview.frame.points_by_eye,contourMode:preview.frame.contour_mode,pairMode:true,eyeLayout:preview.frame.points_by_eye?'observer':'wearer',showMeasurements:true,
        prescriptions:preview.eyes,opticalCenters:preview.optical_centers,opticalProfiles:preview.optical_profiles,
        colorHex:tint?.hex_color,midColorHex:tint?.mid_hex_color,bottomColorHex:tint?.bottom_hex_color,kind:tint?.kind,
        showFrameImage:frameVisible.current,background:'#f8faf7',onRotationChange:value=>{if(alive)setRotating(value);}};
      const instance=new LensViewer(canvas.current,options);viewer.current=instance;
      setMetrics(instance.getThicknessMetrics());
      const artwork=preview.frame.artwork;
      if(artwork?.outline_available){
        setFrameStatus('loading');image=new Image();image.crossOrigin='anonymous';
        const failed=()=>{if(alive)setFrameStatus('error');};
        image.onload=()=>{clearTimeout(timer);if(!alive)return;instance.setOptions({frameImage:image,frameArtwork:artwork});setFrameStatus('ready');};
        image.onerror=()=>{clearTimeout(timer);failed();};timer=setTimeout(()=>{image.onload=null;image.onerror=null;failed();},8000);
        image.src=imageSrc(artwork.image_url);
      }
    }).catch(()=>{if(alive)setError('Preview 3D belum dapat ditampilkan di perangkat ini. Anda tetap dapat melanjutkan checkout.');});
    return()=>{alive=false;clearTimeout(timer);if(image){image.onload=null;image.onerror=null;}viewer.current?.destroy();viewer.current=null;};
  },[preview]);
  useEffect(()=>{viewer.current?.setOptions({showFrameImage:showFrame});},[showFrame]);
  const pair=metrics?.valid?metrics.pair:null;
  return <div className="rounded-2xl overflow-hidden border bg-white">
    <canvas ref={canvas} className="block w-full h-[290px] sm:h-[360px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-meow-salmon" tabIndex={0}
      aria-label={`Preview 3D sepasang lensa, pilihan bahan ${preview.index}. ${preview.mode==='plano'?'Contoh lensa tanpa minus/plus dan silinder, ukuran 0.00. ':''}Geser untuk memutar. Gunakan tombol arah untuk rotasi dan plus/minus untuk zoom.`}/>
    <div className="flex flex-wrap gap-2 border-t p-3 text-xs">
      {[['front','Depan'],['side','Samping'],['perspective','Perspektif']].map(([view,label])=><button key={view} type="button" onClick={()=>viewer.current?.setView(view)} className="rounded-full border px-3 py-2 hover:bg-meow-bg">{label}</button>)}
      <button type="button" aria-pressed={rotating} onClick={()=>viewer.current?.setAutoRotate(!rotating)} className="rounded-full border px-3 py-2 inline-flex items-center gap-1"><Rotate3D size={14}/>{rotating?'Hentikan putaran':'Putar otomatis'}</button>
      <button type="button" onClick={()=>viewer.current?.reset()} className="rounded-full border px-3 py-2 inline-flex items-center gap-1"><RotateCcw size={13}/>Reset tampilan</button>
    </div>
    {showFrame&&frameStatus==='loading'&&<p role="status" className="px-3 py-2 text-xs text-meow-gray">Memuat gambar frame yang dipilih…</p>}
    {showFrame&&frameStatus==='error'&&<p role="status" className="px-3 py-2 text-xs text-amber-800">Gambar frame belum dapat dimuat. Bentuk lensa dan angka resep tetap ditampilkan.</p>}
    {error?<p role="status" className="p-3 text-xs text-amber-800">{error}</p>:pair?<div className="grid sm:grid-cols-3 gap-2 bg-meow-bg p-3 text-xs" data-testid="lens-preview-thickness">
      <p>Tebal bagian tengah<br/><strong>{range(pair.centerMinMm,pair.centerMaxMm)} mm</strong></p>
      <p>Tebal bagian tepi<br/><strong>{range(pair.edgeMinMm,pair.edgeMaxMm)} mm</strong></p>
      <p>Bagian paling tebal<br/><strong>{mm(pair.maxMm)} mm</strong></p>
    </div>:metrics&&<p role="status" className="p-3 text-xs text-amber-800">Ketebalan belum dapat dihitung untuk parameter ini. Bentuk lensa tetap merupakan ilustrasi.</p>}
  </div>;
}

export default function CheckoutLensPreview({item}){
  const[open,setOpen]=useState(false),[preview,setPreview]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  const[showFrame,setShowFrame]=useState(true);
  const signature=JSON.stringify([item.id,item.product.id,item.variant_id,item.lens_type_id,item.tinting,item.prescription]);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();setPreview(null);setError('');
    api.get(`/cart/${encodeURIComponent(item.id)}/lens-preview`,{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setPreview(data);})
      .catch(err=>{if(!controller.signal.aborted)setError(apiError(err,'Preview lensa belum tersedia. Anda tetap dapat melanjutkan checkout.'));});
    return()=>controller.abort();
  },[open,signature,retry,item.id]);
  if(!item.lens_type_id||item.lens_type?.frame_only)return null;
  return <div className="mt-4" data-testid={`checkout-lens-preview-${item.id}`}>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><button type="button" className="btn-secondary inline-flex w-full sm:w-auto items-center justify-center gap-2 text-sm"><Box className="h-4 w-4 shrink-0 text-meow-salmon"/>Preview Hasil Jadi Kacamata Anda</button></DialogTrigger>
      <DialogContent showCloseButton={false} className="flex w-[calc(100%_-_2rem)] max-w-4xl max-h-[calc(100dvh_-_2rem)] flex-col gap-0 overflow-hidden rounded-2xl bg-white p-0" data-testid={`lens-preview-modal-${item.id}`}>
        <div className="flex shrink-0 items-start gap-3 border-b p-4 sm:px-6"><div className="min-w-0 flex-1"><DialogTitle className="text-lg font-bold leading-snug">Preview Hasil Jadi Kacamata Anda</DialogTitle><DialogDescription className="mt-1 text-sm text-meow-gray">{item.product.name}</DialogDescription></div><DialogClose asChild><button type="button" aria-label="Tutup preview" className="shrink-0 rounded-full p-2 hover:bg-meow-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-meow-salmon"><X className="h-5 w-5"/></button></DialogClose></div>
        <div className="min-h-0 overflow-y-auto space-y-3 p-4 sm:p-6">
      {error?<div role="status" className="text-xs text-amber-800"><p>{error}</p><button type="button" className="underline mt-2" onClick={()=>setRetry(value=>value+1)}>Coba preview lagi</button></div>:!preview?<p role="status" className="text-sm text-meow-gray">Menyiapkan preview lensa…</p>:<>
        <div className={`rounded-xl p-3 text-xs ${preview.mode==='plano'?'bg-amber-50 text-amber-900':'bg-teal-50 text-teal-900'}`}>
          <p className="font-bold">{preview.mode==='plano'?'Ilustrasi umum · Tanpa minus/plus (0.00)':preview.mode==='unavailable'?'Angka resep Anda · Preview belum dapat dihitung':'Perkiraan berdasarkan resep Anda'}</p><p className="mt-1">{preview.mode==='plano'?'Contoh memakai ukuran minus/plus dan silinder 0.00. Tampilan ini bukan hasil perhitungan resep pesanan Anda.':preview.mode==='unavailable'?'Ukuran resep tetap ditampilkan sesuai yang tersimpan. Tidak diganti menjadi 0.00.':'Perkiraan bentuk dan ketebalan lensa berdasarkan angka resep yang tersimpan.'}</p>
          {preview.notices?.length>0&&<ul className="mt-2 list-disc pl-4 space-y-1">{preview.notices.map(notice=><li key={notice}>{notice}</li>)}</ul>}
        </div>
        <div className="flex flex-wrap gap-3 text-xs font-semibold"><span>Pilihan bahan {preview.index}</span><span>Lebar lensa {mm(preview.frame.a)} mm</span><span>Tinggi lensa {mm(preview.frame.b)} mm</span><span>Jarak antarlensa {mm(preview.frame.dbl)} mm</span></div>
        {preview.frame.artwork&&<label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={showFrame} onChange={event=>setShowFrame(event.target.checked)} className="h-4 w-4 accent-meow-salmon" data-testid="lens-preview-show-frame"/>Tampilkan frame kacamata</label>}
        {preview.simulation_available!==false&&<LensCanvas preview={preview} showFrame={showFrame}/>}
        {showFrame&&preview.frame.artwork&&(!preview.frame.artwork.outline_available||preview.simulation_available===false)&&<div className="rounded-xl border p-3 text-xs"><p className="font-semibold mb-2">Frame yang dipilih</p><img src={imageSrc(preview.frame.artwork.image_url)} alt={`Frame ${item.product.name}`} className="mx-auto h-36 max-w-full object-contain"/>{!preview.frame.artwork.outline_available&&<p className="mt-2 text-meow-gray">Batas lensa pada gambar belum dapat dibaca; bentuk 3D masih berupa ilustrasi.</p>}</div>}
        <p className="text-[11px] text-meow-gray">Semua ukuran dalam milimeter (mm). Ketebalan akhir mengikuti pemeriksaan resep dan proses pembuatan lensa di toko.</p>
        <div className="grid sm:grid-cols-2 gap-2 text-xs conveythis-no-translate notranslate" translate="no">{[['R','Mata kanan'],['L','Mata kiri']].map(([eye,label])=><p key={eye}><strong>{label}</strong> · Minus/plus {mm(preview.eyes[eye].sph)} · Silinder {mm(preview.eyes[eye].cyl)} · Arah silinder {Number.isFinite(preview.eyes[eye].axis)?`${preview.eyes[eye].axis}°`:'—'}{preview.eyes[eye].add>0&&` · Tambahan untuk baca dekat ${mm(preview.eyes[eye].add)}`}</p>)}</div>
        <details className="text-xs text-meow-gray"><summary className="cursor-pointer font-semibold">Cara membaca preview ini</summary><div className="space-y-1 mt-2">
          <p>Tebal bagian tengah adalah ketebalan lensa di depan pusat mata. Tebal bagian tepi adalah ketebalan di pinggir lensa. Bagian paling tebal menunjukkan ketebalan terbesar pada pasangan lensa ini.</p>
          <p>{preview.frame.actual_dimensions?'Lebar, tinggi, dan jarak antarlensa mengikuti ukuran frame yang tersimpan.':preview.frame.dimension_source==='image_ratio'?'Ukuran diperkirakan dari perbandingan pada gambar frame, dengan asumsi lebar lensa 52 mm.':'Ukuran frame masih memakai contoh: lebar lensa 52 mm, tinggi lensa 38 mm, dan jarak antarlensa 18 mm.'} {preview.frame.artwork?.outline_available?'Bentuk mengikuti batas lensa pada gambar Virtual Try-On varian yang dipilih. Rangka ditampilkan dari gambar 2D; ketebalan rangka belum dimodelkan.':'Bentuk lensa merupakan ilustrasi.'}</p>
          <p>{preview.pd_source==='per_eye'?'Posisi lensa mengikuti jarak masing-masing mata ke tengah hidung pada resep.':preview.pd_source==='split_total'?'Jarak antara kedua mata pada resep dibagi rata untuk menentukan posisi lensa kanan dan kiri.':'Posisi pusat mata diperkirakan berada di tengah masing-masing lensa.'} Ketinggian pusat mata diperkirakan berada di tengah lensa.</p>
          <p>Angka bahan lensa, misalnya 1.67, menunjukkan jenis bahan yang dipilih. Minus/plus, silinder, dan arah silinder mengikuti angka resep yang digunakan dalam preview ini.</p>
          <p>Gambar dan ketebalan merupakan perkiraan komputer, belum dibandingkan dengan hasil pembuatan lensa di laboratorium. Lensa untuk beberapa jarak pandang, seperti lensa progresif atau bifokal, serta lensa prisma belum dapat dihitung oleh preview ini.</p>
          <p>{preview.mode==='plano'?'Ketebalan yang terlihat merupakan contoh lensa tanpa minus/plus dan silinder (0.00), bukan hasil resep pesanan. ':''}Warna layar merupakan ilustrasi; hasil akhir mengikuti pemeriksaan resep dan proses pembuatan lensa di toko.</p>
        </div></details>
      </>}
        </div>
        <div className="shrink-0 border-t px-4 py-3 sm:px-6 flex justify-end"><DialogClose asChild><button type="button" className="btn-secondary w-full sm:w-auto">Tutup</button></DialogClose></div>
      </DialogContent>
    </Dialog>
  </div>;
}
