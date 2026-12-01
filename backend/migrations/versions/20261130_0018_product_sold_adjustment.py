"""Keep the admin's display sales adjustment separate from transaction counters."""
from alembic import context, op
import sqlalchemy as sa

revision = '20261130_0018'
down_revision = '20261127_0017'
branch_labels = depends_on = None
RULES = {}
ALL_TABLES = ('products',)
COLUMN = 'sold_count_adjustment'


def table_issues(connection, *, allow_missing=False):
    inspector = sa.inspect(connection)
    if not inspector.has_table('products'):
        return ['missing_table:products']
    columns = {column['name']: column for column in inspector.get_columns('products')}
    column = columns.get(COLUMN)
    if column is None:
        return [] if allow_missing else ['missing_column:products.' + COLUMN]
    default = str(column.get('default')).strip("'()")
    if (column['nullable'] or not isinstance(column['type'], sa.BigInteger) or default != '0'
            or (connection.dialect.name == 'mysql' and not getattr(column['type'], 'unsigned', False))):
        return ['sold_adjustment_column_mismatch:products']
    return []


def row_issues(connection):
    if connection.exec_driver_sql('SELECT 1 FROM products WHERE sold_count_adjustment IS NULL OR sold_count_adjustment < 0 LIMIT 1').first():
        return ['invalid_product_sold_adjustment']
    return []


def trigger_definitions(): return {}
def trigger_issues(connection): return []


def upgrade():
    if not context.is_offline_mode():
        issues = table_issues(op.get_bind(), allow_missing=True)
        if issues:
            raise RuntimeError('Product sold adjustment migration schema mismatch: ' + ', '.join(issues))
        if COLUMN in {column['name'] for column in sa.inspect(op.get_bind()).get_columns('products')}:
            return
    op.execute(sa.text('ALTER TABLE products ADD COLUMN sold_count_adjustment BIGINT UNSIGNED NOT NULL DEFAULT 0'))


def downgrade():
    raise RuntimeError('Product sales adjustments contain admin data; restore a reviewed backup instead of dropping the column')
