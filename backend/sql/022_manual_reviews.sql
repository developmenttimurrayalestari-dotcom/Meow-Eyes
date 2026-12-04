SET @meow_previous_sql_mode = @@SESSION.sql_mode;

SET @meow_previous_time_zone = @@SESSION.time_zone;

SET @meow_previous_innodb_strict_mode = @@SESSION.innodb_strict_mode;

SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,ONLY_FULL_GROUP_BY,NO_ZERO_DATE,NO_ZERO_IN_DATE', time_zone = '+00:00', innodb_strict_mode = ON;

-- Running upgrade 20261204_0021 -> 20261204_0022

ALTER TABLE product_reviews ADD COLUMN source VARCHAR(16) NOT NULL DEFAULT 'customer';

ALTER TABLE product_reviews ADD COLUMN created_by VARCHAR(64) COLLATE utf8mb4_bin NULL, ADD CONSTRAINT fk_manual_review_creator FOREIGN KEY(created_by) REFERENCES users(user_id) ON DELETE RESTRICT;

ALTER TABLE product_reviews MODIFY user_id VARCHAR(64) COLLATE utf8mb4_bin NULL;

DELIMITER $$

DROP TRIGGER IF EXISTS meow_0022_product_reviews_insert$$

CREATE TRIGGER meow_0022_product_reviews_insert BEFORE INSERT ON product_reviews FOR EACH ROW BEGIN IF ((NEW.source = 'customer' AND NEW.user_id IS NOT NULL) OR (NEW.source = 'admin' AND NEW.created_by IS NOT NULL AND NEW.verified_purchase = 0 AND NEW.order_id IS NULL AND NEW.order_item_id IS NULL AND NEW.order_component_id IS NULL)) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_product_reviews_provenance'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0022_product_reviews_update$$

CREATE TRIGGER meow_0022_product_reviews_update BEFORE UPDATE ON product_reviews FOR EACH ROW BEGIN IF ((NEW.source = 'customer' AND NEW.user_id IS NOT NULL) OR (NEW.source = 'admin' AND NEW.created_by IS NOT NULL AND NEW.verified_purchase = 0 AND NEW.order_id IS NULL AND NEW.order_item_id IS NULL AND NEW.order_component_id IS NULL)) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_product_reviews_provenance'; END IF; END$$

DELIMITER ;

UPDATE alembic_version SET version_num='20261204_0022' WHERE alembic_version.version_num = '20261204_0021';

SET SESSION sql_mode = @meow_previous_sql_mode, time_zone = @meow_previous_time_zone, innodb_strict_mode = @meow_previous_innodb_strict_mode;

