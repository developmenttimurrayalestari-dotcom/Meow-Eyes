import asyncio,json
from decimal import Decimal
import pytest
from sqlalchemy import select
from database import session_scope,read_session
from mysql import models as m
from mysql.check_integrity import load_storefront_update_revisions
from mysql.lens_type_simulator import KEY
from mysql.product_lenses import replace_prices
from tests_mysql.sql_helpers import isolated_database
from tests_mysql.commerce_scenarios import seed_commerce_fixture
from tests_mysql.test_december_updates import client
from routes_shopping import router as shopping
from routes_tinting import router as configuration
from routes_lens_products import router as retired


def test_type_only_cart_configuration_works_without_any_index_master_and_legacy_choices_are_rejected():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            async with session_scope() as s:
                kind=await s.scalar(select(m.Category).where(m.Category.group_type=='lens_type',m.Category.code=='single-vision'))
                await replace_prices(s,await s.get(m.Product,d['frame']),[{'lens_type_id':kind.id,'price':5000,'discount_price':4000}])
                await s.delete(await s.get(m.LensIndex,d['index']))
                type_id=kind.id
            async with client(d['user'],shopping,configuration,retired) as c:
                body={'product_id':d['frame'],'variant_id':d['vf'],'quantity':2,'lens_type_id':type_id}
                response=await c.post('/api/cart',json=body);assert response.status_code==200,response.text
                identity=response.json()['id']
                row=next(item for item in (await c.get('/api/cart')).json()['items'] if item['id']==identity)
                assert row['unit_price']==4000 and row['lens_price']==0 and row['subtotal']==8000 and row['lens_index'] is None
                response=await c.patch('/api/cart/'+identity+'/configuration',json={'quantity':1,'lens_type_id':type_id,'prescription':{'notes':'Baru'}})
                assert response.status_code==200 and response.json()['cart_item']['subtotal']==4000
                for field in ('lens_product_id','lens_variant_id','lens_index_id'):
                    assert (await c.post('/api/cart',json={**body,field:'retired'})).status_code==410
                assert (await c.get('/api/admin/lens-products')).status_code==410
    asyncio.run(run())


def test_migration_copies_only_unambiguous_type_sku_mappings_and_preserves_existing_assignments():
    async def run():
        async with isolated_database() as factory:
            d=await seed_commerce_fixture(bundle=False)
            async with session_scope() as s:
                kinds=(await s.scalars(select(m.Category).where(m.Category.group_type=='lens_type').order_by(m.Category.id).limit(2))).all()
                cid,ambiguous=(kind.id for kind in kinds)
                s.add_all([m.LensIndex(id='extra',name='Extra',index_value='1.67',additional_price=0),m.LensIndex(id='other',name='Other',index_value='1.60',additional_price=0)])
                await s.flush()
                s.add_all([m.LensIndexType(category_id=cid,lens_index_id=d['index']),m.LensIndexType(category_id=ambiguous,lens_index_id='extra'),m.LensIndexType(category_id=ambiguous,lens_index_id='other')])
                s.add(m.Setting(key='catalog.lens_simulator.links',is_public=False,value={'links':{d['index']:{'sku_id':'sku-a','design':'single_vision'},'extra':{'sku_id':'sku-b'},'other':{'sku_id':'sku-c'}}}))
            revision=load_storefront_update_revisions()[-1]
            async with factory() as s:
                connection=await s.connection();await connection.run_sync(revision.migrate_mapping);await s.commit()
            async with read_session() as s:
                row=await s.get(m.Setting,KEY);mapping=row.value['links']
                assert mapping[cid]=={'sku_id':'sku-a','index':'1.60','design':'single_vision'}
                assert ambiguous not in mapping and not row.is_public
            saved={'sku_id':'admin-selected','index':'1.67','design':'illustration'}
            async with session_scope() as s:
                row=await s.get(m.Setting,KEY);row.value={'links':{cid:saved}}
            async with factory() as s:
                connection=await s.connection();await connection.run_sync(revision.migrate_mapping);await s.commit()
            async with read_session() as s:
                assert (await s.get(m.Setting,KEY)).value['links'][cid]==saved
    asyncio.run(run())


def test_migration_requires_review_for_legacy_carts_and_configuration_clears_review(monkeypatch):
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    async def run():
        async with isolated_database() as factory:
            d=await seed_commerce_fixture(bundle=True)
            async with session_scope() as s:
                kind=await s.scalar(select(m.Category).where(m.Category.group_type=='lens_type',m.Category.code=='single-vision'))
                type_id=kind.id
                await replace_prices(s,await s.get(m.Product,d['frame']),[{'lens_type_id':type_id,'price':5000}])
            revision=load_storefront_update_revisions()[-1]
            monkeypatch.setattr(revision.context,'is_offline_mode',lambda:False)
            def upgrade(connection):
                with Operations.context(MigrationContext.configure(connection)):
                    revision.upgrade()
            async with factory() as s:
                connection=await s.connection();await connection.run_sync(upgrade);await s.commit()
            async with read_session() as s:
                cart=await s.get(m.CartItem,d['cart'])
                assert cart.configuration_required and cart.lens_product_id is None and cart.lens_variant_id is None and cart.lens_index_id is None
                assert cart.prescription_id==d['rx']
                assert (await s.get(m.LensIndex,d['index'])).is_active is False
                assert await s.get(m.Product,d['lens'])  # Archived source is retained.
            async with client(d['user'],shopping,configuration) as c:
                rows=(await c.get('/api/cart')).json()['items']
                assert next(row for row in rows if row['id']==d['cart'])['configuration_error']
                response=await c.patch('/api/cart/'+d['cart']+'/configuration',json={'quantity':1,'lens_type_id':type_id,'prescription':{'notes':'Resep setelah migrasi'}})
                assert response.status_code==200,response.text
                assert response.json()['cart_item']['configuration_error'] is None
            async with read_session() as s:
                assert not (await s.get(m.CartItem,d['cart'])).configuration_required
    asyncio.run(run())


def test_unused_type_deletion_removes_archived_index_association_and_private_mapping():
    from models import User
    from routes_admin import router as admin
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            async with session_scope() as s:
                category=m.Category(id='unused-kind',group_type='lens_type',code='unused',name='Unused',slug='unused')
                s.add(category);await s.flush()
                s.add(m.LensIndexType(category_id=category.id,lens_index_id=d['index']))
                s.add(m.Setting(key=KEY,is_public=False,value={'links':{category.id:{'sku_id':'private','index':'1.60','design':'single_vision'}}}))
            async with client(User(user_id=d['admin'],role='super_admin',name='Admin'),admin) as c:
                response=await c.delete('/api/admin/categories/unused-kind');assert response.status_code==200,response.text
            async with read_session() as s:
                assert await s.get(m.Category,'unused-kind') is None
                assert 'unused-kind' not in (await s.get(m.Setting,KEY)).value['links']
                assert await s.get(m.LensIndex,d['index']) is not None
    asyncio.run(run())
