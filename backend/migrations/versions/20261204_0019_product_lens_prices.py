"""All-inclusive product lens prices and optional tinting per master type.

Existing types retain their former tinting availability; new types default off.
"""
from alembic import context, op
import sqlalchemy as sa
revision='20261204_0019'
down_revision='20261130_0018'
branch_labels=depends_on=None
RULES={'order_item_lens_prices': (('ck_order_item_lens_prices_prices', 'price >= 0 AND unit_price >= 0 AND (discount_price IS NULL OR (discount_price >= 0 AND discount_price <= price))', 'NEW.price >= 0 AND NEW.unit_price >= 0 AND (NEW.discount_price IS NULL OR (NEW.discount_price >= 0 AND NEW.discount_price <= NEW.price))'),), 'product_lens_types': (('ck_product_lens_types_prices', 'price >= 0 AND (discount_price IS NULL OR (discount_price >= 0 AND discount_price <= price))', 'NEW.price >= 0 AND (NEW.discount_price IS NULL OR (NEW.discount_price >= 0 AND NEW.discount_price <= NEW.price))'),)}
ALL_TABLES=('product_lens_types','order_item_lens_prices')
DDL=["\nCREATE TABLE product_lens_types (\n\tproduct_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\tlens_type_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\tprice NUMERIC(18, 2) NOT NULL, \n\tdiscount_price NUMERIC(18, 2), \n\tis_active BOOL NOT NULL DEFAULT '1', \n\tCONSTRAINT pk_product_lens_types PRIMARY KEY (product_id, lens_type_id), \n\tCONSTRAINT fk_product_lens_types_product_id_products_id FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE CASCADE, \n\tCONSTRAINT fk_product_lens_types_lens_type_id_categories_id FOREIGN KEY(lens_type_id) REFERENCES categories (id) ON DELETE RESTRICT\n)ENGINE=InnoDB CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC COLLATE utf8mb4_unicode_ci\n\n", '\nCREATE TABLE order_item_lens_prices (\n\torder_item_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\tlens_type_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\tlens_type_name VARCHAR(255) NOT NULL, \n\tprice NUMERIC(18, 2) NOT NULL, \n\tdiscount_price NUMERIC(18, 2), \n\tunit_price NUMERIC(18, 2) NOT NULL, \n\tCONSTRAINT pk_order_item_lens_prices PRIMARY KEY (order_item_id), \n\tCONSTRAINT fk_order_item_lens_prices_order_item_id_order_items_id FOREIGN KEY(order_item_id) REFERENCES order_items (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_order_item_lens_prices_lens_type_id_categories_id FOREIGN KEY(lens_type_id) REFERENCES categories (id) ON DELETE RESTRICT\n)ENGINE=InnoDB CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC COLLATE utf8mb4_unicode_ci\n\n']

def table_issues(connection):
    inspector=sa.inspect(connection)
    issues=['missing_table:'+table for table in ALL_TABLES if not inspector.has_table(table)]
    for table,column in (('categories','enable_tinting'),('cart_items','lens_type_id'),('cart_items','lens_normal_price'),('cart_items','lens_discount_price')):
        if column not in {row['name'] for row in inspector.get_columns(table)}: issues.append('missing_column:'+table+'.'+column)
    for name,expected in TABLE_SCHEMA.items():
        if not inspector.has_table(name): continue
        columns={column['name']:column for column in inspector.get_columns(name)}
        if any(column not in columns or columns[column]['nullable']!=nullable for column,nullable in expected['columns'].items()): issues.append('column_mismatch:'+name)
        if inspector.get_pk_constraint(name)['constrained_columns']!=expected['pk']: issues.append('primary_key_mismatch:'+name)
        targets={(tuple(row['constrained_columns']),row['referred_table'],tuple(row['referred_columns'])) for row in inspector.get_foreign_keys(name)}
        if not set(expected['fks']).issubset(targets): issues.append('foreign_key_mismatch:'+name)
    return issues

def row_issues(connection):
    issues=[]
    for table,rules in RULES.items():
        predicate=' OR '.join('('+row[1]+') IS FALSE' for row in rules)
        if connection.exec_driver_sql('SELECT 1 FROM '+table+' WHERE '+predicate+' LIMIT 1').first(): issues.append('row_rule_violation:'+table)
    return issues


def trigger_definitions():
    result={}
    for table,rules in RULES.items():
        body='BEGIN '+' '.join("IF ("+qualified+") IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid "+name+"'; END IF;" for name,_,qualified in rules)+' END'
        for event in ('INSERT','UPDATE'):
            name='meow_0019_'+table+'_'+event.lower()
            result[name]={'table':table,'event':event,'body':body}
    return result


def trigger_issues(connection):
    if connection.dialect.name!='mysql': return []
    actual={row['name']:row['body'] for row in connection.execute(sa.text('SELECT TRIGGER_NAME AS name, ACTION_STATEMENT AS body FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()')).mappings()}
    canonical=lambda body: ''.join(body.replace('`','').split()).lower()
    return ['trigger_mismatch:'+key for key,value in trigger_definitions().items() if key not in actual or canonical(actual[key])!=canonical(value['body'])]


def install_guards(offline):
    if offline: op.get_context().impl.static_output('DELIMITER $$')
    for name,rule in trigger_definitions().items():
        statements=('DROP TRIGGER IF EXISTS '+name,
                    'CREATE TRIGGER '+name+' BEFORE '+rule['event']+' ON '+rule['table']+' FOR EACH ROW '+rule['body'])
        for sql in statements:
            if offline: op.get_context().impl.static_output(sql+'$$')
            else: op.execute(sql)
    if offline: op.get_context().impl.static_output('DELIMITER ;')


def upgrade():
    offline=context.is_offline_mode()
    inspector=None if offline else sa.inspect(op.get_bind())
    if offline or 'enable_tinting' not in {r['name'] for r in inspector.get_columns('categories')}:
        op.execute('ALTER TABLE categories ADD COLUMN enable_tinting BOOL NOT NULL DEFAULT 0')
        op.execute("UPDATE categories SET enable_tinting=1 WHERE group_type='lens_type' AND code NOT IN ('frame-only','frame_only','frameonly')")
    if offline or 'lens_type_id' not in {r['name'] for r in inspector.get_columns('cart_items')}:
        op.execute('ALTER TABLE cart_items ADD COLUMN lens_type_id VARCHAR(64) COLLATE utf8mb4_bin NULL, ADD CONSTRAINT fk_cart_lens_type FOREIGN KEY (lens_type_id) REFERENCES categories(id) ON DELETE RESTRICT')
    for column in ('lens_normal_price','lens_discount_price'):
        if offline or column not in {r['name'] for r in inspector.get_columns('cart_items')}:
            op.execute('ALTER TABLE cart_items ADD COLUMN '+column+' NUMERIC(18,2) NULL')
    for table,sql in zip(ALL_TABLES,DDL):
        if offline or not inspector.has_table(table): op.execute(sa.text(sql))
    install_guards(offline)
    if not offline:
        issues=table_issues(op.get_bind())
        if not issues: issues+=row_issues(op.get_bind())
        if issues: raise RuntimeError('Product lens pricing migration failed: '+', '.join(issues))

def downgrade():
    raise RuntimeError('Lens prices and order snapshots contain business data; restore a reviewed backup')

TABLE_SCHEMA={'product_lens_types': {'columns': {'product_id': False, 'lens_type_id': False, 'price': False, 'discount_price': True, 'is_active': False}, 'pk': ['product_id', 'lens_type_id'], 'fks': [(('lens_type_id',), 'categories', ('id',)), (('product_id',), 'products', ('id',))]}, 'order_item_lens_prices': {'columns': {'order_item_id': False, 'lens_type_id': False, 'lens_type_name': False, 'price': False, 'discount_price': True, 'unit_price': False}, 'pk': ['order_item_id'], 'fks': [(('lens_type_id',), 'categories', ('id',)), (('order_item_id',), 'order_items', ('id',))]}}
