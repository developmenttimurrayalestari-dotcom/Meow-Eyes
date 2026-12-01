"""Footer settings are public text with permissioned, versioned admin writes."""
import asyncio
from mysql import models as m
from mysql.footer import DEFAULTS, KEY
from models import User
from tests_mysql.test_catalog_sql import sql_client


def test_footer_defaults_persisted_text_and_conflicts_without_schema_changes():
    async def run():
        async with sql_client() as (client, factory, _):
            expected = {'version': 0, **DEFAULTS}
            assert (await client.get('/api/footer')).json() == expected
            assert (await client.get('/api/admin/footer')).json() == expected
            async with factory() as s:
                assert await s.get(m.Setting, KEY) is None
            changed = {**expected, 'brand_name': 'Toko Kacamata', 'description': 'Baris pertama\nBaris kedua',
                       'copyright': '© {year} Toko Kacamata', 'help_heading': 'Layanan Pelanggan'}
            saved = await client.put('/api/admin/footer', json=changed)
            assert saved.status_code == 200, saved.text
            expected = {**changed, 'version': 1}
            assert saved.json() == expected
            assert (await client.get('/api/footer')).json() == expected
            assert (await client.get('/api/admin/footer')).json() == expected
            async with factory() as s:
                row = await s.get(m.Setting, KEY)
                assert row.updated_by == 'admin' and row.value == expected
            conflict = await client.put('/api/admin/footer', json={**changed, 'brand_name': 'Stale draft'})
            assert conflict.status_code == 409
            assert (await client.get('/api/footer')).json() == expected
            for fields in ({'brand_name': ' '}, {'description': 'x' * 2001}, {'copyright': 'x' * 501},
                           {'help_heading': ''}, {'contact_label': None}, {'version': True}, {'unknown': 'value'}):
                invalid = await client.put('/api/admin/footer', json={**expected, **fields})
                assert invalid.status_code == 422, invalid.text
            hidden = await client.put('/api/admin/footer', json={**expected, 'description': '', 'copyright': ''})
            assert hidden.status_code == 200, hidden.text
            public = (await client.get('/api/footer')).json()
            assert public['description'] == public['copyright'] == '' and public['version'] == 2
            assert set(public) == {'version', *DEFAULTS}
    asyncio.run(run())


def test_footer_staff_view_update_permissions_and_anonymous_public_read():
    async def run():
        async with sql_client() as (client, factory, auth):
            async with factory.begin() as s:
                s.add(m.Setting(key='private-example', value={'secret': 'private-value'}, is_public=False))
            auth['user'] = User(user_id='admin', name='Staff', role='staff', permissions=['setting.view'])
            assert (await client.get('/api/admin/footer')).status_code == 200
            assert (await client.put('/api/admin/footer', json={'version': 0, **DEFAULTS})).status_code == 403
            auth['user'].permissions.append('setting.update')
            assert (await client.put('/api/admin/footer', json={'version': 0, **DEFAULTS})).status_code == 200
            auth['user'] = User(user_id='customer', name='Customer', role='customer')
            assert (await client.get('/api/admin/footer')).status_code == 403
            assert (await client.put('/api/admin/footer', json={'version': 1, **DEFAULTS})).status_code == 403
            auth['user'] = None
            public = await client.get('/api/footer')
            assert public.status_code == 200 and 'private-value' not in public.text
            assert 'updated_by' not in public.json()
    asyncio.run(run())
