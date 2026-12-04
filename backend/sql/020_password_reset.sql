SET @meow_previous_sql_mode = @@SESSION.sql_mode;

SET @meow_previous_time_zone = @@SESSION.time_zone;

SET @meow_previous_innodb_strict_mode = @@SESSION.innodb_strict_mode;

SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,ONLY_FULL_GROUP_BY,NO_ZERO_DATE,NO_ZERO_IN_DATE', time_zone = '+00:00', innodb_strict_mode = ON;

-- Running upgrade 20261204_0019 -> 20261204_0020

CREATE TABLE password_resets (
    id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    token_hash VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
    expires_at DATETIME(6) NOT NULL, 
    used_at DATETIME(6), 
    created_at DATETIME(6) NOT NULL DEFAULT now(6), 
    CONSTRAINT pk_password_resets PRIMARY KEY (id), 
    CONSTRAINT fk_password_resets_user_id_users_user_id FOREIGN KEY(user_id) REFERENCES users (user_id) ON DELETE CASCADE, 
    CONSTRAINT uq_password_resets_token_hash UNIQUE (token_hash)
)ENGINE=InnoDB CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC COLLATE utf8mb4_unicode_ci;

CREATE INDEX ix_password_resets_user_date ON password_resets (user_id, created_at);

UPDATE alembic_version SET version_num='20261204_0020' WHERE alembic_version.version_num = '20261204_0019';

SET SESSION sql_mode = @meow_previous_sql_mode, time_zone = @meow_previous_time_zone, innodb_strict_mode = @meow_previous_innodb_strict_mode;

