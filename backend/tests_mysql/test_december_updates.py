"""End-to-end SQL invariants for December catalogue, account and promotion updates."""
import asyncio
from datetime import timedelta
from decimal import Decimal
import hashlib
import httpx
import pytest
from fastapi import FastAPI,HTTPException
from sqlalchemy import select,func
from auth import current_user,verify_secret
from database import session_scope,read_session
from models import User
from mysql import models as m
from mysql.base import utcnow
from mysql.commerce import priced_cart,create_checkout,checkout_quote,expire_order,confirm_mock_payment
from mysql.product_lenses import replace_prices
from mysql.lenses import replace_index_types
from tests_mysql.sql_helpers import isolated_database
from tests_mysql.commerce_scenarios import seed_commerce_fixture


@pytest.fixture(autouse=True)
def providers(monkeypatch):
    for key,value in {'APP_ENV':'test','ENABLE_MOCK_PAYMENTS':'1','PAYMENT_PROVIDER':'mock','SHIPPING_PROVIDER':'mock'}.items():monkeypatch.setenv(key,value)


def client(user,*routers):
    app=FastAPI();app.dependency_overrides[current_user]=lambda:user
    for router in routers:app.include_router(router,prefix='/api')
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test')


async def matrix(d):
    async with session_scope() as s:
        kind=await s.scalar(select(m.Category).where(m.Category.code=='single-vision',m.Category.group_type=='lens_type'))
        kind.enable_tinting=True
        plain=m.Category(id=m.new_id(),group_type='lens_type',code='frame-only',name='Frame Only',slug=m.new_id())
        s.add(plain);await s.flush()
        await replace_index_types(s,d['index'],[kind.id])
        product=await s.get(m.Product,d['frame'])
        await replace_prices(s,product,[{'lens_type_id':kind.id,'price':5000,'discount_price':4000},{'lens_type_id':plain.id,'price':2500}])
        cart=await s.get(m.CartItem,d['cart']);cart.lens_type_id=kind.id;cart.lens_index_id=d['index']
        return kind.id,plain.id


def test_all_inclusive_prices_are_authoritative_and_order_snapshots_are_immutable():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            kind,plain=await matrix(d)
            async with read_session() as s:
                rows,_=await priced_cart(s,d['alice'])
                assert rows[0].frame_price==4000 and rows[0].lens_price==0 and rows[0].subtotal==8000
            result=await create_checkout(d['alice'],d['req']);order=result['order']
            assert order['items'][0]['lens_type_price']['price']==5000
            assert order['items'][0]['lens_type_price']['discount_price']==4000
            assert order['items'][0]['components'][0]['index_surcharge']==0
            async with session_scope() as s:(await s.get(m.ProductLensType,(d['frame'],kind))).price=Decimal('9999')
            async with read_session() as s:
                row=await s.get(m.OrderItemLensPrice,order['items'][0]['id'])
                assert row.price==5000 and row.unit_price==4000
    asyncio.run(run())


def test_server_requires_matching_type_and_index_and_frame_only_bypasses_package_recipe():
    from routes_shopping import router
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            kind,plain=await matrix(d)
            async with session_scope() as s:(await s.get(m.Product,d['frame'])).product_type='package'
            async with client(d['user'],router) as c:
                base={'product_id':d['frame'],'variant_id':d['vf'],'quantity':1}
                assert (await c.post('/api/cart',json=base)).status_code==422
                assert (await c.post('/api/cart',json={**base,'lens_type_id':kind,'lens_index_id':d['index']})).status_code==422
                assert (await c.post('/api/cart',json={**base,'lens_type_id':plain,'lens_index_id':d['index']})).status_code==422
                assert (await c.post('/api/cart',json={**base,'lens_type_id':plain,'tinting_id':'tinting-04s'})).status_code==422
                response=await c.post('/api/cart',json={**base,'lens_type_id':plain})
                assert response.status_code==200,response.text
                item=next(row for row in (await c.get('/api/cart')).json()['items'] if row['id']==response.json()['id'])
                assert item['unit_price']==2500 and item['lens_index'] is None
    asyncio.run(run())


def test_disabled_tinting_is_rejected_even_if_requested_directly():
    from routes_shopping import router
    from routes_tinting import router as tinting
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            kind,_=await matrix(d)
            async with session_scope() as s:(await s.get(m.Category,kind)).enable_tinting=False
            async with client(d['user'],router,tinting) as c:
                result=await c.post('/api/cart',json={'product_id':d['frame'],'variant_id':d['vf'],'quantity':1,'lens_type_id':kind,
                    'lens_index_id':d['index'],'tinting_id':'tinting-04s'})
                assert result.status_code==422
                assert (await c.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-04s'})).status_code==422
    asyncio.run(run())


def test_reclassified_package_keeps_its_old_cart_row_editable_but_blocks_checkout():
    from routes_shopping import router
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            _,plain=await matrix(d)
            async with session_scope() as s:
                product=await s.get(m.Product,d['frame']);product.product_type='package'
                await replace_prices(s,product,[{'lens_type_id':plain,'price':2500}])
                (await s.get(m.CartItem,d['cart'])).lens_type_id=None
            async with client(d['user'],router) as c:
                response=await c.get('/api/cart');assert response.status_code==200
                row=response.json()['items'][0]
                assert row['id']==d['cart'] and row['configuration_error']
            async with read_session() as s:
                with pytest.raises(HTTPException):await priced_cart(s,d['alice'],[d['cart']])
    asyncio.run(run())


async def vouchers(d):
    async with session_scope() as s:
        row=await s.get(m.Voucher,d['voucher']);row.discount_type='nominal';row.discount_value=Decimal('100');row.min_purchase=0
        now=utcnow()
        for code,kind in [('CASH','cashback'),('SHIP','free_shipping'),('OTHER','discount')]:
            s.add(m.Voucher(id=code,code=code,name=code,voucher_type=kind,discount_type='free_shipping' if kind=='free_shipping' else 'percent',discount_value=10,
                quota=10,quota_per_user=1,min_purchase=0,start_at=now-timedelta(days=1),end_at=now+timedelta(days=1),is_active=True))
        return [row.code,'CASH','SHIP']


def test_multi_vouchers_totals_duplicate_types_quota_reservation_and_release():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            codes=await vouchers(d)
            req=d['req'].model_copy(update={'voucher_codes':codes})
            async with session_scope() as s:
                user=await s.get(m.User,d['alice'])
                quote=await checkout_quote(s,user,req)
                assert quote.voucher_discount==100 and quote.shipping_cost==0 and quote.total==Decimal('1900.20')
                assert quote.payload()['cashback_points']==1 and quote.payload()['cashback_amount']==190.02
                with pytest.raises(HTTPException) as error:await checkout_quote(s,user,req.model_copy(update={'voucher_codes':[codes[0],'OTHER']}))
                assert error.value.status_code==422
            result=await create_checkout(d['alice'],req)
            assert len(result['order']['vouchers'])==3
            async with read_session() as s:
                assert await s.scalar(select(func.count()).select_from(m.VoucherRedemption))==3
                assert all(row.used_count==1 for row in (await s.scalars(select(m.Voucher).where(m.Voucher.code.in_(codes)))).all())
            await expire_order(result['order']['id'])
            async with read_session() as s:
                assert all(row.used_count==0 for row in (await s.scalars(select(m.Voucher).where(m.Voucher.code.in_(codes)))).all())
                assert all(row.status=='released' for row in (await s.scalars(select(m.VoucherRedemption))).all())
    asyncio.run(run())


def test_cashback_rate_is_snapshotted_and_credited_only_once_after_order_completion():
    from mysql.points import complete_order
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            codes=await vouchers(d)
            result=await create_checkout(d['alice'],d['req'].model_copy(update={'voucher_codes':codes}))
            await confirm_mock_payment(result['order']['order_number'],d['alice'])
            async with session_scope() as s:
                config=await s.get(m.PointSettings,'global');config.rate=Decimal('500');config.version+=1
                order=await s.get(m.Order,result['order']['id']);order.status='completed';order.shipment_status='delivered'
                user=await s.get(m.User,d['alice']);await complete_order(s,user,order);await complete_order(s,user,order)
            async with read_session() as s:
                lots=(await s.scalars(select(m.PointLot).where(m.PointLot.award_key.like('voucher-cashback:%')))).all()
                assert len(lots)==1 and lots[0].rate_snapshot==100 and lots[0].earned==1 and lots[0].expires_at is None
    asyncio.run(run())


def test_voucher_picker_checks_real_cart_subtotal_and_user_audience():
    from routes_shopping import router
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False);await vouchers(d)
            async with session_scope() as s:(await s.get(m.Voucher,'OTHER')).min_purchase=100000
            async with client(d['user'],router) as c:
                response=await c.post('/api/checkout/vouchers',json={'selected_item_ids':[d['cart']],'subtotal':9999999})
                data=response.json();assert data['subtotal']==2000.2 and data['available_count']==3
                other=next(row for row in data['vouchers'] if row['code']=='OTHER')
                assert not other['eligible'] and 'Minimal' in other['eligibility_reason']
    asyncio.run(run())


def test_reset_hash_expiry_one_use_and_session_revocation(monkeypatch):
    from mysql import password_reset as resets
    sent=[];monkeypatch.setattr(resets,'send_password_reset',lambda email,token:sent.append((email,token)))
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            email=d['user'].email
            await resets.issue_reset(email);await resets.issue_reset(email);await resets.issue_reset('missing@example.com')
            assert len(sent)==1
            raw=sent[0][1]
            async with session_scope() as s:
                row=await s.scalar(select(m.PasswordReset));assert row.token_hash==hashlib.sha256(raw.encode()).hexdigest() and row.token_hash!=raw
                s.add(m.UserSession(user_id=d['alice'],token_hash='b'*64,expires_at=utcnow()+timedelta(days=1)))
            await resets.reset_password(raw,'Password-2026')
            with pytest.raises(HTTPException):await resets.reset_password(raw,'Another-2026')
            async with read_session() as s:
                assert verify_secret('Password-2026',(await s.get(m.User,d['alice'])).password_hash)
                assert (await s.scalar(select(m.UserSession))).revoked_at is not None
            async with session_scope() as s:
                s.add(m.PasswordReset(user_id=d['alice'],token_hash=hashlib.sha256(b'x'*43).hexdigest(),expires_at=utcnow()-timedelta(seconds=1)))
            with pytest.raises(HTTPException):await resets.reset_password('x'*43,'Password-2026')
    asyncio.run(run())


def test_admin_review_without_order_preserves_genuine_purchase_integrity():
    from routes_admin_content import router
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            admin=User(user_id=d['admin'],name='Admin',role='super_admin')
            async with client(admin,router) as c:
                body={'product_id':d['frame'],'user_name':'Reviewer','rating':4,'body':'Review manual','images':['/api/uploads-files/review.png']}
                saved=await c.post('/api/admin/reviews',json=body);assert saved.status_code==200,saved.text
                row=saved.json()['review'];assert row['source']=='admin' and not row['verified_purchase'] and row['order_id'] is None
                assert (await c.post('/api/admin/reviews',json={**body,'verified_purchase':True})).status_code==422
                assert (await c.post('/api/admin/reviews',json={**body,'rating':6})).status_code==422
                async with read_session() as s:
                    product=await s.get(m.Product,d['frame']);assert product.rating_count==1 and product.rating_avg==4
                await c.post('/api/admin/reviews/'+row['id']+'/moderate',json={'action':'hide'})
                async with read_session() as s:assert (await s.get(m.Product,d['frame'])).rating_count==0
            async with client(d['user'],router) as c:assert (await c.post('/api/admin/reviews',json=body)).status_code==403
    asyncio.run(run())
