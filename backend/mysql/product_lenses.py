"""Product-specific, all-inclusive lens prices and treatment eligibility."""
from decimal import Decimal, ROUND_HALF_UP
from fastapi import HTTPException
from sqlalchemy import select, func
from . import models as m


def frame_only(kind):
    return kind.code.lower().replace('_', '-').replace(' ', '-') in ('frame-only', 'frameonly', 'tanpa-lensa')


def effective_price(row, flash=None, reference=None):
    if flash is not None:
        rule=getattr(flash,'pricing_rule',None)
        if rule is not None:
            if rule.discount_type=='percent': value=row.price*(Decimal('100')-rule.discount_value)/100
            elif rule.discount_type=='nominal': value=max(Decimal('0'),row.price-rule.discount_value)
            else:value=min(row.price,rule.discount_value)
        else:
            ratio=min(Decimal('1'),flash.flash_price/reference) if reference else Decimal('1')
            value=row.price*ratio
        return value.quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    return row.discount_price if row.discount_price is not None else row.price


async def price_references(s, product_ids):
    if not product_ids:return {}
    return dict((await s.execute(select(m.ProductLensType.product_id,func.min(m.ProductLensType.price))
        .join(m.Category,m.Category.id==m.ProductLensType.lens_type_id).where(
            m.ProductLensType.product_id.in_(product_ids),m.ProductLensType.is_active.is_(True),m.Category.is_active.is_(True))
        .group_by(m.ProductLensType.product_id))).all())


async def attach_flash_rules(s, items):
    ids={item.flash_sale_id for item in items if item.source_category_id}
    rules=(await s.scalars(select(m.FlashSaleCategory).where(m.FlashSaleCategory.flash_sale_id.in_(ids)))).all() if ids else []
    lookup={(rule.flash_sale_id,rule.category_id):rule for rule in rules}
    for item in items:item.pricing_rule=lookup.get((item.flash_sale_id,item.source_category_id))


async def replace_prices(s, product, entries):
    if not isinstance(entries, list) or len(entries) > 100:
        raise HTTPException(422, 'Daftar harga Jenis Lensa tidak valid')
    if product.is_active and not any(entry.get('is_active',True) for entry in entries):
        raise HTTPException(422,'Aktifkan minimal satu harga Jenis Lensa, atau nonaktifkan produk terlebih dahulu')
    current = {row.lens_type_id: row for row in (await s.scalars(select(m.ProductLensType).where(
        m.ProductLensType.product_id == product.id).with_for_update())).all()}
    seen = set()
    for raw in entries:
        cid = raw['lens_type_id']
        if cid in seen: raise HTTPException(422, 'Jenis Lensa duplikat')
        seen.add(cid)
        kind = await s.get(m.Category, cid)
        if not kind or kind.group_type != 'lens_type' or (not kind.is_active and raw.get('is_active', True)):
            raise HTTPException(422, 'Pilih master Jenis Lensa yang aktif')
        price = Decimal(str(raw['price']))
        discount = Decimal(str(raw['discount_price'])) if raw.get('discount_price') is not None else None
        if not price.is_finite() or price < 0 or (discount is not None and (not discount.is_finite() or not 0 <= discount <= price)):
            raise HTTPException(422, 'Harga diskon harus antara 0 dan harga normal')
        row = current.get(cid)
        if row is None:
            row = m.ProductLensType(product_id=product.id, lens_type_id=cid); s.add(row)
        row.price, row.discount_price, row.is_active = price, discount, raw.get('is_active', True)
    for cid, row in current.items():
        if cid not in seen: row.is_active = False
    await s.flush()
    # Keep grouped catalogue filters aligned with enabled price choices.
    from sqlalchemy import delete
    await s.execute(delete(m.ProductCategory).where(m.ProductCategory.product_id == product.id,
        m.ProductCategory.category_id.in_(select(m.Category.id).where(m.Category.group_type == 'lens_type'))))
    s.add_all(m.ProductCategory(product_id=product.id,category_id=raw['lens_type_id']) for raw in entries if raw.get('is_active',True))
    await s.flush()


async def selection(s, product, type_id, index_id=None, *, lock=False, automatic=False, flash=None, reference=None):
    if index_id: raise HTTPException(410,'Pilihan indeks lensa lama sudah dihentikan. Muat ulang halaman produk.')
    query = select(m.ProductLensType, m.Category).join(m.Category, m.Category.id == m.ProductLensType.lens_type_id).where(
        m.ProductLensType.product_id == product.id)
    rows = (await s.execute(query.with_for_update() if lock else query)).all()
    active=[(price,kind) for price,kind in rows if price.is_active and kind.is_active]
    if not active:raise HTTPException(422,'Harga per Jenis Lensa belum tersedia pada produk ini. Hubungi toko.')
    if not type_id:
        if automatic:return min(active,key=lambda pair:(effective_price(pair[0],flash,reference),pair[1].id))
        if product.product_type!='package':
            plain=next((pair for pair in active if frame_only(pair[1])),None)
            if plain:return plain
    chosen = next(((price, kind) for price, kind in rows if kind.id == type_id and price.is_active and kind.is_active), None)
    if chosen is None: raise HTTPException(422, 'Pilih Jenis Lensa dan harga produk yang tersedia')
    return chosen


async def tinting_allowed(s, product, type_id=None):
    if type_id:
        kind = await s.get(m.Category, type_id)
        return bool(kind and kind.group_type == 'lens_type' and kind.is_active and kind.enable_tinting and not frame_only(kind))
    return False


async def validate_optical(s, product, type_id, index_id, prescription, tinting_id=None, *, lock=False):
    from .lenses import validate_package_configuration
    selected = await selection(s, product, type_id, index_id, lock=lock)
    validate_package_configuration(product, type_id, prescription, frame_only=bool(selected and frame_only(selected[1])))
    if tinting_id and not await tinting_allowed(s, product, type_id):
        raise HTTPException(422, 'Tinting tidak diaktifkan pada Jenis Lensa ini')
    return selected


async def prices_payload(s, product_ids, *, private=False):
    result = {pid: [] for pid in product_ids}
    if not result: return result
    rows = (await s.execute(select(m.ProductLensType, m.Category).join(m.Category, m.Category.id == m.ProductLensType.lens_type_id)
        .where(m.ProductLensType.product_id.in_(product_ids)).order_by(m.Category.sort_order, m.Category.id))).all()
    for price, kind in rows:
        if not private and (not price.is_active or not kind.is_active): continue
        result[price.product_id].append({'lens_type_id': kind.id, 'code': kind.code, 'name': kind.name,
            'price': float(price.price), 'discount_price': float(price.discount_price) if price.discount_price is not None else None,
            'is_active': bool(price.is_active and kind.is_active), 'enable_tinting': kind.enable_tinting and not frame_only(kind),
            'frame_only': frame_only(kind)})
    return result


async def options_payload(s,products):
    products=list(products)
    result=await prices_payload(s,[product.id for product in products])
    return result,{product.id:True for product in products}
