-- Migration 013 — Patient signup source, storefront attribution, checkout account
-- Target: AWS RDS MySQL 8+
-- Safe to re-run.
--
-- RDS:
--   1. Select the Becoming database in the query editor.
--   2. Run this whole file.
--   3. Confirm: SHOW COLUMNS FROM patients LIKE 'signup_source';

USE becoming_master;

SET NAMES utf8mb4;
SET @db := DATABASE();

CREATE TABLE IF NOT EXISTS schema_migrations (
  id VARCHAR(80) PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE patients ADD COLUMN signup_source ENUM(''landing'',''storefront'') NOT NULL DEFAULT ''landing'' AFTER shipping_zip',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'signup_source'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE patients ADD COLUMN signup_affiliate_id CHAR(36) NULL AFTER signup_source',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'signup_affiliate_id'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE patients ADD COLUMN signup_store VARCHAR(80) NULL AFTER signup_affiliate_id',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'signup_store'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE patients ADD KEY idx_patients_signup_affiliate (signup_affiliate_id)',
    'SELECT 1'
  )
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND INDEX_NAME = 'idx_patients_signup_affiliate'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @fk := (
  SELECT CONSTRAINT_NAME
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = @db
    AND TABLE_NAME = 'patients'
    AND COLUMN_NAME = 'signup_affiliate_id'
    AND REFERENCED_TABLE_NAME = 'affiliates'
  LIMIT 1
);
SET @sql := IF(
  @fk IS NULL,
  'ALTER TABLE patients ADD CONSTRAINT fk_patients_signup_affiliate FOREIGN KEY (signup_affiliate_id) REFERENCES affiliates(id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @fk := (
  SELECT CONSTRAINT_NAME
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = @db
    AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'affiliate_id'
    AND REFERENCED_TABLE_NAME = 'affiliates'
  LIMIT 1
);
SET @sql := IF(
  @fk IS NOT NULL,
  CONCAT('ALTER TABLE orders DROP FOREIGN KEY `', @fk, '`'),
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

ALTER TABLE orders MODIFY affiliate_id CHAR(36) NULL;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE orders ADD CONSTRAINT fk_orders_aff FOREIGN KEY (affiliate_id) REFERENCES affiliates(id)',
    'SELECT 1'
  )
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = @db
    AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'affiliate_id'
    AND REFERENCED_TABLE_NAME = 'affiliates'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE orders ADD COLUMN patient_id CHAR(36) NULL AFTER affiliate_id',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'patient_id'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE orders ADD COLUMN purchase_channel ENUM(''landing'',''storefront'') NOT NULL DEFAULT ''storefront'' AFTER patient_id',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'purchase_channel'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE orders ADD KEY idx_orders_patient (patient_id)',
    'SELECT 1'
  )
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_patient'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @fk := (
  SELECT CONSTRAINT_NAME
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = @db
    AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'patient_id'
    AND REFERENCED_TABLE_NAME = 'patients'
  LIMIT 1
);
SET @sql := IF(
  @fk IS NULL,
  'ALTER TABLE orders ADD CONSTRAINT fk_orders_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Existing storefront customers keep first-touch affiliate attribution.
UPDATE patients p
JOIN (
  SELECT LOWER(o.customer_email) AS email, o.affiliate_id, s.subdomain
  FROM orders o
  JOIN affiliate_storefronts s ON s.affiliate_id = o.affiliate_id
  INNER JOIN (
    SELECT LOWER(customer_email) AS email, MIN(created_at) AS first_at
    FROM orders
    WHERE affiliate_id IS NOT NULL
    GROUP BY LOWER(customer_email)
  ) first_order
    ON first_order.email = LOWER(o.customer_email)
   AND first_order.first_at = o.created_at
) src ON src.email = p.email
SET
  p.signup_source = 'storefront',
  p.signup_affiliate_id = src.affiliate_id,
  p.signup_store = src.subdomain
WHERE p.signup_affiliate_id IS NULL
  AND src.affiliate_id IS NOT NULL;

INSERT INTO schema_migrations (id)
VALUES ('013_patient_signup')
ON DUPLICATE KEY UPDATE applied_at = applied_at;
