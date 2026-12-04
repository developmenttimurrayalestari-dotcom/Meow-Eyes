SET @meow_previous_sql_mode = @@SESSION.sql_mode;

SET @meow_previous_time_zone = @@SESSION.time_zone;

SET @meow_previous_innodb_strict_mode = @@SESSION.innodb_strict_mode;

SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,ONLY_FULL_GROUP_BY,NO_ZERO_DATE,NO_ZERO_IN_DATE', time_zone = '+00:00', innodb_strict_mode = ON;

-- Running upgrade 20261130_0018 -> 20261204_0019

ALTER TABLE categories ADD COLUMN enable_tinting BOOL NOT NULL DEFAULT 0;

UPDATE categories SET enable_tinting=1 WHERE group_type='lens_type' AND code NOT IN ('frame-only','frame_only','frameonly');

ALTER TABLE cart_items ADD COLUMN lens_type_id VARCHAR(64) COLLATE utf8mb4_bin NULL, ADD CONSTRAINT fk_cart_lens_type FOREIGN KEY (lens_type_id) REFERENCES categories(id) ON DELETE RESTRICT;

ALTER TABLE cart_items ADD COLUMN lens_normal_price NUMERIC(18,2) NULL;

ALTER TABLE cart_items ADD COLUMN lens_discount_price NUMERIC(18,2) NULL;

CREATE TABLE product_lens_types (
    product_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    lens_type_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    price NUMERIC(18, 2) NOT NULL, 
    discount_price NUMERIC(18, 2), 
    is_active BOOL NOT NULL DEFAULT '1', 
    CONSTRAINT pk_product_lens_types PRIMARY KEY (product_id, lens_type_id), 
    CONSTRAINT fk_product_lens_types_product_id_products_id FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE CASCADE, 
    CONSTRAINT fk_product_lens_types_lens_type_id_categories_id FOREIGN KEY(lens_type_id) REFERENCES categories (id) ON DELETE RESTRICT
)ENGINE=InnoDB CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC COLLATE utf8mb4_unicode_ci;

CREATE TABLE order_item_lens_prices (
    order_item_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    lens_type_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    lens_type_name VARCHAR(255) NOT NULL, 
    price NUMERIC(18, 2) NOT NULL, 
    discount_price NUMERIC(18, 2), 
    unit_price NUMERIC(18, 2) NOT NULL, 
    CONSTRAINT pk_order_item_lens_prices PRIMARY KEY (order_item_id), 
    CONSTRAINT fk_order_item_lens_prices_order_item_id_order_items_id FOREIGN KEY(order_item_id) REFERENCES order_items (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_order_item_lens_prices_lens_type_id_categories_id FOREIGN KEY(lens_type_id) REFERENCES categories (id) ON DELETE RESTRICT
)ENGINE=InnoDB CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC COLLATE utf8mb4_unicode_ci;

DELIMITER $$

DROP TRIGGER IF EXISTS meow_0019_order_item_lens_prices_insert$$

CREATE TRIGGER meow_0019_order_item_lens_prices_insert BEFORE INSERT ON order_item_lens_prices FOR EACH ROW BEGIN IF (NEW.price >= 0 AND NEW.unit_price >= 0 AND (NEW.discount_price IS NULL OR (NEW.discount_price >= 0 AND NEW.discount_price <= NEW.price))) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_order_item_lens_prices_prices'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0019_order_item_lens_prices_update$$

CREATE TRIGGER meow_0019_order_item_lens_prices_update BEFORE UPDATE ON order_item_lens_prices FOR EACH ROW BEGIN IF (NEW.price >= 0 AND NEW.unit_price >= 0 AND (NEW.discount_price IS NULL OR (NEW.discount_price >= 0 AND NEW.discount_price <= NEW.price))) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_order_item_lens_prices_prices'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0019_product_lens_types_insert$$

CREATE TRIGGER meow_0019_product_lens_types_insert BEFORE INSERT ON product_lens_types FOR EACH ROW BEGIN IF (NEW.price >= 0 AND (NEW.discount_price IS NULL OR (NEW.discount_price >= 0 AND NEW.discount_price <= NEW.price))) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_product_lens_types_prices'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0019_product_lens_types_update$$

CREATE TRIGGER meow_0019_product_lens_types_update BEFORE UPDATE ON product_lens_types FOR EACH ROW BEGIN IF (NEW.price >= 0 AND (NEW.discount_price IS NULL OR (NEW.discount_price >= 0 AND NEW.discount_price <= NEW.price))) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_product_lens_types_prices'; END IF; END$$

DELIMITER ;

UPDATE alembic_version SET version_num='20261204_0019' WHERE alembic_version.version_num = '20261130_0018';

SET SESSION sql_mode = @meow_previous_sql_mode, time_zone = @meow_previous_time_zone, innodb_strict_mode = @meow_previous_innodb_strict_mode;

