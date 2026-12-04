"""Tombstones for cached clients of the retired lens-price master."""
from fastapi import APIRouter,HTTPException
router=APIRouter(tags=['retired-lens-master'])

@router.api_route('/admin/lens-products',methods=['GET','POST'],include_in_schema=False)
@router.api_route('/admin/lens-products/{identity}',methods=['PUT','DELETE'],include_in_schema=False)
@router.get('/products/{identity}/optical-options')
async def retired_master(identity:str|None=None):
    raise HTTPException(410,'Master Produk Lensa & Harga sudah dihentikan. Gunakan Jenis Lensa pada produk dan Kategori > Jenis Lensa.')
