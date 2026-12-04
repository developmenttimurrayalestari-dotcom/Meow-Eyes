import asyncio
from decimal import Decimal
import pytest
from sqlalchemy import select
from database import read_session,session_scope
from mysql import models as m
from mysql.check_integrity import load_storefront_update_revisions
from mysql.commerce import priced_cart,create_checkout
from mysql.api import products_dict
from mysql.features import public_products,effective_catalog_price
from mysql.product_lenses import replace_prices
from models import User
from routes_admin import router as admin
from routes_shopping import router as shopping
from tests_mysql.test_december_updates import client
from tests_mysql.commerce_scenarios import seed_commerce_fixture
from tests_mysql.sql_helpers import isolated_database

@pytest.fixture(autouse=True)
def providers(monkeypatch):
 for k,v in {'APP_ENV':'test','PAYMENT_PROVIDER':'mock','ENABLE_MOCK_PAYMENTS':'1','SHIPPING_PROVIDER':'mock'}.items():monkeypatch.setenv(k,v)

async def migrate(factory):
 async with factory() as s:
  await (await s.connection()).run_sync(load_storefront_update_revisions()[-1].backfill);await s.commit()

def test_migration_preserves_assigned_prices_copies_unconfigured_prices_and_clears_independent_values():
 async def run():
  async with isolated_database() as factory:
   d=await seed_commerce_fixture(bundle=False)
   async with session_scope() as s:
    kind=await s.scalar(select(m.Category).where(m.Category.group_type=='lens_type',m.Category.code=='single-vision'))
    s.add(m.ProductCategory(product_id=d['frame'],category_id=kind.id))
    (await s.get(m.Product,d['frame'])).discount_price=Decimal('900')
    (await s.get(m.ProductVariant,d['vf'])).price_override=1
   await migrate(factory)
   async with read_session() as s:
    price=await s.get(m.ProductLensType,(d['frame'],kind.id));assert price.price==Decimal('1000.10') and price.discount_price==900
    p=await s.get(m.Product,d['frame']);assert p.price==0 and p.discount_price is None
    assert (await s.get(m.ProductVariant,d['vf'])).price_override is None
    plain=await s.scalar(select(m.Category).where(m.Category.code=='frame-only',m.Category.group_type=='lens_type'))
    assert (await s.get(m.ProductLensType,(d['lens'],plain.id))).price==Decimal('200.20')
   async with session_scope() as s:
    await replace_prices(s,await s.get(m.Product,d['frame']),[{'lens_type_id':kind.id,'price':5000,'discount_price':4000}])
   await migrate(factory)
   async with read_session() as s:assert (await s.get(m.ProductLensType,(d['frame'],kind.id))).price==5000
 asyncio.run(run())

def test_create_update_api_accepts_only_type_prices_and_cannot_enable_unpriced_product():
 async def run():
  async with isolated_database():
   d=await seed_commerce_fixture(bundle=False)
   async with read_session() as s:kind=await s.scalar(select(m.Category.id).where(m.Category.group_type=='lens_type').limit(1))
   async with client(User(user_id=d['admin'],name='Admin',role='super_admin'),admin) as c:
    body={'name':'New priced frame','description':'Description','main_image':'/frame.png','lens_type_prices':[{'lens_type_id':kind,'price':5000,'discount_price':4000}]}
    for key in ('price','discount_price','flash_sale_price'):
     assert (await c.post('/api/admin/products',json={**body,key:100})).status_code==422
    assert (await c.post('/api/admin/products',json={**body,'lens_type_prices':[]})).status_code==422
    response=await c.post('/api/admin/products',json=body);assert response.status_code==200,response.text
    p=response.json()['product'];assert p['price']==5000 and p['discount_price']==4000
    assert (await c.put('/api/admin/products/'+p['id'],json={'price':1})).status_code==422
    assert (await c.put('/api/admin/products/'+p['id'],json={'lens_type_prices':[]})).status_code==422
    async with read_session() as s:
     assert (await s.get(m.Product,p['id'])).price==0
     assert (await s.get(m.ProductLensType,(p['id'],kind))).price==5000
 asyncio.run(run())

def test_cart_catalog_flash_and_order_share_type_price_and_ignore_injected_legacy_values():
 from mysql.base import utcnow
 from datetime import timedelta
 async def run():
  async with isolated_database() as factory:
   d=await seed_commerce_fixture(bundle=False)
   await migrate(factory)
   async with session_scope() as s:
    plain=await s.scalar(select(m.Category).where(m.Category.group_type=='lens_type',m.Category.code=='frame-only'))
    await replace_prices(s,await s.get(m.Product,d['frame']),[{'lens_type_id':plain.id,'price':5000,'discount_price':4000}])
    (await s.get(m.Product,d['frame'])).price=999999
    (await s.get(m.ProductVariant,d['vf'])).price_override=1
    sale=m.FlashSale(id='sale',name='Sale',start_at=utcnow()-timedelta(days=1),end_at=utcnow()+timedelta(days=1));s.add(sale);await s.flush()
    s.add(m.FlashSaleCategory(flash_sale_id='sale',category_id=plain.id,discount_type='percent',discount_value=60,quota_per_product=10));await s.flush()
    s.add(m.FlashSaleItem(id='offer',flash_sale_id='sale',product_id=d['frame'],source_category_id=plain.id,flash_price=2000,quota=10))
   async with read_session() as s:
    rows,_=await priced_cart(s,d['alice']);assert rows[0].frame_price==2000 and rows[0].subtotal==4000
    p=(await public_products(s,[await s.get(m.Product,d['frame'])]))[0]
    assert p['price']==5000 and p['flash_sale_price']==2000 and p['discount_price'] is None
    assert await s.scalar(select(effective_catalog_price()).select_from(m.Product).where(m.Product.id==d['frame']))==2000
   order=(await create_checkout(d['alice'],d['req']))['order'];assert order['subtotal']==4000
   assert order['items'][0]['lens_type_price']['lens_type_id']==plain.id
 asyncio.run(run())

def test_unpriced_product_cannot_use_a_legacy_base_value_or_variant_override():
 from fastapi import HTTPException
 async def run():
  async with isolated_database():
   d=await seed_commerce_fixture(bundle=False)
   async with read_session() as s:
    with pytest.raises(HTTPException) as error:await priced_cart(s,d['alice'])
    assert error.value.status_code==422
    data=(await products_dict(s,[await s.get(m.Product,d['frame'])]))[0]
    assert data['price'] is None and not data['has_active_price']
 asyncio.run(run())

def test_frame_only_cart_and_addon_use_relational_prices_without_a_lens_form():
 async def run():
  async with isolated_database() as factory:
   d=await seed_commerce_fixture(bundle=False)
   await migrate(factory)
   async with session_scope() as s:
    (await s.get(m.Product,d['lens'])).sale_role='add_on'
    (await s.get(m.Product,d['lens'])).price=999999
    (await s.get(m.ProductVariant,d['vl'])).price_override=1
   async with client(d['user'],shopping) as c:
    result=await c.post('/api/cart',json={'product_id':d['frame'],'variant_id':d['vf'],'quantity':1,'addons':[{'product_id':d['lens'],'variant_id':d['vl']}]})
    assert result.status_code==200,result.text
    row=next(row for row in (await c.get('/api/cart')).json()['items'] if row['id']==result.json()['id'])
    assert row['unit_price']==1200.30 and row['lens_type']['frame_only'] and row['lens_type_id']
    assert row['addon_price']==200.20
 asyncio.run(run())
