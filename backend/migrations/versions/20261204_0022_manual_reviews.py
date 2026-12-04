"""manual_reviews. Additive schema changes preserve existing records."""
from alembic import context,op
import sqlalchemy as sa
revision='20261204_0022'
down_revision='20261204_0021'
branch_labels=depends_on=None
RULES={'product_reviews': (('ck_product_reviews_provenance', "(source = 'customer' AND user_id IS NOT NULL) OR (source = 'admin' AND created_by IS NOT NULL AND verified_purchase = 0 AND order_id IS NULL AND order_item_id IS NULL AND order_component_id IS NULL)", "(NEW.source = 'customer' AND NEW.user_id IS NOT NULL) OR (NEW.source = 'admin' AND NEW.created_by IS NOT NULL AND NEW.verified_purchase = 0 AND NEW.order_id IS NULL AND NEW.order_item_id IS NULL AND NEW.order_component_id IS NULL)"),)}
TABLE_DDL={}
INDEX_DDL=[]
ALL_TABLES=tuple(TABLE_DDL)
ALTERATIONS=[('product_reviews', 'source', "ALTER TABLE product_reviews ADD COLUMN source VARCHAR(16) NOT NULL DEFAULT 'customer'"), ('product_reviews', 'created_by', 'ALTER TABLE product_reviews ADD COLUMN created_by VARCHAR(64) COLLATE utf8mb4_bin NULL, ADD CONSTRAINT fk_manual_review_creator FOREIGN KEY(created_by) REFERENCES users(user_id) ON DELETE RESTRICT')]

def table_issues(connection):
    inspector=sa.inspect(connection)
    issues=['missing_table:'+table for table in ALL_TABLES if not inspector.has_table(table)]
    for table,column,sql in ALTERATIONS:
        if column not in {r['name'] for r in inspector.get_columns(table)}: issues.append('missing_column:'+table+'.'+column)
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
            name='meow_0022_'+table+'_'+event.lower()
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
        issues=table_issues(op.get_bind())+row_issues(op.get_bind())
        if issues:raise RuntimeError('manual_reviews migration failed: '+', '.join(issues))

def downgrade():raise RuntimeError('Business records and snapshots must be retained; restore a reviewed backup')


def extra_upgrade(offline):
    op.execute('ALTER TABLE product_reviews MODIFY user_id VARCHAR(64) COLLATE utf8mb4_bin NULL')
