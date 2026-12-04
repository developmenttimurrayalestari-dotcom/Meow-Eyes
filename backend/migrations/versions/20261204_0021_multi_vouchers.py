"""multi_vouchers. Additive schema changes preserve existing records."""
from alembic import context,op
import sqlalchemy as sa
revision='20261204_0021'
down_revision='20261204_0020'
branch_labels=depends_on=None
RULES={'order_vouchers': (('ck_order_vouchers_amounts', 'discount_amount >= 0 AND cashback_amount >= 0 AND cashback_points >= 0 AND rate_snapshot > 0', 'NEW.discount_amount >= 0 AND NEW.cashback_amount >= 0 AND NEW.cashback_points >= 0 AND NEW.rate_snapshot > 0'),), 'vouchers': (('ck_vouchers_benefit', "voucher_type IN ('discount','cashback','free_shipping') AND (cashback_expiry_days IS NULL OR cashback_expiry_days >= 1) AND (voucher_type <> 'cashback' OR discount_type IN ('percent','nominal'))", "NEW.voucher_type IN ('discount','cashback','free_shipping') AND (NEW.cashback_expiry_days IS NULL OR NEW.cashback_expiry_days >= 1) AND (NEW.voucher_type <> 'cashback' OR NEW.discount_type IN ('percent','nominal'))"),)}
TABLE_DDL={'order_vouchers': "\nCREATE TABLE order_vouchers (\n\torder_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\tvoucher_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\tvoucher_type VARCHAR(32) NOT NULL, \n\tcode VARCHAR(128) NOT NULL, \n\tname VARCHAR(255) NOT NULL, \n\tdiscount_amount NUMERIC(18, 2) NOT NULL DEFAULT '0', \n\tcashback_amount NUMERIC(18, 2) NOT NULL DEFAULT '0', \n\tcashback_points BIGINT NOT NULL DEFAULT '0', \n\trate_snapshot NUMERIC(18, 4) NOT NULL, \n\trate_version INTEGER NOT NULL, \n\texpiry_days INTEGER, \n\tcredited_at DATETIME(6), \n\tCONSTRAINT pk_order_vouchers PRIMARY KEY (order_id, voucher_id), \n\tCONSTRAINT uq_order_vouchers_order_id_voucher_type UNIQUE (order_id, voucher_type), \n\tCONSTRAINT fk_order_vouchers_order_id_orders_id FOREIGN KEY(order_id) REFERENCES orders (id) ON DELETE RESTRICT, \n\tCONSTRAINT fk_order_vouchers_voucher_id_vouchers_id FOREIGN KEY(voucher_id) REFERENCES vouchers (id) ON DELETE RESTRICT\n)ENGINE=InnoDB CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC COLLATE utf8mb4_unicode_ci\n\n"}
INDEX_DDL=[]
ALL_TABLES=tuple(TABLE_DDL)
ALTERATIONS=[('vouchers', 'voucher_type', "ALTER TABLE vouchers ADD COLUMN voucher_type VARCHAR(32) NOT NULL DEFAULT 'discount'"), ('vouchers', 'cashback_expiry_days', 'ALTER TABLE vouchers ADD COLUMN cashback_expiry_days INT NULL')]

def table_issues(connection):
    inspector=sa.inspect(connection)
    issues=['missing_table:'+table for table in ALL_TABLES if not inspector.has_table(table)]
    for table,column,sql in ALTERATIONS:
        if column not in {r['name'] for r in inspector.get_columns(table)}: issues.append('missing_column:'+table+'.'+column)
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
            name='meow_0021_'+table+'_'+event.lower()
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
    offline=context.is_offline_mode();inspector=None if offline else sa.inspect(op.get_bind())
    for table,column,sql in ALTERATIONS:
        if offline or column not in {r['name'] for r in inspector.get_columns(table)}:op.execute(sa.text(sql))
    for table,sql in TABLE_DDL.items():
        if offline or not inspector.has_table(table):op.execute(sa.text(sql))
    for sql in INDEX_DDL:
        table=sql.split(' ON ')[1].split(' ')[0].strip('`')
        name=sql.split('INDEX ')[1].split(' ')[0].strip('`')
        if offline or name not in {r['name'] for r in sa.inspect(op.get_bind()).get_indexes(table)}:op.execute(sa.text(sql))
    extra_upgrade(offline)
    install_guards(offline)
    if not offline:
        issues=table_issues(op.get_bind())
        if not issues: issues+=row_issues(op.get_bind())
        if issues:raise RuntimeError('multi_vouchers migration failed: '+', '.join(issues))

def downgrade():raise RuntimeError('Business records and snapshots must be retained; restore a reviewed backup')


def extra_upgrade(offline):
    op.execute("UPDATE vouchers SET voucher_type='free_shipping' WHERE discount_type='free_shipping'")
    inspector=None if offline else sa.inspect(op.get_bind())
    if offline or 'ix_voucher_redemptions_order_owner' not in {row['name'] for row in inspector.get_indexes('voucher_redemptions')}:
        op.create_index('ix_voucher_redemptions_order_owner','voucher_redemptions',['order_id','user_id'])
    # A nonunique owner index must exist before dropping the old unique index:
    # MySQL may use that index to support the composite ownership foreign key.
    unique=[{'name':'uq_voucher_redemptions_order_id','column_names':['order_id']}] if offline else inspector.get_unique_constraints('voucher_redemptions')
    for constraint in unique:
        if constraint['column_names']==['order_id']:
            op.drop_constraint(constraint['name'],'voucher_redemptions',type_='unique')
    if offline or not any(row['column_names']==['order_id','voucher_id'] for row in unique):
        op.create_unique_constraint('uq_voucher_redemptions_order_id_voucher_id','voucher_redemptions',['order_id','voucher_id'])

TABLE_SCHEMA={'order_vouchers': {'columns': {'order_id': False, 'voucher_id': False, 'voucher_type': False, 'code': False, 'name': False, 'discount_amount': False, 'cashback_amount': False, 'cashback_points': False, 'rate_snapshot': False, 'rate_version': False, 'expiry_days': True, 'credited_at': True}, 'pk': ['order_id', 'voucher_id'], 'fks': [(('voucher_id',), 'vouchers', ('id',)), (('order_id',), 'orders', ('id',))]}}
