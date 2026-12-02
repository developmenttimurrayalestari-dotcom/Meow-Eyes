"""Read the simulator's active typed catalog. This adapter never writes to it."""
from __future__ import annotations

import asyncio
from collections import defaultdict
import os
from pathlib import Path
import time
from dotenv import dotenv_values
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from mysql.config import ConfigurationError, MySQLSettings,DEFAULT_ENV_FILE


class SimulatorUnavailable(Exception):
    pass


def settings():
    runtime={key:value for key,value in dotenv_values(DEFAULT_ENV_FILE,interpolate=False).items() if value is not None}
    runtime.update(os.environ)
    values={key.removeprefix('LENS_SIMULATOR_'):value for key,value in runtime.items() if key.startswith('LENS_SIMULATOR_MYSQL_')}
    if not all(values.get(key) for key in ('MYSQL_HOST','MYSQL_DATABASE','MYSQL_USER','MYSQL_PASSWORD')):
        raise SimulatorUnavailable('Koneksi database simulator belum dikonfigurasi.')
    values.update(APP_ENV=runtime.get('APP_ENV','development'),MYSQL_POOL_SIZE='2',MYSQL_MAX_OVERFLOW='0')
    for key in ('MYSQL_SSL_CA','MYSQL_SSL_CERT','MYSQL_SSL_KEY'):
        if values.get(key):
            path=Path(values[key]).expanduser()
            values[key]=str(path if path.is_absolute() else DEFAULT_ENV_FILE.parent/path)
    try:return MySQLSettings.from_env(env_file=None,environ=values)
    except ConfigurationError:raise SimulatorUnavailable('Konfigurasi database simulator tidak valid.') from None


_engine=None
_settings=None
_cached=None
_cached_at=0
_lock=asyncio.Lock()


def camel(name):
    first,*rest=name.split('_')
    return first+''.join(word.title() for word in rest)


async def read_catalog(connection):
    """Read typed domain rows, including entity relations used by the source app."""
    async def rows(table,document):
        result=await connection.execute(text(f'SELECT t.*, e.parent_id, e.ordinal FROM {table} t JOIN leinz_rel_entities e ON e.document_id=t.document_id AND e.node_id=t.node_id WHERE t.document_id=:document ORDER BY e.ordinal,t.node_id'),{'document':document})
        return [dict(row) for row in result.mappings()]
    def fields(row):
        return {camel(key):bool(value) if key in ('active','active_for_simulator','enabled') else value for key,value in row.items() if key not in ('document_id','node_id','parent_id','ordinal') and value is not None}
    products=await rows('leinz_rel_products','catalog:materials')
    blanks=await rows('leinz_rel_blanks','catalog:materials')
    rules=await rows('leinz_rel_power_rules','catalog:materials')
    profiles=await rows('leinz_rel_optical_profiles','catalog:materials')
    profile_map={row['parent_id']:fields(row) for row in profiles}
    def with_profile(row):
        result=fields(row)
        if row['node_id'] in profile_map:result['opticalProfile']=profile_map[row['node_id']]
        return result
    skus=await rows('leinz_rel_sku_items','workspace:skus')
    variants=await rows('leinz_rel_sku_variants','workspace:skus')
    powers=await rows('leinz_rel_sku_power','workspace:skus')
    ranges=await rows('leinz_rel_sku_power_ranges','workspace:skus')
    assignments=await rows('leinz_rel_sku_assignments','workspace:skus')
    assigned_blanks=await rows('leinz_rel_sku_blanks','workspace:skus')
    # Older diameter limits live in the source's atomic extension values.
    extras=await connection.execute(text("SELECT node_id,member_name,number_value FROM leinz_rel_values WHERE document_id='workspace:skus' AND member_name IN ('diameterMin','diameterMax') AND value_kind='number'"))
    power_map={row['parent_id']:fields(row) for row in powers}
    node_to_variant={row['node_id']:row['parent_id'] for row in powers}
    for row in extras.mappings():
        parent=node_to_variant.get(row['node_id'])
        if parent in power_map:power_map[parent][row['member_name']]=row['number_value']
    by_assignment=defaultdict(list)
    for row in assigned_blanks:by_assignment[row['parent_id']].append(row['value'])
    by_variant=defaultdict(list)
    for row in assignments:by_variant[row['parent_id']].append({**fields(row),'blankIds':by_assignment[row['node_id']]})
    ranges_by_variant=defaultdict(list)
    for row in ranges:ranges_by_variant[row['parent_id']].append(fields(row))
    by_sku=defaultdict(list)
    for row in variants:
        variant={**fields(row),'power':power_map.get(row['node_id'],{}),'assignments':by_variant[row['node_id']]}
        if row['node_id'] in ranges_by_variant:variant['powerRanges']=ranges_by_variant[row['node_id']]
        by_sku[row['parent_id']].append(variant)
    shapes=await rows('leinz_rel_frame_shapes','catalog:shapes')
    points=await rows('leinz_rel_shape_points','catalog:shapes')
    by_shape=defaultdict(list)
    for row in points:by_shape[row['parent_id']].append([row['x'],row['y']])
    return {'skus':[{**fields(row),'variants':by_sku[row['node_id']]} for row in skus],
            'materials':{'products':[with_profile(row) for row in products],'blanks':[with_profile(row) for row in blanks],'rules':[fields(row) for row in rules]},
            'shapes':[{**fields(row),'points':by_shape[row['node_id']]} for row in shapes]}


async def catalog(*,refresh=False):
    global _engine,_settings,_cached,_cached_at
    config=settings()
    async with _lock:
        if config!=_settings:
            if _engine is not None:await _engine.dispose()
            try:_engine=create_async_engine(config.sqlalchemy_url,connect_args=config.connect_args(),pool_size=2,max_overflow=0,pool_pre_ping=True)
            except ConfigurationError:raise SimulatorUnavailable('Konfigurasi TLS database simulator tidak valid.') from None
            _settings=config;_cached=None
        if _cached is not None and not refresh and time.monotonic()-_cached_at<30:return _cached
        try:
            async with _engine.connect() as connection:
                await connection.exec_driver_sql('START TRANSACTION READ ONLY')
                result=await read_catalog(connection)
                await connection.rollback()
        except Exception:
            # No database URL, SQL error, provider names or credentials in HTTP errors.
            raise SimulatorUnavailable('Database simulator belum dapat dibaca. Periksa koneksi dan izin SELECT.') from None
        _cached,_cached_at=result,time.monotonic()
        return result


async def close():
    global _engine,_settings,_cached
    if _engine is not None:await _engine.dispose()
    _engine=_settings=_cached=None
