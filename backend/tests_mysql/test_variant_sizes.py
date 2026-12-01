"""Retired size values must not reappear through editing, imports or duplication."""
import asyncio
from io import BytesIO
import pytest
from openpyxl import load_workbook
from sqlalchemy import select
from database import read_session,session_scope
from mysql import models as m
from mysql.commerce import create_checkout,variant_label
from mysql.importer import build_plan
from scripts.clear_variant_sizes import clear_variant_sizes
from tests_mysql.test_catalog_sql import sql_client
from tests_mysql.test_importer import full_export
from tests_mysql.sql_helpers import isolated_database
from tests_mysql.commerce_scenarios import seed_commerce_fixture


@pytest.fixture(autouse=True)
def mock_providers(monkeypatch):
    for key,value in {'APP_ENV':'test','ENABLE_MOCK_PAYMENTS':'1','PAYMENT_PROVIDER':'mock','SHIPPING_PROVIDER':'mock'}.items():
        monkeypatch.setenv(key,value)


def test_product_create_edit_and_duplicate_cannot_keep_legacy_sizes():
    async def run():
        async with sql_client() as (client,factory,_auth):
            async with factory.begin() as s:
                (await s.get(m.ProductVariant,'variant')).size='M'
            old=(await client.get('/api/admin/products/product')).json()['product']
            assert 'size' not in old['variants'][0]
            response=await client.put('/api/admin/products/product',json={'variants':[{'id':'variant','sku':'VARIANT','color':'Silver','size':'XL','stock':10}]})
            assert response.status_code==200,response.text
            async with factory() as s:
                row=await s.get(m.ProductVariant,'variant')
                assert row.size is None and (row.sku,row.stock,row.reserved)==('VARIANT',10,2)
                assert variant_label(row)=='Silver'
            body={'name':'New frame','description':'Description','main_image':'/frame.png','price':100,
                  'variants':[{'sku':'NEW-M','color':'Black','size':'M','stock':5}]}
            created=await client.post('/api/admin/products',json=body)
            assert created.status_code==200,created.text
            variant=created.json()['product']['variants'][0]
            assert 'size' not in variant
            async with factory() as s: assert (await s.get(m.ProductVariant,variant['id'])).size is None
            copied=await client.post('/api/admin/products/product/duplicate')
            assert copied.status_code==200,copied.text
            for item in copied.json()['product']['variants']:
                assert 'size' not in item
                async with factory() as s: assert (await s.get(m.ProductVariant,item['id'])).size is None
    asyncio.run(run())


def test_clear_sizes_is_previewable_idempotent_and_preserves_stock_skus_and_order_snapshots():
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture()
            async with session_scope() as s:
                for row in (await s.scalars(select(m.ProductVariant))).all(): row.size='M'
            order=(await create_checkout(d['alice'],d['req']))['order']
            async with session_scope() as s:
                item=await s.scalar(select(m.OrderItem).where(m.OrderItem.order_id==order['id']))
                item.variant_label='Legacy · M'
                preview=await clear_variant_sizes(s)
                assert preview['affected_variants']==2 and preview['mode']=='preview'
            def stock(row): return (row.id,row.product_id,row.sku,row.color,row.stock,row.reserved,row.is_active)
            async with read_session() as s:
                rows=(await s.scalars(select(m.ProductVariant).order_by(m.ProductVariant.id))).all()
                before=[stock(row) for row in rows]
                assert all(row.size=='M' for row in rows)
            async with session_scope() as s:
                assert (await clear_variant_sizes(s,apply=True))['affected_variants']==2
            async with read_session() as s:
                rows=(await s.scalars(select(m.ProductVariant).order_by(m.ProductVariant.id))).all()
                assert [stock(row) for row in rows]==before and all(row.size is None for row in rows)
                item=await s.scalar(select(m.OrderItem).where(m.OrderItem.order_id==order['id']))
                assert item.variant_label=='Legacy · M' and float((await s.get(m.Order,order['id'])).total)==order['total']
            async with session_scope() as s: assert (await clear_variant_sizes(s,apply=True))['affected_variants']==0
    asyncio.run(run())


def test_legacy_json_import_clears_size_without_mutating_the_source_document():
    documents=full_export()
    documents['products'][0]['variants'][0]['size']='L'
    plan=build_plan(documents)
    variants=[row for row in plan.rows if row.table=='product_variants']
    assert variants and all(row.values['size'] is None for row in variants)
    assert documents['products'][0]['variants'][0]['size']=='L'


def test_excel_template_has_no_size_column_and_legacy_size_columns_are_ignored():
    async def run():
        async with sql_client() as (client,factory,_auth):
            template=await client.get('/api/admin/products/import/template')
            assert template.status_code==200
            workbook=load_workbook(BytesIO(template.content));sheet=workbook.active
            rows=list(sheet.iter_rows(values_only=True));headers=list(rows[0])
            assert 'variant_size' not in headers
            first=dict(zip(headers,rows[1]))
            assert first['variant_price']==250000 and first['variant_stock']==10
            assert first['brand'] is None and first['main_category']=='Frame'
            imported=await client.post('/api/admin/products/import/commit',files={'file':('template.xlsx',template.content)})
            assert imported.status_code==200,imported.text
            extra=sheet.max_column+1;sheet.cell(1,extra,'variant_size')
            for index in range(2,sheet.max_row+1):sheet.cell(index,extra,'M')
            legacy=BytesIO();workbook.save(legacy);workbook.close()
            imported=await client.post('/api/admin/products/import/commit',files={'file':('legacy.xlsx',legacy.getvalue())})
            assert imported.status_code==200,imported.text
            async with factory() as s:
                variants=(await s.scalars(select(m.ProductVariant).where(m.ProductVariant.sku.in_(['BLK','GLD'])))).all()
                assert len(variants)==2 and all(row.size is None for row in variants)
                assert {row.sku:row.stock for row in variants}=={'BLK':10,'GLD':7}
    asyncio.run(run())
