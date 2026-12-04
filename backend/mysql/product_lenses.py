"""Product-specific, all-inclusive lens prices and treatment eligibility."""
from decimal import Decimal, ROUND_HALF_UP
from fastapi import HTTPException
from sqlalchemy import select
from . import models as m


def frame_only(kind):
    return kind.code.lower().replace('_', '-').replace(' ', '-') in ('frame-only', 'frameonly')


def effective_price(row, flash=None, product=None):
    if flash is not None:
        # Flash sale remains exclusive; apply its percentage to the normal bundle price.
        ratio = min(Decimal('1'), flash.flash_price / product.price) if product.price else Decimal('1')
        return (row.price * ratio).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    return row.discount_price if row.discount_price is not None else row.price


async def replace_prices(s, product, entries):
    if not isinstance(entries, list) or len(entries) > 100:
        raise HTTPException(422, 'Daftar harga Jenis Lensa tidak valid')
    if product.is_active and entries and not any(entry.get('is_active',True) for entry in entries):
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


async def selection(s, product, type_id, index_id=None, *, lock=False):
    query = select(m.ProductLensType, m.Category).join(m.Category, m.Category.id == m.ProductLensType.lens_type_id).where(
        m.ProductLensType.product_id == product.id)
    rows = (await s.execute(query.with_for_update() if lock else query)).all()
    if not rows:
        if type_id: raise HTTPException(422, 'Harga Jenis Lensa belum diatur untuk produk ini')
        return None
    chosen = next(((price, kind) for price, kind in rows if kind.id == type_id and price.is_active and kind.is_active), None)
    if chosen is None: raise HTTPException(422, 'Pilih Jenis Lensa dan harga produk yang tersedia')
    price, kind = chosen
    if frame_only(kind):
        if index_id: raise HTTPException(422, 'Frame Only tidak menggunakan indeks lensa')
    else:
        allowed = await s.scalar(select(m.LensIndexType.lens_index_id).join(m.LensIndex).where(
            m.LensIndexType.category_id == kind.id, m.LensIndex.id == index_id, m.LensIndex.is_active.is_(True)))
        if not allowed: raise HTTPException(422, 'Pilih indeks yang sesuai Jenis Lensa')
    return price, kind


async def tinting_allowed(s, product, type_id=None, index_id=None):
    if type_id:
        kind = await s.get(m.Category, type_id)
        return bool(kind and kind.group_type == 'lens_type' and kind.is_active and kind.enable_tinting and not frame_only(kind))
    if index_id:
        kinds = (await s.scalars(select(m.Category).join(m.LensIndexType, m.LensIndexType.category_id == m.Category.id).where(
            m.LensIndexType.lens_index_id == index_id, m.Category.is_active.is_(True)))).all()
        if kinds: return any(kind.enable_tinting and not frame_only(kind) for kind in kinds)
    # Historical unclassified selections predate the master toggle. They keep
    # their old behaviour; any classified type must explicitly enable tinting.
    return not bool(await s.scalar(select(m.ProductLensType.product_id).where(m.ProductLensType.product_id==product.id).limit(1)))


async def validate_optical(s, product, type_id, index_id, prescription, tinting_id=None, *, lock=False):
    from .lenses import validate_package_configuration
    selected = await selection(s, product, type_id, index_id, lock=lock)
    validate_package_configuration(product, index_id, prescription, frame_only=bool(selected and frame_only(selected[1])))
    if tinting_id and not await tinting_allowed(s, product, type_id, index_id):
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
