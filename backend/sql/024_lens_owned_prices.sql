SET @meow_previous_sql_mode = @@SESSION.sql_mode;

SET @meow_previous_time_zone = @@SESSION.time_zone;

SET @meow_previous_innodb_strict_mode = @@SESSION.innodb_strict_mode;

SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,ONLY_FULL_GROUP_BY,NO_ZERO_DATE,NO_ZERO_IN_DATE', time_zone = '+00:00', innodb_strict_mode = ON;

-- Running upgrade 20261204_0023 -> 20261204_0024

INSERT INTO categories (id,name,slug,group_type,code,is_active,sort_order,is_featured,enable_tinting) SELECT 'system-frame-only','Frame Only / Tanpa Lensa','system-frame-only','lens_type','frame-only',1,999,0,0 WHERE NOT EXISTS (SELECT 1 FROM categories WHERE group_type='lens_type' AND code IN ('frame-only','frameonly','frame_only','tanpa-lensa'));

INSERT INTO product_lens_types (product_id,lens_type_id,price,discount_price,is_active) SELECT p.id,c.id,p.price,p.discount_price,1 FROM products p JOIN product_categories t ON t.product_id=p.id JOIN categories c ON c.id=t.category_id AND c.group_type='lens_type' LEFT JOIN (SELECT DISTINCT product_id FROM product_lens_types) existing ON existing.product_id=p.id WHERE existing.product_id IS NULL;

INSERT INTO product_lens_types (product_id,lens_type_id,price,discount_price,is_active) SELECT p.id,(SELECT id FROM categories WHERE group_type='lens_type' AND code IN ('frame-only','frameonly','frame_only','tanpa-lensa') ORDER BY is_active DESC,id LIMIT 1),p.price,p.discount_price,1 FROM products p LEFT JOIN (SELECT DISTINCT product_id FROM product_lens_types) existing ON existing.product_id=p.id WHERE existing.product_id IS NULL;

INSERT INTO product_categories (product_id,category_id) SELECT t.product_id,t.lens_type_id FROM product_lens_types t LEFT JOIN product_categories c ON c.product_id=t.product_id AND c.category_id=t.lens_type_id WHERE c.product_id IS NULL;

UPDATE cart_items SET lens_type_id=(SELECT MIN(t.lens_type_id) FROM product_lens_types t JOIN categories c ON c.id=t.lens_type_id WHERE t.product_id=cart_items.product_id AND t.is_active=1 AND c.group_type='lens_type' AND c.code IN ('frame-only','frameonly','frame_only','tanpa-lensa')) WHERE lens_type_id IS NULL;

UPDATE cart_items SET configuration_required=1 WHERE NOT EXISTS (SELECT 1 FROM product_lens_types t JOIN categories c ON c.id=t.lens_type_id WHERE t.product_id=cart_items.product_id AND t.lens_type_id=cart_items.lens_type_id AND t.is_active=1 AND c.is_active=1);

UPDATE products SET price=0,discount_price=NULL,flash_sale_price=NULL;

UPDATE product_variants SET price_override=NULL;

DELIMITER $$

DROP TRIGGER IF EXISTS meow_0024_products_insert$$

CREATE TRIGGER meow_0024_products_insert BEFORE INSERT ON products FOR EACH ROW BEGIN IF (NEW.price=0 AND NEW.discount_price IS NULL AND NEW.flash_sale_price IS NULL) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_products_lens_owned'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0024_products_update$$

CREATE TRIGGER meow_0024_products_update BEFORE UPDATE ON products FOR EACH ROW BEGIN IF (NEW.price=0 AND NEW.discount_price IS NULL AND NEW.flash_sale_price IS NULL) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_products_lens_owned'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0024_product_variants_insert$$

CREATE TRIGGER meow_0024_product_variants_insert BEFORE INSERT ON product_variants FOR EACH ROW BEGIN IF (NEW.price_override IS NULL) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_variants_no_price_override'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0024_product_variants_update$$

CREATE TRIGGER meow_0024_product_variants_update BEFORE UPDATE ON product_variants FOR EACH ROW BEGIN IF (NEW.price_override IS NULL) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_variants_no_price_override'; END IF; END$$

DELIMITER ;

UPDATE alembic_version SET version_num='20261204_0024' WHERE alembic_version.version_num = '20261204_0023';

SET SESSION sql_mode = @meow_previous_sql_mode, time_zone = @meow_previous_time_zone, innodb_strict_mode = @meow_previous_innodb_strict_mode;

