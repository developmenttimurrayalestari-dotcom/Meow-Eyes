"""Preview or clear retired product variant sizes without changing stock or orders."""
import argparse
import asyncio
import json
from sqlalchemy import func,select,update
from sqlalchemy.exc import SQLAlchemyError
from database import close_client,session_scope
from mysql import models as m
from mysql.config import ConfigurationError


async def clear_variant_sizes(session, *, apply=False):
    table=m.ProductVariant.__table__
    condition=table.c.size.is_not(None)
    count=await session.scalar(select(func.count()).select_from(table).where(condition))
    if apply:
        result=await session.execute(update(table).where(condition).values(size=None))
        count=result.rowcount
    return {'mode':'apply' if apply else 'preview','affected_variants':count}


async def run(apply):
    try:
        async with session_scope() as session:
            result=await clear_variant_sizes(session,apply=apply)
        print(json.dumps(result,indent=2))
    finally:
        await close_client()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply',action='store_true',help='Hapus data ukuran varian; tanpa opsi ini hanya menampilkan jumlahnya')
    args=parser.parse_args()
    try:
        asyncio.run(run(args.apply));return 0
    except (SQLAlchemyError,ConfigurationError,OSError,RuntimeError) as error:
        print(json.dumps({'ok':False,'error':type(error).__name__,'detail':'Pembersihan ukuran varian gagal; periksa konfigurasi database.'}))
        return 1


if __name__=='__main__':
    raise SystemExit(main())
