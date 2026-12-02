"""Private SKU mapping and account-owned customer previews."""
from fastapi import APIRouter,Depends,HTTPException,Response
from auth import current_user,require_permission
from database import read_session
from models import User
from integrations import lens_simulator
from mysql.lens_preview import preview

router=APIRouter(tags=['lens-preview'])


@router.get('/admin/lens-simulator/catalog')
async def simulator_catalog(admin:User=Depends(require_permission('product.view'))):
    try:data=await lens_simulator.catalog(refresh=True)
    except lens_simulator.SimulatorUnavailable as error:raise HTTPException(503,str(error)) from None
    return {'ready':True,'read_only':True,'counts':{'skus':len(data['skus']),**{key:len(data['materials'][key]) for key in ('products','blanks','rules')}},
            'skus':[{'id':row['id'],'code':row.get('code',''),'name':row.get('name',''),'active':row.get('active') is not False,
                     'indices':[variant['index'] for variant in row.get('variants',[]) if variant.get('enabled')]} for row in data['skus']]}


@router.get('/cart/{item_id}/lens-preview')
async def lens_preview(item_id:str,response:Response,user:User=Depends(current_user)):
    response.headers['Cache-Control']='private, no-store'
    async with read_session() as s:return await preview(s,user.user_id,item_id)
