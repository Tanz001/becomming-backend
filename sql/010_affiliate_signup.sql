-- Migration 010 — Affiliate self-signup and setup-fee payment tracking
-- Target: AWS RDS MySQL 8+
-- Safe to re-run.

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
    'ALTER TABLE affiliates ADD COLUMN setup_fee_paid TINYINT(1) NOT NULL DEFAULT 0 AFTER notes',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'affiliates' AND COLUMN_NAME = 'setup_fee_paid'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE affiliates ADD COLUMN setup_fee_amount DECIMAL(10,2) NULL AFTER setup_fee_paid',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'affiliates' AND COLUMN_NAME = 'setup_fee_amount'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE affiliates ADD COLUMN setup_paypal_order_id VARCHAR(64) NULL AFTER setup_fee_amount',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'affiliates' AND COLUMN_NAME = 'setup_paypal_order_id'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Affiliates created before self-signup are treated as already settled.
UPDATE affiliates
SET setup_fee_paid = 1
WHERE NOT EXISTS (
  SELECT 1 FROM schema_migrations WHERE id = '010_affiliate_signup'
);

INSERT INTO schema_migrations (id)
VALUES ('010_affiliate_signup')
ON DUPLICATE KEY UPDATE applied_at = applied_at;
