SET @meow_previous_sql_mode = @@SESSION.sql_mode;

SET @meow_previous_time_zone = @@SESSION.time_zone;

SET @meow_previous_innodb_strict_mode = @@SESSION.innodb_strict_mode;

SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,ONLY_FULL_GROUP_BY,NO_ZERO_DATE,NO_ZERO_IN_DATE', time_zone = '+00:00', innodb_strict_mode = ON;

-- Running upgrade 20261204_0022 -> 20261204_0023

ALTER TABLE cart_items ADD COLUMN configuration_required BOOL NOT NULL DEFAULT 0;

-- Alembic online also migrates unambiguous private simulator mappings to master lens types.

UPDATE cart_items SET configuration_required=1 WHERE lens_product_id IS NOT NULL OR (lens_index_id IS NOT NULL AND lens_type_id IS NULL);

UPDATE cart_items SET lens_product_id=NULL,lens_variant_id=NULL,lens_index_id=NULL;

UPDATE lens_indexes SET is_active=0;

UPDATE alembic_version SET version_num='20261204_0023' WHERE alembic_version.version_num = '20261204_0022';

SET SESSION sql_mode = @meow_previous_sql_mode, time_zone = @meow_previous_time_zone, innodb_strict_mode = @meow_previous_innodb_strict_mode;

