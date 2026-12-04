"""Type-only optical configuration, old-client rejection, and quote identity."""
import asyncio
import httpx
import pytest
from fastapi import FastAPI,HTTPException
from sqlalchemy import select,func
from auth import current_user
from database import read_session,session_scope
from mysql import models as m
from mysql.product_lenses import replace_prices
from routes_lens_products import router as retired
from routes_tinting import router as configuration
from routes_shopping import router as shopping
from routes_features import router as features
from tests_mysql.sql_helpers import isolated_database
from tests_mysql.commerce_scenarios import seed_commerce_fixture
from tests_mysql.test_integrations import env,adapters,prepared


def client_for(user):
    app=FastAPI();app.dependency_overrides[current_user]=lambda:user
    for router in (retired,configuration,shopping,features):app.include_router(router,prefix='/api')
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test')


async def offer(d):
    async with session_scope() as s:
        kind=await s.scalar(select(m.Category).where(m.Category.group_type=='lens_type',m.Category.code=='single-vision'))
        kind.enable_tinting=True
        await replace_prices(s,await s.get(m.Product,d['frame']),[{'lens_type_id':kind.id,'price':70000}])
        return kind.id


@pytest.mark.parametrize('method,path',[
    ('get','/admin/lens-products'),('post','/admin/lens-products'),('put','/admin/lens-products/archived'),
    ('delete','/admin/lens-products/archived'),('get','/products/frame/optical-options'),
])
def test_retired_lens_price_master_rejects_cached_clients(method,path):
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            async with client_for(d['user']) as c:
                assert (await c.request(method,'/api'+path)).status_code==410
            async with read_session() as s:
                assert float((await s.get(m.LensIndex,d['index'])).additional_price)==50.05
    asyncio.run(run())


def test_atomic_type_recipe_tinting_save_and_rollback():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False,stock=10);type_id=await offer(d)
            body={'product_id':d['frame'],'variant_id':d['vf'],'quantity':2,'lens_type_id':type_id,'prescription':{'notes':'Resep baru'},'tinting_id':'tinting-04s'}
            async with client_for(d['user']) as c:
                assert (await c.post('/api/cart',json={**body,'tinting_id':'missing'})).status_code==409
                async with read_session() as s:assert await s.scalar(select(func.count()).select_from(m.CartItem))==1
                saved=await c.post('/api/cart',json=body);assert saved.status_code==200,saved.text
                identity=saved.json()['id']
                row=next(row for row in (await c.get('/api/cart')).json()['items'] if row['id']==identity)
                assert row['lens_type_id']==type_id and row['lens_index'] is None and row['lens_price']==0 and 'tinting_price' not in row and 'additional_price' not in row['tinting'] and row['subtotal']==140000
                update={'quantity':1,'lens_type_id':type_id,'prescription':{'notes':'Must rollback'},'tinting_id':'missing'}
                assert (await c.patch('/api/cart/'+identity+'/configuration',json=update)).status_code==409
                row=next(row for row in (await c.get('/api/cart')).json()['items'] if row['id']==identity)
                assert row['quantity']==2 and row['prescription']['notes']=='Resep baru'
                for key in ('lens_index_id','lens_product_id','lens_variant_id'):
                    assert (await c.post('/api/cart',json={**body,key:'old'})).status_code==410
    asyncio.run(run())


def test_package_requires_type_and_meaningful_prescription_and_cannot_clear_it():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False,stock=10);type_id=await offer(d)
            async with session_scope() as s:(await s.get(m.Product,d['frame'])).product_type='package'
            async with client_for(d['user']) as c:
                body={'product_id':d['frame'],'variant_id':d['vf'],'quantity':1,'lens_type_id':type_id}
                for rx in (None,{}, {'notes':'  '},{'notes':False},{'od_sph':' '},{'id':'fake'}):
                    response=await c.post('/api/cart',json={**body,'prescription':rx});assert response.status_code==422,response.text
                assert (await c.post('/api/cart',json={**body,'lens_type_id':None,'prescription':{'notes':'Resep'}})).status_code==422
                for rx in ({'notes':'SPH kanan -1, kiri -1'},{'od_sph':0,'os_sph':0}):
                    result=await c.post('/api/cart',json={**body,'prescription':rx});assert result.status_code==200,result.text
                    identity=result.json()['id']
                    endpoint='/api/cart/'+identity+'/configuration'
                    assert (await c.patch(endpoint,json={'quantity':2,'lens_type_id':type_id,'prescription':{}})).status_code==422
                    assert (await c.patch('/api/cart/'+identity+'/prescription',json={})).status_code==422
                    row=next(row for row in (await c.get('/api/cart')).json()['items'] if row['id']==identity)
                    assert row['quantity']==1 and row['lens_type_id']==type_id and row['prescription'] is not None
    asyncio.run(run())


def test_same_price_does_not_keep_quote_valid_after_lens_type_changes(adapters):
    from mysql import integration_services as service
    from mysql.commerce import create_checkout
    async def run():
        async with isolated_database():
            d=await prepared(adapters)
            async with session_scope() as s:
                kinds=(await s.scalars(select(m.Category).where(m.Category.group_type=='lens_type').order_by(m.Category.id).limit(2))).all()
                await replace_prices(s,await s.get(m.Product,d['frame']),[{'lens_type_id':kind.id,'price':1500} for kind in kinds])
                (await s.get(m.CartItem,d['cart'])).lens_type_id=kinds[0].id
                other=kinds[1].id
            option=(await service.shipping_options(d['alice'],d['address'],[d['cart']]))['options'][0]
            async with session_scope() as s:(await s.get(m.CartItem,d['cart'])).lens_type_id=other
            with pytest.raises(HTTPException) as error:await create_checkout(d['alice'],d['req'].model_copy(update={'shipping_quote_id':option['quote_id']}))
            assert error.value.status_code==409
    asyncio.run(run())
