"""Only safe, saved payment/quote metadata is exposed in order details."""
import asyncio
from datetime import timedelta
from sqlalchemy import select
from database import read_session, session_scope
from mysql import models as m
from mysql.api import order_dict
from mysql.base import utcnow
from mysql.commerce import create_checkout
from tests_mysql.commerce_scenarios import seed_commerce_fixture
from tests_mysql.sql_helpers import isolated_database


def test_order_detail_uses_accepted_quote_and_saved_payment_metadata(monkeypatch):
    for key,value in {'APP_ENV':'test','ENABLE_MOCK_PAYMENTS':'1','PAYMENT_PROVIDER':'mock','SHIPPING_PROVIDER':'mock'}.items():
        monkeypatch.setenv(key,value)
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture()
            saved=(await create_checkout(d['alice'],d['req']))['order']
            now=utcnow()
            async with session_scope() as s:
                quote=m.ShippingQuote(id='historic-quote',user_id=d['alice'],origin_id='13920',destination_id='13630',courier_code='jne',service_code='REG',service_label='Reguler',weight_gram=350,cost=8000,estimated_delivery='1–2 DAY',cart_fingerprint='a'*64,expires_at=now-timedelta(days=1),request_payload={'credential':'never-return-this'},response_payload={'raw':'private'})
                s.add(quote);await s.flush()
                order=await s.get(m.Order,saved['id']);order.shipping_quote_id=quote.id
                payment=await s.scalar(select(m.Payment).where(m.Payment.order_id==order.id))
                payment.channel='BCA';payment.paid_at=now;payment.expires_at=now+timedelta(hours=1)
                (await s.get(m.Product,d['frame'])).price=999999
                (await s.get(m.Product,d['frame'])).weight_gram=9999
            async with read_session() as s:
                result=await order_dict(s,await s.get(m.Order,saved['id']))
                assert result['shipping_details']=={'service_label':'Reguler','weight_gram':350,'estimated_delivery':'1–2 DAY'}
                assert result['payment_channel']=='BCA'
                assert result['payment_paid_at']==now.isoformat()
                assert result['payment_expires_at']==(now+timedelta(hours=1)).isoformat()
                assert result['subtotal']==saved['subtotal'] and result['items']==saved['items']
                assert 'never-return-this' not in str(result) and 'response_payload' not in str(result)
    asyncio.run(run())


def test_old_order_without_payment_or_quote_keeps_nullable_metadata():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            async with session_scope() as s:
                s.add(m.Order(id='legacy-order',order_number='HISTORY-1',user_id=d['alice'],subtotal=100,shipping_courier='jne',shipping_service='REG',shipping_cost=0,total=100))
            async with read_session() as s:
                result=await order_dict(s,await s.get(m.Order,'legacy-order'))
                assert result['shipping_details'] is None
                assert result['payment_channel'] is result['payment_paid_at'] is result['payment_expires_at'] is None
                assert result['total']==100
    asyncio.run(run())
