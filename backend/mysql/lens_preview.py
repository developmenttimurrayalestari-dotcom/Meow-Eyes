"""Join local lens choices to the live simulator SKU; expose numerical data only."""
from __future__ import annotations

import math
from fastapi import HTTPException
from sqlalchemy import select
from integrations import lens_simulator
from mysql import models as m
from mysql.commerce import prescription_payload
from mysql.lens_frame import frame_artwork

LINKS_KEY='catalog.lens_simulator.links'


async def links(s):
    row=await s.get(m.Setting,LINKS_KEY)
    return dict((row.value or {}).get('links',{})) if row else {}


async def write_link(s,index_id,sku_id,design,user_id):
    row=await s.get(m.Setting,LINKS_KEY,with_for_update=True)
    mapping=dict((row.value or {}).get('links',{})) if row else {}
    if sku_id:mapping[index_id]={'sku_id':sku_id,'design':design}
    else:mapping.pop(index_id,None)
    if row is None:row=m.Setting(key=LINKS_KEY,is_public=False);s.add(row)
    row.value={'links':mapping};row.updated_by=user_id


async def validate_link(sku_id,index):
    try:data=await lens_simulator.catalog(refresh=True)
    except lens_simulator.SimulatorUnavailable as error:raise HTTPException(503,str(error)) from None
    sku=next((row for row in data['skus'] if row.get('id')==sku_id),None)
    if not sku or sku.get('active') is False:raise HTTPException(422,'Pilih Master SKU simulator yang aktif.')
    if not any(variant.get('enabled') and variant.get('index')==index for variant in sku.get('variants',[])):
        raise HTTPException(422,'Indeks lensa harus sesuai varian aktif pada Master SKU simulator.')


def number(value):
    try:
        if value is None or value=='' or isinstance(value,bool):return None
        result=float(value)
        return result if math.isfinite(result) else None
    except (ValueError,TypeError):return None


def profile(raw):
    # Source names, supplier IDs and lab-reference text never cross this boundary.
    values={key:float(raw[key]) for key in ('minCenterMm','minEdgeMm','frontPowerD','frontRadiusMm','curveReferenceIndex','frontConic','backConic') if number(raw.get(key)) is not None}
    if raw.get('frontCurveBasis') in ('material','reference-index'):values['frontCurveBasis']=raw['frontCurveBasis']
    return {**values,'source':'assumption','reference':''}


def prescription_eyes(rx):
    eyes={}
    for eye,key in [('R','od'),('L','os')]:
        sph,cyl,axis,add=(number(rx.get(key+'_'+name)) for name in ('sph','cyl','axis','add'))
        if sph is None:return None
        cyl=0 if cyl is None else cyl
        if cyl and axis is None:return None
        axis=0 if axis is None else axis
        add=0 if add is None else add
        if not(-24<=sph<=16 and -12<=cyl<=12 and 0<=axis<=180):return None
        eyes[eye]={'sph':sph,'cyl':cyl,'axis':axis,'add':add}
    return eyes


def supplied_eyes(rx):
    return {eye:{field:number(rx.get(prefix+'_'+field)) for field in ('sph','cyl','axis','add')} for eye,prefix in (('R','od'),('L','os'))}


def minus_cylinder(rx):
    return {**rx,'sph':rx['sph']+rx['cyl'],'cyl':-rx['cyl'],'axis':(rx['axis']+90)%180} if rx['cyl']>0 else rx


def inside(value,low,high):
    return number(low) is not None and number(high) is not None and float(low)-1e-8<=value<=float(high)+1e-8


def power_allowed(power,rx):
    return all(inside(rx[key],power.get(key+'Min'),power.get(key+'Max')) for key in ('sph','cyl','add'))


def select_profile(data,variant,eye,required_diameter):
    """Respect live SKU assignments and both SKU/material power limits."""
    rx=minus_cylinder(eye)
    ranges=variant.get('powerRanges')
    matching=[row for row in ranges if power_allowed(row,rx)] if ranges is not None else None
    if matching is not None and not matching:return None
    if ranges is None and not power_allowed(variant.get('power',{}),rx):return None
    products={row['id']:row for row in data['materials']['products']}
    blanks={row['id']:row for row in data['materials']['blanks']}
    rules={}
    for rule in data['materials']['rules']:rules.setdefault(rule['blankId'],[]).append(rule)
    candidates=[]
    for assignment in variant.get('assignments',[]):
        product=products.get(assignment.get('productId'))
        if not product or product.get('activeForSimulator') is False or product.get('active') is False or product.get('index')!=variant['index'] or product.get('supplier')!=assignment.get('supplier'):continue
        for identity in assignment.get('blankIds',[]):
            blank=blanks.get(identity)
            if not blank or blank.get('productId')!=product['id'] or blank.get('active') is False:continue
            diameter=number(blank.get('diameter'))
            if diameter is None or diameter<required_diameter:continue
            if matching is not None and not any(abs(diameter-(number(row.get('diameter')) or 0))<1e-8 for row in matching):continue
            power=variant.get('power',{})
            if ranges is None and (number(power.get('diameterMin')) is not None or number(power.get('diameterMax')) is not None):
                if not inside(diameter,power.get('diameterMin'),power.get('diameterMax')):continue
            if not any(rule.get('active') is not False and all(inside(rx[key],rule.get(key+'From'),rule.get(key+'To')) for key in ('sph','cyl','add')) for rule in rules.get(identity,[])):continue
            candidates.append((diameter,identity,profile(blank.get('opticalProfile') or product.get('opticalProfile') or {})))
    return min(candidates,key=lambda row:(row[0],row[1]))[2] if candidates else None


async def preview(s,user_id,item_id):
    item=await s.scalar(select(m.CartItem).where(m.CartItem.id==item_id,m.CartItem.user_id==user_id))
    if not item:raise HTTPException(404,'Item keranjang tidak ditemukan.')
    product=await s.get(m.Product,item.product_id)
    index=await s.get(m.LensIndex,item.lens_index_id) if item.lens_index_id else None
    if not product or not index:raise HTTPException(404,'Pilihan lensa belum tersedia pada item ini.')
    mapping=(await links(s)).get(index.id,{})
    data=None
    if mapping.get('sku_id'):
        try:data=await lens_simulator.catalog()
        except lens_simulator.SimulatorUnavailable:pass
    sku=next((row for row in (data or {}).get('skus',[]) if row.get('id')==mapping.get('sku_id') and row.get('active') is not False),None)
    variant=next((row for row in (sku or {}).get('variants',[]) if row.get('index')==index.index_value and row.get('enabled')),None)
    default=await s.get(m.ProductFrameSpecification,product.id)
    override=await s.get(m.ProductVariantFrameSpecification,item.variant_id) if item.variant_id else None
    spec=override or default
    actual_geometry=bool(spec and spec.enabled and number(spec.a) is not None and 20<=float(spec.a)<=90 and number(spec.b) is not None and 15<=float(spec.b)<=80 and number(spec.dbl) is not None and 0<=float(spec.dbl)<=40)
    a,b,dbl=(float(spec.a),float(spec.b),float(spec.dbl)) if actual_geometry else (52,38,18)
    artwork=await frame_artwork(s,product,item.variant_id)
    dimension_source='catalog' if actual_geometry else 'example'
    if not actual_geometry and artwork and artwork['outline_available']:
        left,right=(artwork['openings'][eye]['box'] for eye in ('R','L'))
        width=(left[2]-left[0]+right[2]-right[0])/2
        b=max(15,min(80,a*(left[3]-left[1]+right[3]-right[1])/2/width))
        dbl=max(0,min(40,a*(right[0]-left[2])/width))
        dimension_source='image_ratio'
    categories=(await s.scalars(select(m.Category).join(m.ProductCategory,m.ProductCategory.category_id==m.Category.id).where(m.ProductCategory.product_id==product.id,m.Category.group_type=='frame_shape').order_by(m.Category.sort_order,m.Category.id))).all()
    shape_code=next((row.code for row in categories if row.code in ('round','cat-eye','rectangle','square')),None)
    shape=next((row for row in (data or {}).get('shapes',[]) if row.get('code')==shape_code and row.get('active') is not False),None)
    points=shape.get('points',[]) if shape else []
    points=[point for point in points if isinstance(point,list) and len(point)==2 and all(number(value) is not None for value in point)]
    by_eye={eye:artwork['openings'][eye]['points'] for eye in ('R','L')} if artwork and artwork['outline_available'] else None
    if by_eye:points=by_eye['R']
    rx=await prescription_payload(s,item.prescription_id) if item.prescription_id else {}
    rx=rx or {}
    eyes=prescription_eyes(rx)
    entered=supplied_eyes(rx)
    has_numbers=any(value is not None for eye in entered.values() for value in eye.values())
    unsupported=bool(eyes and any(eye['add']!=0 for eye in eyes.values())) or bool(mapping.get('sku_id') and mapping.get('design')=='illustration')
    mode='prescription' if eyes and not unsupported else 'unavailable' if has_numbers else 'plano'
    if mode=='unavailable':eyes=entered
    elif mode=='plano':eyes={side:{'sph':0,'cyl':0,'axis':0,'add':0} for side in ('R','L')}
    pd_r,pd_l=number(rx.get('pd_right')),number(rx.get('pd_left'))
    total=number(rx.get('pd_total',rx.get('pd')))
    pd_source='per_eye'
    if pd_r is None or pd_l is None:
        pd_r=pd_l=total/2 if total is not None and total>0 else (a+dbl)/2
        pd_source='split_total' if total is not None and total>0 else 'centered'
    if not(1<=pd_r<=80 and 1<=pd_l<=80):pd_r=pd_l=(a+dbl)/2;pd_source='centered'
    centers={'R':{'x':(a+dbl)/2-pd_r,'y':0},'L':{'x':pd_l-(a+dbl)/2,'y':0}}
    # Screen the actual outline when supplied. The default follows the original
    # viewer's superellipse; raw outlines are conservative before smoothing.
    optical_profiles={}
    for side in ('R','L'):
        outline=by_eye[side] if by_eye else points if len(points)>=3 else [[math.copysign(abs(math.cos(i*math.tau/80))**.65,math.cos(i*math.tau/80)),math.copysign(abs(math.sin(i*math.tau/80))**.65,math.sin(i*math.tau/80))] for i in range(80)]
        min_x,max_x=min(point[0] for point in outline),max(point[0] for point in outline)
        min_y,max_y=min(point[1] for point in outline),max(point[1] for point in outline)
        if max_x<=min_x or max_y<=min_y:outline=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];min_x=min_y=-.5;max_x=max_y=.5
        outline=[((point[0]-(min_x+max_x)/2)/(max_x-min_x)*a,(point[1]-(min_y+max_y)/2)/(max_y-min_y)*b) for point in outline]
        required=2*max(math.hypot((x if by_eye or side=='R' else -x)-centers[side]['x'],y-centers[side]['y']) for x,y in outline)+2
        optical_profiles[side]=select_profile(data,variant,eyes[side],required) if data and variant and mode!='unavailable' else None
    source_eligible=all(value is not None for value in optical_profiles.values())
    if not source_eligible:optical_profiles={side:{} for side in ('R','L')}
    notices=[]
    if mode=='prescription' and not source_eligible:notices.append('Perkiraan dasar mengikuti angka resep Anda; data bahan lensa khusus belum dapat dicocokkan.')
    if not actual_geometry:notices.append('Ukuran frame masih perkiraan. Ketebalan dapat berubah setelah ukuran frame sebenarnya tersedia.')
    if mode=='unavailable':notices.append('Angka resep Anda tetap ditampilkan. Preview ketebalan belum dapat dihitung karena resep belum lengkap atau membutuhkan desain lensa khusus.')
    tint=await s.get(m.CartTinting,item.id)
    # Tinting is a cart join, not a raw simulator tint catalog response.
    from mysql.tinting import cart_tintings
    tinting=(await cart_tintings(s,[item])).get(item.id) if tint else None
    appearance={key:tinting.get(key) for key in ('hex_color','mid_hex_color','bottom_hex_color','kind')} if tinting else None
    return {'mode':mode,'index':number(index.index_value),'frame':{'a':a,'b':b,'dbl':dbl,'actual_dimensions':actual_geometry,'dimension_source':dimension_source,'points':points,'points_by_eye':by_eye,'contour_mode':'vector' if by_eye else shape.get('contourMode','raster') if shape else 'raster','artwork':artwork},
            'eyes':eyes,'optical_centers':centers,'optical_profiles':{side:value or {} for side,value in optical_profiles.items()},'pd_source':pd_source,'appearance':appearance,
            'production_verified':False,'source_eligible':source_eligible,'estimation':'catalog' if source_eligible else 'basic','notices':notices,'simulation_available':mode!='unavailable',
            'notice':'Estimasi berdasarkan ukuran resep tersimpan.' if mode=='prescription' else notices[-1] if mode=='unavailable' else 'Ilustrasi umum menggunakan resep 0.00 / plano; tampilan ini bukan perhitungan ukuran resep pesanan Anda.'}
