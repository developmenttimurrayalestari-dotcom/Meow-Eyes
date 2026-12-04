SET @meow_previous_sql_mode = @@SESSION.sql_mode;

SET @meow_previous_time_zone = @@SESSION.time_zone;

SET @meow_previous_innodb_strict_mode = @@SESSION.innodb_strict_mode;

SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,ONLY_FULL_GROUP_BY,NO_ZERO_DATE,NO_ZERO_IN_DATE', time_zone = '+00:00', innodb_strict_mode = ON;

-- Running upgrade 20261204_0020 -> 20261204_0021

ALTER TABLE vouchers ADD COLUMN voucher_type VARCHAR(32) NOT NULL DEFAULT 'discount';

ALTER TABLE vouchers ADD COLUMN cashback_expiry_days INT NULL;

CREATE TABLE order_vouchers (
    order_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    voucher_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    voucher_type VARCHAR(32) NOT NULL, 
    code VARCHAR(128) NOT NULL, 
    name VARCHAR(255) NOT NULL, 
    discount_amount NUMERIC(18, 2) NOT NULL DEFAULT '0', 
    cashback_amount NUMERIC(18, 2) NOT NULL DEFAULT '0', 
    cashback_points BIGINT NOT NULL DEFAULT '0', 
    rate_snapshot NUMERIC(18, 4) NOT NULL, 
    rate_version INTEGER NOT NULL, 
    expiry_days INTEGER, 
    credited_at DATETIME(6), 
    CONSTRAINT pk_order_vouchers PRIMARY KEY (order_id, voucher_id), 
    CONSTRAINT uq_order_vouchers_order_id_voucher_type UNIQUE (order_id, voucher_type), 
    CONSTRAINT fk_order_vouchers_order_id_orders_id FOREIGN KEY(order_id) REFERENCES orders (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_order_vouchers_voucher_id_vouchers_id FOREIGN KEY(voucher_id) REFERENCES vouchers (id) ON DELETE RESTRICT
)ENGINE=InnoDB CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC COLLATE utf8mb4_unicode_ci;

UPDATE vouchers SET voucher_type='free_shipping' WHERE discount_type='free_shipping';

CREATE INDEX ix_voucher_redemptions_order_owner ON voucher_redemptions (order_id, user_id);

ALTER TABLE voucher_redemptions DROP INDEX uq_voucher_redemptions_order_id;

ALTER TABLE voucher_redemptions ADD CONSTRAINT uq_voucher_redemptions_order_id_voucher_id UNIQUE (order_id, voucher_id);

DELIMITER $$

DROP TRIGGER IF EXISTS meow_0021_order_vouchers_insert$$

CREATE TRIGGER meow_0021_order_vouchers_insert BEFORE INSERT ON order_vouchers FOR EACH ROW BEGIN IF (NEW.discount_amount >= 0 AND NEW.cashback_amount >= 0 AND NEW.cashback_points >= 0 AND NEW.rate_snapshot > 0) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_order_vouchers_amounts'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0021_order_vouchers_update$$

CREATE TRIGGER meow_0021_order_vouchers_update BEFORE UPDATE ON order_vouchers FOR EACH ROW BEGIN IF (NEW.discount_amount >= 0 AND NEW.cashback_amount >= 0 AND NEW.cashback_points >= 0 AND NEW.rate_snapshot > 0) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_order_vouchers_amounts'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0021_vouchers_insert$$

CREATE TRIGGER meow_0021_vouchers_insert BEFORE INSERT ON vouchers FOR EACH ROW BEGIN IF (NEW.voucher_type IN ('discount','cashback','free_shipping') AND (NEW.cashback_expiry_days IS NULL OR NEW.cashback_expiry_days >= 1) AND (NEW.voucher_type <> 'cashback' OR NEW.discount_type IN ('percent','nominal'))) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_vouchers_benefit'; END IF; END$$

DROP TRIGGER IF EXISTS meow_0021_vouchers_update$$

CREATE TRIGGER meow_0021_vouchers_update BEFORE UPDATE ON vouchers FOR EACH ROW BEGIN IF (NEW.voucher_type IN ('discount','cashback','free_shipping') AND (NEW.cashback_expiry_days IS NULL OR NEW.cashback_expiry_days >= 1) AND (NEW.voucher_type <> 'cashback' OR NEW.discount_type IN ('percent','nominal'))) IS FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid ck_vouchers_benefit'; END IF; END$$

DELIMITER ;

UPDATE alembic_version SET version_num='20261204_0021' WHERE alembic_version.version_num = '20261204_0020';

SET SESSION sql_mode = @meow_previous_sql_mode, time_zone = @meow_previous_time_zone, innodb_strict_mode = @meow_previous_innodb_strict_mode;

