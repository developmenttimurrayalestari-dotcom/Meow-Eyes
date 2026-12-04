"""Move remaining standalone prices to lens types and retire independent values."""
from alembic import context,op
import sqlalchemy as sa

revision='20261204_0024'
down_revision='20261204_0023'
branch_labels=depends_on=None
RULES={
 'products':(('ck_products_lens_owned','price=0 AND discount_price IS NULL AND flash_sale_price IS NULL','NEW.price=0 AND NEW.discount_price IS NULL AND NEW.flash_sale_price IS NULL'),),
 'product_variants':(('ck_variants_no_price_override','price_override IS NULL','NEW.price_override IS NULL'),),
}
ALL_TABLES=('products','product_variants')
STATEMENTS=[
 "INSERT INTO categories (id,name,slug,group_type,code,is_active,sort_order,is_featured,enable_tinting) SELECT 'system-frame-only','Frame Only / Tanpa Lensa','system-frame-only','lens_type','frame-only',1,999,0,0 WHERE NOT EXISTS (SELECT 1 FROM categories WHERE group_type='lens_type' AND code IN ('frame-only','frameonly','frame_only','tanpa-lensa'))",
 "INSERT INTO product_lens_types (product_id,lens_type_id,price,discount_price,is_active) SELECT p.id,c.id,p.price,p.discount_price,1 FROM products p JOIN product_categories t ON t.product_id=p.id JOIN categories c ON c.id=t.category_id AND c.group_type='lens_type' LEFT JOIN (SELECT DISTINCT product_id FROM product_lens_types) existing ON existing.product_id=p.id WHERE existing.product_id IS NULL",
 "INSERT INTO product_lens_types (product_id,lens_type_id,price,discount_price,is_active) SELECT p.id,(SELECT id FROM categories WHERE group_type='lens_type' AND code IN ('frame-only','frameonly','frame_only','tanpa-lensa') ORDER BY is_active DESC,id LIMIT 1),p.price,p.discount_price,1 FROM products p LEFT JOIN (SELECT DISTINCT product_id FROM product_lens_types) existing ON existing.product_id=p.id WHERE existing.product_id IS NULL",
 "INSERT INTO product_categories (product_id,category_id) SELECT t.product_id,t.lens_type_id FROM product_lens_types t LEFT JOIN product_categories c ON c.product_id=t.product_id AND c.category_id=t.lens_type_id WHERE c.product_id IS NULL",
 "UPDATE cart_items SET lens_type_id=(SELECT MIN(t.lens_type_id) FROM product_lens_types t JOIN categories c ON c.id=t.lens_type_id WHERE t.product_id=cart_items.product_id AND t.is_active=1 AND c.group_type='lens_type' AND c.code IN ('frame-only','frameonly','frame_only','tanpa-lensa')) WHERE lens_type_id IS NULL",
 "UPDATE cart_items SET configuration_required=1 WHERE NOT EXISTS (SELECT 1 FROM product_lens_types t JOIN categories c ON c.id=t.lens_type_id WHERE t.product_id=cart_items.product_id AND t.lens_type_id=cart_items.lens_type_id AND t.is_active=1 AND c.is_active=1)",
 "UPDATE products SET price=0,discount_price=NULL,flash_sale_price=NULL",
 "UPDATE product_variants SET price_override=NULL",
]

def table_issues(connection):return []

def row_issues(connection):
 return ['standalone_price_remaining:'+table for table,rules in RULES.items() if connection.exec_driver_sql('SELECT 1 FROM '+table+' WHERE ('+rules[0][1]+') IS FALSE LIMIT 1').first()]

def trigger_definitions():
 result={}
 for table,rules in RULES.items():
  body='BEGIN '+ ' '.join("IF ("+qualified+") IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid "+name+"'; END IF;" for name,_,qualified in rules)+' END'
  for event in ('INSERT','UPDATE'):result['meow_0024_'+table+'_'+event.lower()]={'table':table,'event':event,'body':body}
 return result

def trigger_issues(connection):
 if connection.dialect.name!='mysql':return []
 actual={row['name']:row['body'] for row in connection.execute(sa.text('SELECT TRIGGER_NAME AS name,ACTION_STATEMENT AS body FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()')).mappings()}
 canonical=lambda value:''.join(value.replace('`','').split()).lower()
 return ['trigger_mismatch:'+name for name,rule in trigger_definitions().items() if name not in actual or canonical(actual[name])!=canonical(rule['body'])]

def backfill(connection):
 invalid=connection.exec_driver_sql('SELECT id FROM products p WHERE NOT EXISTS (SELECT 1 FROM product_lens_types t WHERE t.product_id=p.id) AND (p.price<0 OR p.discount_price<0 OR p.discount_price>p.price) LIMIT 1').first()
 if invalid:raise RuntimeError('Perbaiki harga lama sebelum migrasi: '+invalid[0])
 for sql in STATEMENTS:connection.exec_driver_sql(sql)

def upgrade():
 offline=context.is_offline_mode()
 if offline:
  for sql in STATEMENTS:op.execute(sql)
 else:backfill(op.get_bind())
 if offline:op.get_context().impl.static_output('DELIMITER $$')
 if offline or op.get_bind().dialect.name=='mysql':
  for name,rule in trigger_definitions().items():
   for sql in ('DROP TRIGGER IF EXISTS '+name,'CREATE TRIGGER '+name+' BEFORE '+rule['event']+' ON '+rule['table']+' FOR EACH ROW '+rule['body']):
    if offline:op.get_context().impl.static_output(sql+'$$')
    else:op.execute(sql)
 if offline:op.get_context().impl.static_output('DELIMITER ;')
 elif row_issues(op.get_bind()):raise RuntimeError('Standalone prices remain after migration')

def downgrade():raise RuntimeError('Restore a reviewed backup to reinstate independent product prices')
