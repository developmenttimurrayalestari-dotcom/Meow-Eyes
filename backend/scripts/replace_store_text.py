"""Preview or apply a literal, case-insensitive replacement in shop-owned text."""
import argparse
import asyncio
import json
from sqlalchemy.exc import SQLAlchemyError
from database import close_client,session_scope
from mysql.config import ConfigurationError
from mysql.store_text import replace_store_text


async def run(args):
    try:
        async with session_scope() as session:
            result=await replace_store_text(session,args.search,args.replacement,apply=args.apply)
        print(json.dumps(result,indent=2))
    finally:
        await close_client()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--search',required=True,help='Teks yang dicari; tidak membedakan huruf besar/kecil')
    parser.add_argument('--replacement',default='',help='Teks pengganti; default kosong untuk menghapus')
    parser.add_argument('--apply',action='store_true',help='Simpan perubahan; tanpa opsi ini hanya menampilkan jumlah perubahan')
    args=parser.parse_args()
    if not args.search.strip(): parser.error('Teks pencarian tidak boleh kosong')
    try:
        asyncio.run(run(args));return 0
    except (SQLAlchemyError,ConfigurationError,OSError,RuntimeError,ValueError) as error:
        print(json.dumps({'ok':False,'error':type(error).__name__,'detail':'Pembaruan teks gagal; periksa koneksi dan konfigurasi database.'}))
        return 1


if __name__=='__main__':
    raise SystemExit(main())
