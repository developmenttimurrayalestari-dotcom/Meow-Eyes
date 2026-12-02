import React,{useEffect,useRef,useState} from 'react';
import {Box,RotateCcw,Rotate3D,X} from 'lucide-react';
import {api,apiError} from '../lib/api';
import {Dialog,DialogTrigger,DialogContent,DialogTitle,DialogDescription,DialogClose} from './ui/dialog';

const mm=value=>Number.isFinite(value)?value.toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
const range=(a,b)=>a===b?mm(a):`${mm(a)}–${mm(b)}`;

function LensCanvas({preview}){
  const canvas=useRef(null),viewer=useRef(null);
  const[metrics,setMetrics]=useState(null),[error,setError]=useState(''),[rotating,setRotating]=useState(false);
  useEffect(()=>{
    let alive=true;
    setError('');setMetrics(null);setRotating(false);
    import('../lib/lensPreview/viewer').then(({default:LensViewer})=>{
      if(!alive)return;
      const tint=preview.appearance;
      const options={widthMm:preview.frame.a,heightMm:preview.frame.b,bridgeMm:preview.frame.dbl,index:preview.index,
        shapePoints:preview.frame.points,contourMode:preview.frame.contour_mode,pairMode:true,eyeLayout:'wearer',showMeasurements:true,
        prescriptions:preview.eyes,opticalCenters:preview.optical_centers,opticalProfiles:preview.optical_profiles,
        colorHex:tint?.hex_color,midColorHex:tint?.mid_hex_color,bottomColorHex:tint?.bottom_hex_color,kind:tint?.kind,
        background:'#f8faf7',onRotationChange:value=>{if(alive)setRotating(value);}};
      const instance=new LensViewer(canvas.current,options);viewer.current=instance;
      setMetrics(instance.getThicknessMetrics());
    }).catch(()=>{if(alive)setError('Preview 3D belum dapat ditampilkan di perangkat ini. Anda tetap dapat melanjutkan checkout.');});
    return()=>{alive=false;viewer.current?.destroy();viewer.current=null;};
  },[preview]);
  const pair=metrics?.valid?metrics.pair:null;
  return <div className="rounded-2xl overflow-hidden border bg-white">
    <canvas ref={canvas} className="block w-full h-[290px] sm:h-[360px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-meow-salmon" tabIndex={0}
      aria-label={`Preview 3D sepasang lensa, pilihan bahan ${preview.index}. ${preview.mode==='plano'?'Contoh lensa tanpa minus/plus dan silinder, ukuran 0.00. ':''}Geser untuk memutar. Gunakan tombol arah untuk rotasi dan plus/minus untuk zoom.`}/>
    <div className="flex flex-wrap gap-2 border-t p-3 text-xs">
      {[['front','Depan'],['side','Samping'],['perspective','Perspektif']].map(([view,label])=><button key={view} type="button" onClick={()=>viewer.current?.setView(view)} className="rounded-full border px-3 py-2 hover:bg-meow-bg">{label}</button>)}
      <button type="button" aria-pressed={rotating} onClick={()=>viewer.current?.setAutoRotate(!rotating)} className="rounded-full border px-3 py-2 inline-flex items-center gap-1"><Rotate3D size={14}/>{rotating?'Hentikan putaran':'Putar otomatis'}</button>
      <button type="button" onClick={()=>viewer.current?.reset()} className="rounded-full border px-3 py-2 inline-flex items-center gap-1"><RotateCcw size={13}/>Reset tampilan</button>
    </div>
    {error?<p role="status" className="p-3 text-xs text-amber-800">{error}</p>:pair?<div className="grid sm:grid-cols-3 gap-2 bg-meow-bg p-3 text-xs" data-testid="lens-preview-thickness">
      <p>Tebal bagian tengah<br/><strong>{range(pair.centerMinMm,pair.centerMaxMm)} mm</strong></p>
      <p>Tebal bagian tepi<br/><strong>{range(pair.edgeMinMm,pair.edgeMaxMm)} mm</strong></p>
      <p>Bagian paling tebal<br/><strong>{mm(pair.maxMm)} mm</strong></p>
    </div>:metrics&&<p role="status" className="p-3 text-xs text-amber-800">Ketebalan belum dapat dihitung untuk parameter ini. Bentuk lensa tetap merupakan ilustrasi.</p>}
  </div>;
}

export default function CheckoutLensPreview({item}){
  const[open,setOpen]=useState(false),[preview,setPreview]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  const signature=JSON.stringify([item.id,item.lens_index?.id,item.tinting,item.prescription]);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();setPreview(null);setError('');
    api.get(`/cart/${encodeURIComponent(item.id)}/lens-preview`,{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setPreview(data);})
      .catch(err=>{if(!controller.signal.aborted)setError(apiError(err,'Preview lensa belum tersedia. Anda tetap dapat melanjutkan checkout.'));});
    return()=>controller.abort();
  },[open,signature,retry,item.id]);
  if(!item.lens_index)return null;
  return <div className="mt-4" data-testid={`checkout-lens-preview-${item.id}`}>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><button type="button" className="btn-secondary inline-flex w-full sm:w-auto items-center justify-center gap-2 text-sm"><Box className="h-4 w-4 shrink-0 text-meow-salmon"/>Preview Hasil Jadi Kacamata Anda</button></DialogTrigger>
      <DialogContent showCloseButton={false} className="flex w-[calc(100%_-_2rem)] max-w-4xl max-h-[calc(100dvh_-_2rem)] flex-col gap-0 overflow-hidden rounded-2xl bg-white p-0" data-testid={`lens-preview-modal-${item.id}`}>
        <div className="flex shrink-0 items-start gap-3 border-b p-4 sm:px-6"><div className="min-w-0 flex-1"><DialogTitle className="text-lg font-bold leading-snug">Preview Hasil Jadi Kacamata Anda</DialogTitle><DialogDescription className="mt-1 text-sm text-meow-gray">{item.product.name}</DialogDescription></div><DialogClose asChild><button type="button" aria-label="Tutup preview" className="shrink-0 rounded-full p-2 hover:bg-meow-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-meow-salmon"><X className="h-5 w-5"/></button></DialogClose></div>
        <div className="min-h-0 overflow-y-auto space-y-3 p-4 sm:p-6">
      {error?<div role="status" className="text-xs text-amber-800"><p>{error}</p><button type="button" className="underline mt-2" onClick={()=>setRetry(value=>value+1)}>Coba preview lagi</button></div>:!preview?<p role="status" className="text-sm text-meow-gray">Menyiapkan preview lensa…</p>:<>
        <div className={`rounded-xl p-3 text-xs ${preview.mode==='plano'?'bg-amber-50 text-amber-900':'bg-teal-50 text-teal-900'}`}>
          <p className="font-bold">{preview.mode==='plano'?'Ilustrasi umum · Tanpa minus/plus (0.00)':'Perkiraan berdasarkan resep Anda'}</p><p className="mt-1">{preview.mode==='plano'?'Contoh memakai ukuran minus/plus dan silinder 0.00. Tampilan ini bukan hasil perhitungan resep pesanan Anda.':'Perkiraan bentuk dan ketebalan lensa berdasarkan angka resep yang tersimpan.'}</p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs font-semibold"><span>Pilihan bahan {preview.index}</span><span>Lebar lensa {mm(preview.frame.a)} mm</span><span>Tinggi lensa {mm(preview.frame.b)} mm</span><span>Jarak antarlensa {mm(preview.frame.dbl)} mm</span></div>
        <LensCanvas preview={preview}/>
        <p className="text-[11px] text-meow-gray">Semua ukuran dalam milimeter (mm). Ketebalan akhir mengikuti pemeriksaan resep dan proses pembuatan lensa di toko.</p>
        <div className="grid sm:grid-cols-2 gap-2 text-xs conveythis-no-translate notranslate" translate="no">{[['R','Mata kanan'],['L','Mata kiri']].map(([eye,label])=><p key={eye}><strong>{label}</strong> · Minus/plus {mm(preview.eyes[eye].sph)} · Silinder {mm(preview.eyes[eye].cyl)} · Arah silinder {preview.eyes[eye].axis}°</p>)}</div>
        <details className="text-xs text-meow-gray"><summary className="cursor-pointer font-semibold">Cara membaca preview ini</summary><div className="space-y-1 mt-2">
          <p>Tebal bagian tengah adalah ketebalan lensa di depan pusat mata. Tebal bagian tepi adalah ketebalan di pinggir lensa. Bagian paling tebal menunjukkan ketebalan terbesar pada pasangan lensa ini.</p>
          <p>{preview.frame.actual_dimensions?'Lebar, tinggi, dan jarak antarlensa mengikuti ukuran frame yang tersimpan.':'Ukuran frame masih memakai contoh: lebar lensa 52 mm, tinggi lensa 38 mm, dan jarak antarlensa 18 mm.'} Bentuk lensa merupakan ilustrasi.</p>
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
