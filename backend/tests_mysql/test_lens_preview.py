"""Live SKU joins, private names and customer-owned illustrative previews."""
import asyncio
from copy import deepcopy
import json
import httpx
from fastapi import FastAPI
from sqlalchemy import select
from auth import current_user
from database import session_scope,read_session
from models import User
from mysql import models as m
from mysql.api import order_dict
from mysql.commerce import create_checkout
from mysql.lens_type_simulator import KEY as LINKS_KEY
from integrations import lens_simulator
from routes_lens_products import router as lens_router
from routes_lens_preview import router as preview_router
from routes_shopping import router as cart_router
from routes_admin import router as admin_router
from routes_catalog import router as catalog_router
from routes_tinting import router as configuration_router
from tests_mysql.sql_helpers import isolated_database
from tests_mysql.commerce_scenarios import seed_commerce_fixture


def source():
    return {'skus':[{'id':'private-sku','code':'PRIVATE-CODE','name':'Leinz Secret Lens','active':True,'variants':[{'index':'1.60','enabled':True,'power':{'sphMin':-10,'sphMax':10,'cylMin':-5,'cylMax':0,'addMin':0,'addMax':0},'assignments':[{'supplier':'PRIVATE','productId':'private-material','blankIds':['private-blank']}]}]}],
            'materials':{'products':[{'id':'private-material','supplier':'PRIVATE','name':'Leinz Private Material','index':'1.60','activeForSimulator':True}],
                         'blanks':[{'id':'private-blank','productId':'private-material','diameter':90,'ct':99,'et':99}],
                         'rules':[{'blankId':'private-blank','sphFrom':-10,'sphTo':10,'cylFrom':-5,'cylTo':0,'addFrom':0,'addTo':0}]},'shapes':[]}


async def fixture(monkeypatch):
    data=source()
    async def catalog(**kwargs):return deepcopy(data)
    monkeypatch.setattr(lens_simulator,'catalog',catalog)
    d=await seed_commerce_fixture(bundle=True)
    async with session_scope() as s:
        kind=await s.scalar(select(m.Category).where(m.Category.group_type=='lens_type',m.Category.code=='single-vision'))
        d['type']=kind.id
        s.add(m.ProductCategory(product_id=d['frame'],category_id=kind.id))
        (await s.get(m.CartItem,d['cart'])).lens_type_id=kind.id
        index=await s.get(m.LensIndex,d['index']);index.name='Leinz Internal Name';index.description='Leinz private description'
        eye=await s.scalar(select(m.PrescriptionEye).where(m.PrescriptionEye.prescription_id==d['rx'],m.PrescriptionEye.eye=='left'))
        eye.axis=90
        s.add(m.Setting(key=LINKS_KEY,is_public=False,value={'links':{d['type']:{'sku_id':'private-sku','index':'1.60','design':'single_vision'}}}))
        s.add(m.ProductFrameSpecification(product_id=d['frame'],a=52,b=38,dbl=18,enabled=True,version=1))
    auth={'user':d['user']}
    app=FastAPI();app.dependency_overrides[current_user]=lambda:auth['user']
    for router in (lens_router,preview_router,cart_router,configuration_router,admin_router,catalog_router):app.include_router(router,prefix='/api')
    return d,auth,httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test'),data


def test_owned_preview_uses_actual_prescription_and_does_not_expose_internal_names(monkeypatch):
    async def run():
        async with isolated_database():
            d,auth,client,_=await fixture(monkeypatch)
            async with client:
                result=await client.get('/api/cart/'+d['cart']+'/lens-preview')
                assert result.status_code==200,result.text
                data=result.json()
                assert data['mode']=='prescription' and data['eyes']['R']['sph']==-1.25 and data['eyes']['L']['sph']==-1
                assert data['frame']['a']==52 and data['frame']['actual_dimensions']
                assert data['optical_profiles']['R'].get('minCenterMm',1.5)==1.5  # Raw blank CT/ET is not finished thickness.
                assert data['production_verified'] is False
                for private in ('Leinz','PRIVATE','private-sku','private-material','private-blank','Fixture'):
                    assert private not in result.text
                cart=(await client.get('/api/cart')).json()
                assert 'Leinz' not in json.dumps(cart)
                auth['user']=User(user_id=d['bob'],name='Other')
                assert (await client.get('/api/cart/'+d['cart']+'/lens-preview')).status_code==404
                assert (await client.get('/api/admin/lens-simulator/catalog')).status_code==403
    asyncio.run(run())


def test_photo_notes_missing_frame_and_unsupported_design_use_explicit_plano(monkeypatch):
    async def run():
        async with isolated_database():
            d,_,client,_=await fixture(monkeypatch)
            async with client:
                async with session_scope() as s:
                    rx=await s.get(m.Prescription,d['rx']);rx.notes='Photo instructions only'
                    for eye in (await s.scalars(select(m.PrescriptionEye).where(m.PrescriptionEye.prescription_id==d['rx']))).all():eye.sph=eye.cyl=eye.axis=eye.add=None
                result=(await client.get('/api/cart/'+d['cart']+'/lens-preview')).json()
                assert result['mode']=='plano' and all(eye['sph']==eye['cyl']==0 for eye in result['eyes'].values())
                assert '0.00 / plano' in result['notice']
                async with session_scope() as s:
                    for eye in (await s.scalars(select(m.PrescriptionEye).where(m.PrescriptionEye.prescription_id==d['rx']))).all():eye.sph=-2 if eye.eye=='right' else -3
                    (await s.get(m.ProductFrameSpecification,d['frame'])).enabled=False
                result=(await client.get('/api/cart/'+d['cart']+'/lens-preview')).json()
                assert result['mode']=='prescription' and not result['frame']['actual_dimensions'] and result['eyes']['R']['sph']==-2
                async with session_scope() as s:
                    (await s.get(m.ProductFrameSpecification,d['frame'])).enabled=True
                    (await s.get(m.Setting,LINKS_KEY)).value={'links':{d['type']:{'sku_id':'private-sku','index':'1.60','design':'illustration'}}}
                assert (await client.get('/api/cart/'+d['cart']+'/lens-preview')).json()['mode']=='unavailable'
    asyncio.run(run())


def test_source_unavailable_or_sku_power_outside_limits_preserves_real_prescription(monkeypatch):
    async def run():
        async with isolated_database():
            d,_,client,data=await fixture(monkeypatch)
            async with client:
                data['skus'][0]['variants'][0]['power']['sphMin']=5
                assert (await client.get('/api/cart/'+d['cart']+'/lens-preview')).json()['mode']=='prescription'
                async def unavailable(**kwargs):raise lens_simulator.SimulatorUnavailable('SQL secret must never appear')
                monkeypatch.setattr(lens_simulator,'catalog',unavailable)
                result=await client.get('/api/cart/'+d['cart']+'/lens-preview')
                assert result.status_code==200 and result.json()['mode']=='prescription' and result.json()['eyes']['R']['sph']==-1.25 and 'SQL secret' not in result.text
    asyncio.run(run())


def test_product_configuration_edit_updates_preview_without_sku_mapping_or_frame_spec(monkeypatch):
    async def run():
        async with isolated_database():
            d,_,client,_=await fixture(monkeypatch)
            async with session_scope() as s:
                (await s.get(m.Setting,LINKS_KEY)).value={'links':{}}
                (await s.get(m.ProductFrameSpecification,d['frame'])).enabled=False
            async with client:
                response=await client.patch('/api/cart/'+d['cart']+'/configuration',json={'quantity':1,'variant_id':d['vf'],'lens_type_id':d['type'],'prescription':{'od_sph':-4,'od_cyl':0,'os_sph':-6,'os_cyl':-1,'os_axis':90}})
                assert response.status_code==200,response.text
                result=await client.get('/api/cart/'+d['cart']+'/lens-preview')
                data=result.json()
                assert result.headers['cache-control']=='private, no-store'
                assert data['mode']=='prescription' and data['estimation']=='basic'
                assert data['eyes']['R']['sph']==-4 and data['eyes']['L']['sph']==-6
                assert not data['frame']['actual_dimensions'] and not data['source_eligible']
                assert data['notices'] and 'plano' not in data['notice']
    asyncio.run(run())


def test_incomplete_or_near_addition_keeps_numbers_without_invented_zero_prescription(monkeypatch):
    async def run():
        async with isolated_database():
            d,_,client,_=await fixture(monkeypatch)
            async with client:
                async with session_scope() as s:
                    eye=await s.get(m.PrescriptionEye,(d['rx'],'left'));eye.axis=None
                result=(await client.get('/api/cart/'+d['cart']+'/lens-preview')).json()
                assert result['mode']=='unavailable' and result['eyes']['R']['sph']==-1.25 and not result['simulation_available']
                async with session_scope() as s:
                    eye=await s.get(m.PrescriptionEye,(d['rx'],'left'));eye.axis=90;eye.add=2
                result=(await client.get('/api/cart/'+d['cart']+'/lens-preview')).json()
                assert result['mode']=='unavailable' and result['eyes']['L']['add']==2
    asyncio.run(run())


def test_admin_mapping_validates_live_sku_index_and_keeps_names_private(monkeypatch):
    async def run():
        async with isolated_database():
            d,auth,client,_=await fixture(monkeypatch)
            async with client:
                auth['user']=User(user_id=d['admin'],name='Admin',role='super_admin')
                catalog=(await client.get('/api/admin/lens-simulator/catalog')).json()
                assert catalog['read_only'] and catalog['skus'][0]['name']=='Leinz Secret Lens'
                listing=(await client.get('/api/admin/categories',params={'group_type':'lens_type'})).json()
                item=next(row for row in listing['categories'] if row['id']==d['type'])
                assert item['simulator_sku_id']=='private-sku' and item['simulator_index']=='1.60'
                endpoint='/api/admin/categories/'+d['type']
                body={'name':item['name'],'group_type':'lens_type','simulator_sku_id':'private-sku','simulator_index':'1.67','simulation_design':'single_vision'}
                assert (await client.put(endpoint,json=body)).status_code==422
                body['simulator_index']='1.60'
                assert (await client.put(endpoint,json=body)).status_code==200
                auth['user']=d['user']
                public=(await client.get('/api/products/'+d['frame'])).json()
                assert 'Leinz' not in json.dumps(public) and 'private-sku' not in json.dumps(public)
                async with read_session() as s:
                    setting=await s.get(m.Setting,LINKS_KEY)
                    assert setting.is_public is False
    asyncio.run(run())


def test_customer_order_masks_lens_names_and_admin_preserves_purchase_snapshots(monkeypatch):
    for key,value in {'APP_ENV':'test','ENABLE_MOCK_PAYMENTS':'1','PAYMENT_PROVIDER':'mock','SHIPPING_PROVIDER':'mock'}.items():monkeypatch.setenv(key,value)
    async def run():
        async with isolated_database():
            d,_,client,_=await fixture(monkeypatch)
            await client.aclose()
            order=(await create_checkout(d['alice'],d['req']))['order']
            assert 'Leinz' not in json.dumps(order)
            async with read_session() as s:
                saved=await order_dict(s,await s.get(m.Order,order['id']),private_lenses=True)
                assert saved['items'][0]['lens_type_price']['lens_type_id']==d['type']
                assert all(component['lens_index_id'] is None for row in saved['items'] for component in row['components'])
    asyncio.run(run())
