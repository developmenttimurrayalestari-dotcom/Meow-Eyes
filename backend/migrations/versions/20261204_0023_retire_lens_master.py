"""Retire the operational lens-index master; preserve historical order snapshots."""
import json
from alembic import context,op
import sqlalchemy as sa

revision='20261204_0023'
down_revision='20261204_0022'
branch_labels=depends_on=None
RULES={}
ALL_TABLES=('cart_items',)
OLD_KEY='catalog.lens_simulator.links'
NEW_KEY='catalog.lens_simulator.type_links'


def table_issues(connection):
    columns={row['name']:row for row in sa.inspect(connection).get_columns('cart_items')}
    return ['missing_column:cart_items.configuration_required'] if 'configuration_required' not in columns else []


def row_issues(connection):
    return ['retired_cart_lens_relation'] if connection.exec_driver_sql(
        'SELECT 1 FROM cart_items WHERE lens_index_id IS NOT NULL OR lens_product_id IS NOT NULL OR lens_variant_id IS NOT NULL LIMIT 1').first() else []


def trigger_definitions():return {}
def trigger_issues(connection):return []


def migrate_mapping(connection):
    """Copy only unambiguous SKU/index mappings; never guess between materials."""
    def document(key):
        raw=connection.execute(sa.text('SELECT value FROM settings WHERE `key`=:key'),{'key':key}).scalar()
        return json.loads(raw) if isinstance(raw,(str,bytes)) else raw or {}
    old=document(OLD_KEY).get('links',{})
    current=document(NEW_KEY).get('links',{})
    candidates={}
    for cid,iid,index in connection.exec_driver_sql(
        "SELECT t.category_id,t.lens_index_id,i.index_value FROM lens_index_types t JOIN lens_indexes i ON i.id=t.lens_index_id JOIN categories c ON c.id=t.category_id WHERE c.group_type='lens_type'"):
        entry=old.get(iid,{})
        if entry.get('sku_id'):
            candidates.setdefault(cid,set()).add((entry['sku_id'],index,entry.get('design','illustration')))
    for cid,entries in candidates.items():
        if cid not in current and len(entries)==1:
            sku,index,design=next(iter(entries));current[cid]={'sku_id':sku,'index':index,'design':design}
    if not current:return
    value=json.dumps({'links':current},separators=(',',':'))
    exists=connection.execute(sa.text('SELECT 1 FROM settings WHERE `key`=:key'),{'key':NEW_KEY}).first()
    sql='UPDATE settings SET value=:value,is_public=0 WHERE `key`=:key' if exists else 'INSERT INTO settings (`key`,value,is_public) VALUES (:key,:value,0)'
    connection.execute(sa.text(sql),{'key':NEW_KEY,'value':value})


def upgrade():
    offline=context.is_offline_mode()
    if offline or 'configuration_required' not in {row['name'] for row in sa.inspect(op.get_bind()).get_columns('cart_items')}:
        op.execute('ALTER TABLE cart_items ADD COLUMN configuration_required BOOL NOT NULL DEFAULT 0')
    if offline:
        op.get_context().impl.static_output('-- Alembic online also migrates unambiguous private simulator mappings to master lens types.')
    else:migrate_mapping(op.get_bind())
    op.execute('UPDATE cart_items SET configuration_required=1 WHERE lens_product_id IS NOT NULL OR (lens_index_id IS NOT NULL AND lens_type_id IS NULL)')
    op.execute('UPDATE cart_items SET lens_product_id=NULL,lens_variant_id=NULL,lens_index_id=NULL')
    # Archived rows remain for immutable pre-existing order references. They are
    # unavailable to new carts, API selection, pricing, inventory or admin CRUD.
    op.execute('UPDATE lens_indexes SET is_active=0')
    if not offline:
        issues=table_issues(op.get_bind())
        if not issues:issues+=row_issues(op.get_bind())
        if issues:raise RuntimeError('Lens master retirement failed: '+', '.join(issues))


def downgrade():raise RuntimeError('Restore a reviewed backup to reinstate the retired lens purchase flow')
