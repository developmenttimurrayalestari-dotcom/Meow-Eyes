"""Admin display adjustments never overwrite transaction-derived sales."""
import asyncio
from sqlalchemy import select
from mysql import models as m
from tests_mysql.test_catalog_sql import sql_client


def test_admin_can_set_replace_and_clear_adjustment_without_changing_transaction_sales():
    async def run():
        async with sql_client() as (client, factory, _):
            async with factory.begin() as s:
                (await s.get(m.Product, 'product')).sold_count = 12
            for adjustment, expected in ((100, 112), (100, 112), (35, 47), (0, 12)):
                response = await client.put('/api/admin/products/product', json={'sold_count_adjustment': adjustment})
                assert response.status_code == 200, response.text
                admin = (await client.get('/api/admin/products/product')).json()['product']
                assert admin['sold_count'] == 12 and admin['sold_count_adjustment'] == adjustment
                public = (await client.get('/api/products/frame')).json()['product']
                assert public['sold_count'] == expected
            await client.put('/api/admin/products/product', json={'sold_count_adjustment': 100})
            await client.put('/api/admin/products/product', json={'name': 'New name'})
            assert (await client.get('/api/products/frame')).json()['product']['sold_count'] == 112
            body = {'name': 'New product', 'description': 'Description', 'price': 100, 'main_image': '/frame.png'}
            created = await client.post('/api/admin/products', json={**body, 'sold_count_adjustment': 60})
            assert created.status_code == 200, created.text
            assert created.json()['product']['sold_count'] == 0
            assert created.json()['product']['sold_count_adjustment'] == 60
            new_slug = created.json()['product']['slug']
            assert (await client.get('/api/products/' + new_slug)).json()['product']['sold_count'] == 60
            default = await client.post('/api/admin/products', json={**body, 'name': 'Default adjustment'})
            assert default.status_code == 200 and default.json()['product']['sold_count_adjustment'] == 0
            for invalid in (-1, 1.5, True, None, 2147483648):
                for method, url in ((client.post, '/api/admin/products'), (client.put, '/api/admin/products/product')):
                    rejected = await method(url, json={**body, 'sold_count_adjustment': invalid})
                    assert rejected.status_code == 422, rejected.text
            async with factory() as s:
                row = await s.get(m.Product, 'product')
                assert row.sold_count == 12 and row.sold_count_adjustment == 100
    asyncio.run(run())


def test_public_catalog_homepage_related_products_and_bestseller_order_use_total_sold():
    async def run():
        async with sql_client() as (client, factory, _):
            async with factory.begin() as s:
                source = await s.get(m.Product, 'product')
                source.sold_count, source.sold_count_adjustment = 12, 100
                s.add(m.Product(id='other', name='Other', slug='other', sku='OTHER', description='Description',
                    price=100, main_image='/frame.png', primary_category_id=source.primary_category_id, sold_count=20))
            listing = (await client.get('/api/products', params={'sort': 'bestseller'})).json()['products']
            assert [(row['id'], row['sold_count']) for row in listing] == [('product', 112), ('other', 20)]
            homepage = (await client.get('/api/homepage')).json()
            assert [(row['id'], row['sold_count']) for row in homepage['bestsellers']] == [('product', 112), ('other', 20)]
            assert next(row for row in homepage['newest'] if row['id'] == 'product')['sold_count'] == 112
            related = (await client.get('/api/products/other')).json()['related']
            assert next(row for row in related if row['id'] == 'product')['sold_count'] == 112
            async with factory() as s:
                assert (await s.get(m.Product, 'product')).sold_count == 12
    asyncio.run(run())
