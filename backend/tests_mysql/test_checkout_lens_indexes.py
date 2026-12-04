"""Retired index APIs cannot mutate data; new checkout snapshots are type-based."""
import asyncio
from decimal import Decimal
import pytest
from sqlalchemy import select,func
from database import read_session,session_scope
from mysql import models as m
from mysql.commerce import create_checkout
from mysql.product_lenses import replace_prices
from tests_mysql.test_optical_features import feature_client
from routes_tinting import router as configuration


@pytest.fixture(autouse=True)
def mock_providers(monkeypatch):
    for key,value in {'APP_ENV':'test','ENABLE_MOCK_PAYMENTS':'1','PAYMENT_PROVIDER':'mock','SHIPPING_PROVIDER':'mock'}.items():monkeypatch.setenv(key,value)


@pytest.mark.parametrize('method,path',[
    ('get','/lens/indexes'),('get','/lens/options-for-frame/product'),('get','/lens/recommended-bundle/product'),
    ('get','/admin/lens/indexes'),('post','/admin/lens/indexes'),('put','/admin/lens/indexes/archived'),('delete','/admin/lens/indexes/archived'),
])
def test_retired_index_apis_return_gone_and_leave_archive_unchanged(method,path):
    async def run():
        async with feature_client(bundle=False) as (client,auth,d,_):
            auth['user']=d['admin_user']
            response=await client.request(method,'/api'+path)
            assert response.status_code==410,response.text
            async with read_session() as s:
                archived=await s.get(m.LensIndex,d['index'])
                assert archived.name=='Thin' and archived.additional_price==Decimal('50.05')
    asyncio.run(run())


def test_frame_only_checkout_has_no_index_fee_and_does_not_reserve_archived_lens_stock():
    async def run():
        async with feature_client(bundle=False) as (client,auth,d,_):
            order=(await create_checkout(d['alice'],d['req']))['order']
            assert order['subtotal']==1000.10
            row=order['items'][0]
            assert row.get('prescription') is None and len(row['components'])==1
            assert row['components'][0]['lens_index_id'] is None and row['components'][0]['index_surcharge']==0
            async with read_session() as s:
                assert (await s.get(m.ProductVariant,d['vl'])).reserved==0
                assert await s.scalar(select(func.count()).select_from(m.StockReservation).where(m.StockReservation.order_id==order['id']))==1
    asyncio.run(run())


def test_selected_type_and_recipe_are_snapshotted_without_legacy_index_relations():
    async def run():
        async with feature_client(bundle=False) as (client,auth,d,_):
            client._transport.app.include_router(configuration,prefix='/api')
            async with session_scope() as s:
                kind=await s.scalar(select(m.Category).where(m.Category.group_type=='lens_type',m.Category.code=='single-vision'))
                await replace_prices(s,await s.get(m.Product,d['frame']),[{'lens_type_id':kind.id,'price':1500}])
                type_id=kind.id
            endpoint='/api/cart/'+d['cart']+'/configuration'
            response=await client.patch(endpoint,json={'quantity':2,'lens_type_id':type_id,'prescription':{'notes':'Ukuran dari profil'}})
            assert response.status_code==200,response.text
            row=response.json()['cart_item'];assert row['lens_price']==0 and row['subtotal']==3000 and row['lens_index'] is None
            order=(await create_checkout(d['alice'],d['req']))['order']
            row=order['items'][0]
            assert row['lens_type_price']['lens_type_id']==type_id and row['prescription']['notes']=='Ukuran dari profil'
            assert len(row['components'])==1 and row['components'][0]['lens_index_id'] is None
            async with session_scope() as s:
                (await s.get(m.ProductLensType,(d['frame'],type_id))).price=9999
                (await s.get(m.LensIndex,d['index'])).additional_price=9999
            async with read_session() as s:
                snapshot=await s.get(m.OrderItemLensPrice,row['id'])
                assert snapshot.price==1500 and snapshot.unit_price==1500
    asyncio.run(run())
