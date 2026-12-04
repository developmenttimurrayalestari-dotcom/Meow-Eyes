"""Private simulator mapping owned by master Lens Types, independent of index products."""
from fastapi import HTTPException
from . import models as m

KEY='catalog.lens_simulator.type_links'


async def links(s):
    row=await s.get(m.Setting,KEY)
    return dict((row.value or {}).get('links',{})) if row else {}


async def validate_request(req,identity=None):
    if 'simulator_sku_id' not in req.model_fields_set: return
    if req.group_type!='lens_type' and req.simulator_sku_id:
        raise HTTPException(422,'Pemetaan simulator hanya tersedia untuk Jenis Lensa')
    if req.simulator_sku_id:
        if not req.simulator_index: raise HTTPException(422,'Pilih indeks bahan untuk preview simulator di admin')
        if identity:
            from database import read_session
            async with read_session() as s: previous=(await links(s)).get(identity,{})
            if previous=={'sku_id':req.simulator_sku_id,'index':req.simulator_index,'design':req.simulation_design}:return
        from .lens_preview import validate_link
        await validate_link(req.simulator_sku_id,req.simulator_index)


async def write(s,category,req,admin_id):
    if 'simulator_sku_id' not in req.model_fields_set:return
    row=await s.get(m.Setting,KEY,with_for_update=True)
    value=dict((row.value or {}).get('links',{})) if row else {}
    if req.simulator_sku_id:
        value[category.id]={'sku_id':req.simulator_sku_id,'index':req.simulator_index,'design':req.simulation_design}
    else:value.pop(category.id,None)
    if row is None:row=m.Setting(key=KEY,is_public=False);s.add(row)
    row.value={'links':value};row.updated_by=admin_id


async def admin_payload(s,rows):
    from .api import row_dict
    mapping=await links(s)
    return [{**row_dict(row),**({'simulator_sku_id':mapping.get(row.id,{}).get('sku_id'),
        'simulator_index':mapping.get(row.id,{}).get('index'),
        'simulation_design':mapping.get(row.id,{}).get('design','single_vision')} if row.group_type=='lens_type' else {})} for row in rows]


async def remove(s,identity):
    row=await s.get(m.Setting,KEY,with_for_update=True)
    if row:
        value=dict((row.value or {}).get('links',{}))
        if identity in value:
            value.pop(identity);row.value={'links':value}
