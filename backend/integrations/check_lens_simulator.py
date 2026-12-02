"""Read-only diagnostics without credentials or internal catalog names."""
import asyncio
import json
from mysql.config import load_runtime_environment
from integrations import lens_simulator


async def run():
    load_runtime_environment()
    try:
        data=await lens_simulator.catalog(refresh=True)
        print(json.dumps({'ready':True,'read_only':True,'counts':{'skus':len(data['skus']),**{key:len(data['materials'][key]) for key in ('products','blanks','rules')}}}))
    except lens_simulator.SimulatorUnavailable as error:
        print(json.dumps({'ready':False,'reason':str(error)}))
        return 1
    finally:await lens_simulator.close()
    return 0


if __name__=='__main__':raise SystemExit(asyncio.run(run()))
