"""Stock visibility settings and stock totals use real disposable SQL routes."""
import asyncio
from decimal import Decimal
from mysql import models as m
from mysql.product_display import DEFAULTS, KEY
from models import User
from tests_mysql.test_catalog_sql import sql_client


def test_display_settings_stock_totals_across_catalog_detail_homepage_and_admin():
    async def run():
        async with sql_client() as (client, factory, _):
            async with factory.begin() as s:
                s.add(m.Category(id='stock-lens', group_type='lens_type', code='stock-test', name='Clear', slug='stock-test'))
                await s.flush()
                s.add(m.ProductLensType(product_id='product', lens_type_id='stock-lens', price=Decimal('100')))
                s.add_all([
                    m.ProductVariant(id='other', product_id='product', sku='OTHER', stock=7, reserved=3, is_active=True),
                    m.ProductVariant(id='hidden', product_id='product', sku='HIDDEN', stock=100, reserved=0, is_active=False),
                ])
            expected = {'version': 0, **DEFAULTS}
            assert (await client.get('/api/admin/product-display')).json() == expected
            async with factory() as s:
                assert await s.get(m.Setting, KEY) is None
            for cards, detail in ((True, True), (False, True), (True, False), (False, False)):
                response = await client.put('/api/admin/product-display', json={**expected,
                    'show_stock_on_cards': cards, 'show_stock_on_detail': detail})
                assert response.status_code == 200, response.text
                expected = response.json()
                listing = (await client.get('/api/products')).json()['products']
                product = (await client.get('/api/products/frame')).json()['product']
                homepage = (await client.get('/api/homepage')).json()
                for item in [*listing, product, *homepage['bestsellers'], *homepage['newest']]:
                    assert item['available_stock'] == 12  # 10 - 2 + 7 - 3; disabled variant excluded.
                    assert item['stock_display'] == {'cards': cards, 'detail': detail}
                # Inventory values still enforce buying limits when labels are hidden.
                assert next(v for v in product['variants'] if v['id'] == 'variant')['stock'] == 10
            async with factory() as s:
                row = await s.get(m.Setting, KEY)
                assert row.updated_by == 'admin' and row.value == expected
                assert (await s.get(m.ProductVariant, 'variant')).reserved == 2
            stale = await client.put('/api/admin/product-display', json={'version': 0, **DEFAULTS})
            assert stale.status_code == 409
            for fields in ({'show_stock_on_cards': 'false'}, {'show_stock_on_detail': None},
                           {'version': True}, {'unknown': True}):
                response = await client.put('/api/admin/product-display', json={**expected, **fields})
                assert response.status_code == 422, response.text
            assert (await client.get('/api/admin/product-display')).json() == expected
    asyncio.run(run())


def test_display_settings_require_permissions_but_catalog_is_public():
    async def run():
        async with sql_client() as (client, _, auth):
            body = {'version': 0, **DEFAULTS}
            auth['user'] = User(user_id='admin', name='Staff', role='staff', permissions=['setting.view'])
            assert (await client.get('/api/admin/product-display')).status_code == 200
            assert (await client.put('/api/admin/product-display', json=body)).status_code == 403
            auth['user'].permissions.append('setting.update')
            assert (await client.put('/api/admin/product-display', json=body)).status_code == 200
            auth['user'] = User(user_id='customer', name='Customer', role='customer')
            assert (await client.get('/api/admin/product-display')).status_code == 403
            assert (await client.put('/api/admin/product-display', json={**body, 'version': 1})).status_code == 403
            auth['user'] = None
            detail = await client.get('/api/products/frame')
            assert detail.status_code == 200 and detail.json()['product']['stock_display'] == {'cards': True, 'detail': True}
    asyncio.run(run())
