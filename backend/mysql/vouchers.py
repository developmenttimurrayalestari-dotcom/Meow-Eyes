"""Shared voucher eligibility, maximum one benefit of each kind per checkout."""
from decimal import Decimal, ROUND_DOWN
from fastapi import HTTPException
from sqlalchemy import select,func
from . import models as m
from .api import row_dict
from .base import utcnow


def kind(row):
    return 'free_shipping' if row.discount_type=='free_shipping' else row.voucher_type or 'discount'


def codes(req):
    entries=list(getattr(req,'voucher_codes',[]) or [])
    legacy=getattr(req,'voucher_code',None)
    if legacy and legacy.strip().upper() not in {c.strip().upper() for c in entries}: entries.append(legacy)
    if len(entries)>3 or any(not isinstance(c,str) or not c.strip() or len(c)>128 for c in entries):
        raise HTTPException(422,'Maksimal 3 kode voucher yang valid')
    normalized=[c.strip().upper() for c in entries]
    if len(set(normalized))!=len(normalized): raise HTTPException(422,'Kode voucher yang sama tidak boleh dipakai dua kali')
    return sorted(normalized)


async def eligible(s,user,row,subtotal):
    from .commerce import voucher_amount
    from .customer_growth import voucher_eligible
    await voucher_eligible(s,user,row)
    amount,free=voucher_amount(row,subtotal)
    used=await s.scalar(select(func.count()).select_from(m.VoucherRedemption).where(
        m.VoucherRedemption.voucher_id==row.id,m.VoucherRedemption.user_id==user.user_id,
        m.VoucherRedemption.status.in_(('reserved','redeemed'))))
    if (used or 0)>=row.quota_per_user: raise HTTPException(400,'Batas penggunaan voucher untuk akun ini tercapai')
    return amount,free


async def resolve(s,user,req,subtotal,flash=False,*,lock=False):
    selected=codes(req)
    if flash or not selected: return [],Decimal('0'),False
    query=select(m.Voucher).where(func.upper(m.Voucher.code).in_(selected)).order_by(m.Voucher.id)
    rows=(await s.scalars(query.with_for_update() if lock else query)).all()
    if len(rows)!=len(selected): raise HTTPException(404,'Voucher tidak ditemukan')
    seen=set();discount=Decimal('0');free=False
    for row in rows:
        category=kind(row)
        if category in seen: raise HTTPException(422,'Hanya satu voucher per jenis. Hapus voucher '+category+' yang sudah dipilih.')
        seen.add(category)
        amount,is_free=await eligible(s,user,row,subtotal)
        if category=='discount': discount=amount
        if category=='free_shipping': free=is_free
    return list(rows),discount,free


async def cashback_snapshot(s,rows,base):
    from .points import settings
    from .commerce import money
    config=await settings(s)
    snapshots=[]
    for row in rows:
        amount=Decimal('0')
        if kind(row)=='cashback':
            amount=base*row.discount_value/100 if row.discount_type=='percent' else row.discount_value
            if row.max_discount is not None: amount=min(amount,row.max_discount)
            amount=money(max(Decimal('0'),min(base,amount)))
        snapshots.append({'voucher_id':row.id,'voucher_type':kind(row),'code':row.code,'name':row.name,
            'cashback_amount':amount,'cashback_points':int((amount/config.rate).to_integral_value(rounding=ROUND_DOWN)),
            'rate_snapshot':config.rate,'rate_version':config.version,'expiry_days':row.cashback_expiry_days})
    return snapshots


async def choices(s,user,items,code=None):
    subtotal=sum((item.subtotal for item in items),Decimal('0'))
    flash=any(item.has_flash for item in items)
    now=utcnow()
    rows=(await s.scalars(select(m.Voucher).where(m.Voucher.is_active.is_(True),m.Voucher.start_at<=now,
        m.Voucher.end_at>now,m.Voucher.used_count<m.Voucher.quota).order_by(m.Voucher.end_at,m.Voucher.id).limit(200))).all()
    if code:
        extra=await s.scalar(select(m.Voucher).where(func.upper(m.Voucher.code)==code.strip().upper()))
        if extra and extra.id not in {row.id for row in rows}: rows.append(extra)
    grants=set((await s.scalars(select(m.VoucherGrant.voucher_id).where(m.VoucherGrant.user_id==user.user_id))).all())
    result=[]
    for row in rows:
        if row.audience=='referral' and row.id not in grants: continue
        reason=None
        try:
            if flash: raise HTTPException(400,'Voucher tidak dapat digabung dengan Flash Sale')
            await eligible(s,user,row,subtotal)
        except HTTPException as exc: reason=str(exc.detail)
        result.append({**row_dict(row),'voucher_type':kind(row),'eligible':reason is None,'eligibility_reason':reason})
    return {'vouchers':result,'available_count':sum(row['eligible'] for row in result),'subtotal':float(subtotal)}
