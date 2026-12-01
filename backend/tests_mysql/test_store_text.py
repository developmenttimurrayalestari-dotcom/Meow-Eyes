"""Content cleanup is previewable and preserves product identities and orders."""
import asyncio
import pytest
from sqlalchemy import select
from database import read_session,session_scope
from mysql import models as m
from mysql.store_text import StoreTextReplacement,replace_store_text
from tests_mysql.test_catalog_sql import sql_client
from tests_mysql.sql_helpers import isolated_database
from tests_mysql.commerce_scenarios import seed_commerce_fixture


@pytest.fixture(autouse=True)
def mock_providers(monkeypatch):
    for key,value in {'APP_ENV':'test','ENABLE_MOCK_PAYMENTS':'1','PAYMENT_PROVIDER':'mock','SHIPPING_PROVIDER':'mock'}.items():
        monkeypatch.setenv(key,value)


def test_literal_text_removal_keeps_html_urls_images_and_structure():
    cleaner=StoreTextReplacement('Brand.+')
    html='<p>Frame Brand.+ Premium <a href="/products/Brand.+" title="Brand.+ Info">Brand.+ details</a><img src="/Brand.+.png" alt="Brand.+ frame"/></p>'
    result=cleaner.text(html)
    assert 'Frame Premium' in result and '/products/Brand.+' in result and '/Brand.+.png' in result
    assert 'Brand.+ details' not in result and 'Brand.+ frame' not in result and 'Brand.+ Info' not in result
    assert result.startswith('<p>') and result.endswith('</p>')
    assert cleaner.text('BrandXYZ')=='BrandXYZ'
    with pytest.raises(ValueError): StoreTextReplacement(' ')


def test_preview_then_apply_cleans_owned_content_and_removes_an_empty_brand_without_renaming_it():
    async def run():
        async with sql_client() as (_client,factory,_auth):
            async with factory.begin() as s:
                brand=await s.get(m.Brand,'brand');brand.name='BrandLama'
                product=await s.get(m.Product,'product')
                product.name='BrandLama Aero';product.description='<p>Frame BRANDLAMA premium</p>'
                product.spec={'Merek':'BrandLama','Material':'BrandLama Acetate','sku':'BRANDLAMA-1'}
                product.sold_count,product.sold_count_adjustment=12,100
                (await s.get(m.ProductVariant,'variant')).sku='BRANDLAMA-1'
                s.add(m.CMSPage(id='page',title='Tentang BrandLama',slug='brandlama-about',content='<p>BrandLama store</p>',version=3,status='published'))
                s.add(m.Setting(key='homepage.category_cards',value={'version':4,'items':[{'id':'home-brandlama','title':'BrandLama Series','description':'BrandLama','is_active':True,'link_url':'/category/brandlama','background_image':'/brandlama.png'}]},is_public=False))
                s.add(m.Setting(key='storefront.menus',value={'version':1,'items':[{'id':'nav-brandlama','label':'BrandLama','is_active':True,'url':'/products/brandlama'}]},is_public=False))
                s.add(m.Setting(key='private-example',value={'name':'BrandLama'},is_public=False))
            async with factory.begin() as s:
                preview=await replace_store_text(s,'brandlama')
                assert preview['mode']=='preview' and preview['changes']['brands_removed']==1
                assert preview['changes']['products_without_brand']==1
            async with factory() as s:
                assert (await s.get(m.Product,'product')).name=='BrandLama Aero'
                assert (await s.get(m.Brand,'brand')).name=='BrandLama'
            async with factory.begin() as s:
                applied=await replace_store_text(s,'brandlama',apply=True)
                assert applied['changes']==preview['changes']
            async with factory() as s:
                product=await s.get(m.Product,'product')
                assert product.name=='Aero' and product.brand_id is None and product.description=='<p>Frame premium</p>'
                assert (product.id,product.slug,product.sku)==('product','frame','FRAME')
                assert (product.sold_count,product.sold_count_adjustment)==(12,100)
                assert product.spec=={'Merek':'','Material':'Acetate','sku':'BRANDLAMA-1'}
                assert (await s.get(m.ProductVariant,'variant')).sku=='BRANDLAMA-1'
                assert await s.get(m.Brand,'brand') is None
                page=await s.get(m.CMSPage,'page')
                assert page.title=='Tentang' and page.slug=='brandlama-about' and page.version==4
                cards=(await s.get(m.Setting,'homepage.category_cards')).value
                assert cards['version']==5 and cards['items'][0]['title']=='Series' and cards['items'][0]['id']=='home-brandlama'
                assert cards['items'][0]['link_url']=='/category/brandlama' and cards['items'][0]['background_image']=='/brandlama.png'
                menu=(await s.get(m.Setting,'storefront.menus')).value
                assert menu['version']==2 and menu['items'][0]['label']=='' and not menu['items'][0]['is_active']
                assert (await s.get(m.Setting,'private-example')).value=={'name':'BrandLama'}
            async with factory.begin() as s:
                assert (await replace_store_text(s,'brandlama',apply=True))['changes']=={}
    asyncio.run(run())


def test_cleanup_does_not_rewrite_order_snapshots_or_change_payment_totals():
    from mysql.commerce import create_checkout
    async def run():
        async with isolated_database():
            d=await seed_commerce_fixture(bundle=False)
            async with session_scope() as s:
                (await s.get(m.Product,d['frame'])).name='BrandLama Frame'
            order=(await create_checkout(d['alice'],d['req']))['order']
            async with session_scope() as s:
                await replace_store_text(s,'brandlama',apply=True)
            async with read_session() as s:
                product=await s.get(m.Product,d['frame'])
                item=await s.scalar(select(m.OrderItem).where(m.OrderItem.order_id==order['id']))
                saved=await s.get(m.Order,order['id'])
                assert product.name=='Frame' and item.product_name=='BrandLama Frame'
                assert float(saved.total)==order['total'] and saved.payment_status==order['payment_status']
    asyncio.run(run())
