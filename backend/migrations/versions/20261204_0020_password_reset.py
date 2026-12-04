"""password_reset. Additive schema changes preserve existing records."""
from alembic import context,op
import sqlalchemy as sa
revision='20261204_0020'
down_revision='20261204_0019'
branch_labels=depends_on=None
RULES={}
TABLE_DDL={'password_resets': '\nCREATE TABLE password_resets (\n\tid VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\tuser_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\ttoken_hash VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, \n\texpires_at DATETIME(6) NOT NULL, \n\tused_at DATETIME(6), \n\tcreated_at DATETIME(6) NOT NULL DEFAULT now(6), \n\tCONSTRAINT pk_password_resets PRIMARY KEY (id), \n\tCONSTRAINT fk_password_resets_user_id_users_user_id FOREIGN KEY(user_id) REFERENCES users (user_id) ON DELETE CASCADE, \n\tCONSTRAINT uq_password_resets_token_hash UNIQUE (token_hash)\n)ENGINE=InnoDB CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC COLLATE utf8mb4_unicode_ci\n\n'}
INDEX_DDL=['CREATE INDEX ix_password_resets_user_date ON password_resets (user_id, created_at)']
ALL_TABLES=tuple(TABLE_DDL)
ALTERATIONS=[]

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
    for table,predicate in RULES.items():
        if connection.exec_driver_sql('SELECT 1 FROM '+table+' WHERE NOT ('+predicate+') LIMIT 1').first():issues.append('row_rule_violation:'+table)
    return issues

def trigger_definitions():
    return {'meow_update_0020_'+table+'_'+event.lower():{'table':table,'event':event,'body':"BEGIN IF NOT ("+predicate.replace('`','')+") THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid password_reset'; END IF; END"} for table,predicate in NEW_RULES.items() for event in ('INSERT','UPDATE')}

def trigger_issues(connection):
    if connection.dialect.name!='mysql':return []
    from mysql.check_integrity import load_revision
    canonical=load_revision().canonical_body
    actual={row['name']:row for row in connection.execute(sa.text('SELECT TRIGGER_NAME AS name, ACTION_STATEMENT AS body FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()')).mappings()}
    return ['trigger_mismatch:'+key for key,value in trigger_definitions().items() if key not in actual or canonical(actual[key]['body'])!=canonical(value['body'])]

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
    for key,value in trigger_definitions().items():
        op.execute('DROP TRIGGER IF EXISTS '+key)
        op.execute('CREATE TRIGGER '+key+' BEFORE '+value['event']+' ON '+value['table']+' FOR EACH ROW '+value['body'])
    if not offline:
        issues=table_issues(op.get_bind())
        if not issues: issues+=row_issues(op.get_bind())
        if issues:raise RuntimeError('password_reset migration failed: '+', '.join(issues))

def downgrade():raise RuntimeError('Business records and snapshots must be retained; restore a reviewed backup')

NEW_RULES={}

def extra_upgrade(offline):
    pass

TABLE_SCHEMA={'password_resets': {'columns': {'id': False, 'user_id': False, 'token_hash': False, 'expires_at': False, 'used_at': True, 'created_at': False}, 'pk': ['id'], 'fks': [(('user_id',), 'users', ('user_id',))]}}
