-- Migration 009 — Admin product base prices stay independent of Heroship clinic cost,
-- affiliate commission is markup, and admin-controlled affiliate account fees.
-- Target: AWS RDS MySQL 8+
-- Safe to re-run.

USE becoming_master;

SET NAMES utf8mb4;
SET @db := DATABASE();

CREATE TABLE IF NOT EXISTS schema_migrations (
  id VARCHAR(80) PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO platform_settings (setting_key, setting_value) VALUES
  ('affiliate_setup_fee', '1000.00'),
  ('affiliate_monthly_fee', '500.00')
ON DUPLICATE KEY UPDATE setting_key = setting_key;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE order_items ADD COLUMN base_unit_price DECIMAL(10,2) NULL AFTER unit_price',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'order_items' AND COLUMN_NAME = 'base_unit_price'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

INSERT INTO schema_migrations (id)
VALUES ('009_affiliate_pricing_fees')
ON DUPLICATE KEY UPDATE applied_at = applied_at;
