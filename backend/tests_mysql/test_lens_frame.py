"""Actual alpha outlines, variant selection and private-file boundaries."""
import asyncio
from PIL import Image,ImageDraw
from database import read_session,session_scope
from mysql import models as m
from mysql.lens_frame import frame_artwork,trace_openings
from tests_mysql.sql_helpers import isolated_database
from tests_mysql.test_lens_preview import fixture


def artwork(kind='rectangle'):
    image=Image.new('RGBA',(400,200))
    draw=ImageDraw.Draw(image)
    for box in ((30,40,175,160),(225,40,370,160)):
        if kind=='rectangle':draw.rounded_rectangle(box,radius=18,outline='#57472FFF',width=5)
        else:draw.ellipse(box,outline='#57472FFF',width=5)
    draw.line((175,80,225,80),fill='#57472FFF',width=5)
    return image


def test_alpha_trace_returns_two_distinct_ordered_lens_contours():
    rectangle=trace_openings(artwork())
    circle=trace_openings(artwork('round'))
    assert rectangle and circle and rectangle['width']==400
    assert rectangle['openings']['R']['box'][2]<rectangle['openings']['L']['box'][0]
    for eye in ('R','L'):
        points=rectangle['openings'][eye]['points']
        assert len(points)==96 and all(-.51<=v<=.51 for point in points for v in point)
        assert points!=circle['openings'][eye]['points']
    assert trace_openings(Image.new('RGB',(100,50),'white')) is None
    assert trace_openings(Image.new('RGBA',(100,50))) is None


def test_preview_uses_published_artwork_for_its_selected_variant_and_does_not_read_private_files(tmp_path,monkeypatch):
    async def run():
        async with isolated_database():
            d,_,client,_=await fixture(monkeypatch)
            directory=tmp_path/'frames';directory.mkdir()
            monkeypatch.setenv('UPLOAD_ROOT',str(tmp_path))
            artwork().save(directory/'selected.png');artwork('round').save(directory/'generic.png')
            async with session_scope() as s:
                for name in ('selected','generic'):
                    s.add(m.Upload(id=name,url=f'/api/uploads-files/frames/{name}.png',filename=name+'.png',mime='image/png',size=1000,subdir='frames',disk_name=name+'.png',visibility='public'))
                s.add(m.VirtualTryOnAsset(id='generic-frame',product_id=d['frame'],asset_type='image',source_url='/api/uploads-files/frames/generic.png',status='published',sort_order=0))
                s.add(m.VirtualTryOnAsset(id='selected-frame',product_id=d['frame'],variant_id=d['vf'],asset_type='image',source_url='/api/uploads-files/frames/selected.png',status='published',sort_order=100))
                s.add(m.VirtualTryOnAsset(id='draft-frame',product_id=d['frame'],variant_id=d['vf'],asset_type='image',source_url='/draft.png',status='draft',sort_order=-1))
                (await s.get(m.ProductFrameSpecification,d['frame'])).enabled=False
            async with client:
                response=await client.get('/api/cart/'+d['cart']+'/lens-preview')
                data=response.json();frame=data['frame']
                assert response.status_code==200,response.text
                assert frame['artwork']['image_url'].endswith('/selected.png')
                assert frame['artwork']['outline_available'] and frame['dimension_source']=='image_ratio'
                assert frame['points_by_eye']['R']==frame['artwork']['openings']['R']['points']
                assert data['mode']=='prescription' and not frame['actual_dimensions']
                async with session_scope() as s:
                    (await s.get(m.Upload,'selected')).visibility='private'
                response=await client.get('/api/cart/'+d['cart']+'/lens-preview')
                assert response.json()['frame']['artwork']['image_url'].endswith('/generic.png')
                async with session_scope() as s:
                    (await s.get(m.VirtualTryOnAsset,'generic-frame')).status='archived'
                assert (await client.get('/api/cart/'+d['cart']+'/lens-preview')).json()['frame']['artwork'] is None
    asyncio.run(run())


def test_other_variant_artwork_is_never_used_as_a_fallback(monkeypatch):
    async def run():
        async with isolated_database():
            d,_,client,_=await fixture(monkeypatch)
            await client.aclose()
            async with session_scope() as s:
                s.add(m.ProductVariant(id='different-variant',product_id=d['frame'],sku='DIFFERENT-FRAME',is_active=True))
                await s.flush()
                s.add(m.VirtualTryOnAsset(id='different-asset',product_id=d['frame'],variant_id='different-variant',asset_type='image',source_url='https://example.test/other.png',status='published'))
            async with read_session() as s:
                assert await frame_artwork(s,await s.get(m.Product,d['frame']),d['vf']) is None
    asyncio.run(run())
