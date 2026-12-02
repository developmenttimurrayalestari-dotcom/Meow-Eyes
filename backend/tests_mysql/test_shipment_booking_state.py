"""Booking acceptance and AWB assignment must remain distinct and durable."""
import asyncio
import pytest
from fastapi import HTTPException
from database import read_session,session_scope
from integrations.common import ProviderError
from mysql import models as m
from mysql import integration_services as service
from mysql.api import order_dict
from mysql.commerce import create_checkout
from tests_mysql.commerce_scenarios import seed_commerce_fixture
from tests_mysql.sql_helpers import isolated_database
from tests_mysql.test_integrations import env,adapters  # noqa: F401


async def create_cod(adapters):
    d=await seed_commerce_fixture(bundle=False,quantity=1)
    async with session_scope() as s:
        address=await s.get(m.Address,d['address'])
        address.district,address.subdistrict='Gambir','Cideng'
    options=await service.shipping_options(d['alice'],d['address'],[d['cart']],payment_mode='cod')
    quote=options['options'][0]
    request=d['req'].model_copy(update={'payment_mode':'cod','shipping_quote_id':quote['quote_id'],'courier_code':quote['courier_code'],'service_code':quote['service_code']})
    return await create_checkout(d['alice'],request,'cod-awaiting-awb')


def test_accepted_cod_without_awb_is_created_and_never_posts_a_second_booking(adapters,monkeypatch):
    _,everpro=adapters
    original=everpro.order_detail
    async def temporarily_unavailable(*args):
        raise ProviderError('everpro','network_error',503,uncertain=True)
    monkeypatch.setattr(everpro,'order_detail',temporarily_unavailable)
    async def run():
        async with isolated_database():
            result=await create_cod(adapters)
            order=result['order']
            assert not result.get('payment_error')
            assert order['shipment_booking_state']=='created' and not order['tracking_number']
            assert order['shipment_status']=='created' and len(everpro.bookings)==1
            async with read_session() as s:
                reopened=await order_dict(s,await s.get(m.Order,order['id']))
                assert reopened['shipment_booking_state']=='created'
            with pytest.raises(HTTPException):await service.book_shipment(order['id'])
            assert len(everpro.bookings)==1
            monkeypatch.setattr(everpro,'order_detail',original)
            recovered=await service.refresh_shipment(order['id'])
            assert recovered['order']['tracking_number'] and recovered['order']['shipment_booking_state']=='created'
            assert len(everpro.bookings)==1
    asyncio.run(run())


def test_booking_response_awb_is_saved_even_if_tracking_is_unavailable(adapters,monkeypatch):
    _,everpro=adapters
    original=everpro.create_shipment
    async def with_awb(payload):
        result=await original(payload)
        return {**result,'awb_number':'DIRECT-AWB-001'}
    async def temporarily_unavailable(*args):
        raise ProviderError('everpro','network_error',503,uncertain=True)
    monkeypatch.setattr(everpro,'create_shipment',with_awb)
    monkeypatch.setattr(everpro,'tracking',temporarily_unavailable)
    async def run():
        async with isolated_database():
            result=await create_cod(adapters)
            order=result['order']
            assert not result.get('payment_error')
            assert order['tracking_number']=='DIRECT-AWB-001'
            assert order['shipment_booking_state']=='created'
            async with read_session() as s:
                shipment=await s.get(m.Shipment,order['shipment_id'])
                assert shipment.tracking_number=='DIRECT-AWB-001'
            assert len(everpro.bookings)==1
    asyncio.run(run())


def test_authentication_rejection_is_distinct_from_an_uncertain_remote_booking(adapters,monkeypatch):
    _,everpro=adapters
    async def unauthenticated(*args):
        raise ProviderError('everpro','authentication_failed',503)
    monkeypatch.setattr(everpro,'create_shipment',unauthenticated)
    async def run():
        async with isolated_database():
            result=await create_cod(adapters)
            assert result.get('payment_error')
            assert result['order']['shipment_booking_state']=='rejected'
            assert not result['order']['tracking_number'] and not everpro.bookings
    asyncio.run(run())
