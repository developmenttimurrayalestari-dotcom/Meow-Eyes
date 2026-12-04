"""Tinting identification, cart ownership, no surcharges and frozen orders."""
import asyncio
from copy import deepcopy
from decimal import Decimal

from fastapi import FastAPI, HTTPException
import httpx
import pytest
from sqlalchemy import select

from auth import current_user
from database import read_session, session_scope
from models import User
from mysql import models as m, integration_services as service
from mysql.commerce import checkout_quote, create_checkout, priced_cart
from mysql.tinting import DEFAULTS, KEY
from routes_tinting import router
from routes_shopping import router as shopping
from tests_mysql.test_integrations import env, adapters, prepared as prepared_base  # noqa: F401
from tests_mysql.commerce_scenarios import seed_commerce_fixture as seed_fixture
from tests_mysql.sql_helpers import isolated_database

BODY={key:value for key,value in DEFAULTS[0].items() if key!='id'} | {'version':0,'code':'CUSTOM','name':'Custom color'}


async def allow_tinting(d):
    async with session_scope() as s:
        kind=await s.scalar(select(m.Category).where(m.Category.group_type=='lens_type',m.Category.code=='single-vision'))
        kind.enable_tinting=True
        s.add(m.ProductCategory(product_id=d['frame'],category_id=kind.id))
        (await s.get(m.CartItem,d['cart'])).lens_type_id=kind.id
        d['type']=kind.id
    return d


async def seed_commerce_fixture(**kwargs):
    return await allow_tinting(await seed_fixture(**kwargs))


async def prepared(adapters):
    return await allow_tinting(await prepared_base(adapters))


def app_for(user):
    app=FastAPI();app.include_router(router,prefix='/api');app.include_router(shopping,prefix='/api')
    app.dependency_overrides[current_user]=lambda:user
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test')


def test_seed_and_permissioned_color_crud_reject_prices_and_keep_hex_validation_and_versions():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            user=User(user_id=d['admin'],name='Admin',role='super_admin')
            async with app_for(user) as client:
                initial=(await client.get('/api/admin/tinting')).json()
                assert len(initial['items'])==66 and initial['version']==0
                public=(await client.get('/api/tinting')).json()['items']
                assert len(public)==61 and not any('source_note' in item for item in public)
                assert not any('additional_price' in item for item in public+initial['items'])
                assert all('additional_price' not in item for item in DEFAULTS)
                for change in ({'hex_color':'red'},{'hex_color':'url(javascript:bad)'},{'additional_price':-1},
                               {'additional_price':True},{'additional_price':1.5},{'name':' '},
                               {'bottom_hex_color':None},{'requires_sample':True}):
                    response=await client.post('/api/admin/tinting',json={**BODY,**change})
                    assert response.status_code==422,(change,response.text)
                assert (await client.post('/api/admin/tinting',json={**BODY,'code':'01g'})).status_code==422
                created=await client.post('/api/admin/tinting',json=BODY)
                assert created.status_code==200,created.text
                color=next(item for item in created.json()['items'] if item['code']=='CUSTOM')
                updated=await client.put('/api/admin/tinting/'+color['id'],json={**BODY,'version':1,'hex_color':'#123abc'})
                assert updated.status_code==200
                assert next(item for item in updated.json()['items'] if item['id']==color['id'])['hex_color']=='#123ABC'
                assert (await client.put('/api/admin/tinting/'+color['id'],json={**BODY,'version':1})).status_code==409
                assert (await client.delete('/api/admin/tinting/'+color['id'],params={'version':2})).status_code==200
                user.role='customer'
                assert (await client.get('/api/admin/tinting')).status_code==403
                assert (await client.post('/api/admin/tinting',json={**BODY,'version':3})).status_code==403
                user.role='staff';user.permissions=['product.view']
                assert (await client.get('/api/admin/tinting')).status_code==200
                assert (await client.put('/api/admin/tinting/tinting-01g',json={**BODY,'version':3})).status_code==403
    asyncio.run(run())


def test_cart_choice_is_owned_optional_priced_per_quantity_and_never_merges_with_plain_frame(adapters):
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False,quantity=2,stock=10)
            async with app_for(d['user']) as client:
                assert (await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-04s','additional_price':1})).status_code==422
                response=await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-04s'})
                assert response.status_code==200,response.text
                item=response.json()['cart_item']
                assert 'tinting_price' not in item and 'additional_price' not in item['tinting'] and item['quantity']==2
                assert item['subtotal']==float(Decimal('1000.10')*2)
                await client.post('/api/cart',json={'product_id':d['frame'],'variant_id':d['vf'],'quantity':1})
                async with read_session() as s:
                    assert len((await s.scalars(select(m.CartItem).where(m.CartItem.user_id==d['alice']))).all())==2
                assert (await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-42s'})).status_code==409
                removed=await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':None})
                assert removed.json()['cart_item']['tinting'] is None
                assert removed.json()['cart_item']['subtotal']==2000.2
            bob=User(user_id=d['bob'],name='Bob')
            async with app_for(bob) as client:
                assert (await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-04s'})).status_code==404
    asyncio.run(run())


def test_tinting_changes_invalidate_quotes_and_order_retains_color_without_any_surcharge(adapters):
    async def run():
        async with isolated_database():
            d=await prepared(adapters)
            async with app_for(d['user']) as client:
                selected=await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-04g'})
                assert selected.status_code==200,selected.text
                with pytest.raises(HTTPException) as error:
                    await create_checkout(d['alice'],d['req'])
                assert error.value.status_code==409
                option=(await service.shipping_options(d['alice'],d['address'],[d['cart']]))['options'][0]
                req=d['req'].model_copy(update={'shipping_quote_id':option['quote_id']})
                async with read_session() as s:
                    preview=await checkout_quote(s,await s.get(m.User,d['alice']),req)
                    assert 'tinting_subtotal' not in preview.payload()
                    assert preview.subtotal==Decimal('1000.10')
                order=(await create_checkout(d['alice'],req))['order']
                assert order['items'][0]['tinting']['code']=='04G'
                assert 'additional_price' not in order['items'][0]['tinting']
                frozen_total=order['total']
                async with session_scope() as s:
                    values=deepcopy(DEFAULTS)
                    color=next(item for item in values if item['id']=='tinting-04g')
                    color.update(name='Renamed',hex_color='#FF0000',additional_price=99999,is_active=False)
                    s.add(m.Setting(key=KEY,value={'version':1,'items':values},is_public=False))
                async with read_session() as s:
                    from mysql.api import order_dict
                    saved=await order_dict(s,await s.get(m.Order,order['id']))
                    assert saved['items'][0]['tinting']['code']=='04G'
                    assert saved['items'][0]['tinting']['name']=='Black Gradient'
                    assert 'additional_price' not in saved['items'][0]['tinting'] and saved['total']==frozen_total
                    snapshot=await s.get(m.OrderItemTinting,order['items'][0]['id'])
                    assert 'additional_price' not in snapshot.details
                    assert await s.get(m.CartTinting,d['cart']) is None
    asyncio.run(run())


def test_disabled_cart_tinting_stays_visible_and_can_be_removed_without_hiding_product(adapters):
    async def run():
        async with isolated_database():
            d=await prepared(adapters)
            async with app_for(d['user']) as client:
                assert (await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-04s'})).status_code==200
                async with session_scope() as s:
                    values=deepcopy(DEFAULTS)
                    next(item for item in values if item['id']=='tinting-04s')['is_active']=False
                    s.add(m.Setting(key=KEY,value={'version':1,'items':values},is_public=False))
                result=await client.get('/api/cart')
                assert result.status_code==200 and len(result.json()['items'])==1
                assert result.json()['items'][0]['tinting']['is_available'] is False
                with pytest.raises(HTTPException): await service.shipping_options(d['alice'],d['address'],[d['cart']])
                assert (await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':None})).status_code==200
    asyncio.run(run())


def test_different_cart_lines_keep_independent_color_identification_without_charges(adapters):
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False,quantity=2,stock=10)
            async with session_scope() as s:
                (await s.get(m.Product,d['frame'])).product_type='package'
                s.add(m.CartItem(id='second',user_id=d['alice'],product_id=d['frame'],variant_id=d['vf'],lens_type_id=d['type'],quantity=1))
            async with app_for(d['user']) as client:
                assert (await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-04s'})).status_code==200
                assert (await client.patch('/api/cart/second/tinting',json={'tinting_id':'tinting-39s'})).status_code==200
                items=(await client.get('/api/cart')).json()['items']
                assert {item['id']:item['tinting']['code'] for item in items}=={d['cart']:'04S','second':'39S'}
                assert all('tinting_price' not in item for item in items)
                assert sum(item['subtotal'] for item in items)==3000.3
                async with read_session() as s:
                    priced,weight=await priced_cart(s,d['alice'],[d['cart'],'second'])
                    assert sum(item.subtotal for item in priced)==Decimal('3000.30')
                    assert weight==300
    asyncio.run(run())


def test_legacy_master_fee_never_changes_prices_or_invalidates_a_color_identification_quote(adapters):
    async def run():
        async with isolated_database():
            d=await prepared(adapters)
            async with app_for(d['user']) as client:
                await client.patch('/api/cart/'+d['cart']+'/tinting',json={'tinting_id':'tinting-04s'})
                option=(await service.shipping_options(d['alice'],d['address'],[d['cart']]))['options'][0]
                async with session_scope() as s:
                    values=deepcopy(DEFAULTS)
                    next(item for item in values if item['id']=='tinting-04s')['additional_price']=75000
                    s.add(m.Setting(key=KEY,value={'version':1,'items':values},is_public=False))
                req=d['req'].model_copy(update={'shipping_quote_id':option['quote_id']})
                row=(await client.get('/api/cart')).json()['items'][0]
                assert 'tinting_price' not in row and 'additional_price' not in row['tinting']
                assert row['unit_price']==1000.10
                result=await create_checkout(d['alice'],req)
                assert result['order']['subtotal']==1000.10
    asyncio.run(run())


def test_legacy_catalog_and_cart_prices_are_hidden_and_old_choices_remain_identifiable():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False,quantity=2)
            legacy=deepcopy(DEFAULTS)
            for color in legacy:color['additional_price']=999999
            archived=next(color for color in legacy if color['id']=='tinting-04s')
            async with session_scope() as s:
                s.add(m.Setting(key=KEY,value={'version':0,'items':legacy},is_public=False))
                s.add(m.CartTinting(cart_item_id=d['cart'],tinting_id=archived['id'],details=deepcopy(archived)))
            async with app_for(d['user']) as c:
                assert all('additional_price' not in color for color in (await c.get('/api/tinting')).json()['items'])
                row=(await c.get('/api/cart')).json()['items'][0]
                assert row['subtotal']==2000.2 and row['tinting']['code']=='04S'
                assert 'additional_price' not in row['tinting'] and 'tinting_price' not in row
            # The removed choice must remain identifiable from its old snapshot,
            # without reviving any fee from that snapshot.
            async with session_scope() as s:
                setting=await s.get(m.Setting,KEY)
                setting.value={'version':1,'items':[color for color in legacy if color['id']!=archived['id']]}
            async with app_for(d['user']) as c:
                row=(await c.get('/api/cart')).json()['items'][0]
                assert row['tinting']['name']==archived['name'] and row['tinting']['is_available'] is False
                assert 'additional_price' not in row['tinting'] and row['subtotal']==2000.2
            async with app_for(User(user_id=d['admin'],name='Admin',role='super_admin')) as c:
                listing=(await c.get('/api/admin/tinting')).json()
                assert all('additional_price' not in color for color in listing['items'])
                result=await c.post('/api/admin/tinting',json={**BODY,'version':1})
                assert result.status_code==200,result.text
                assert all('additional_price' not in color for color in result.json()['items'])
            async with read_session() as s:
                assert all('additional_price' not in color for color in (await s.get(m.Setting,KEY)).value['items'])
    asyncio.run(run())
