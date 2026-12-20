-- Migration 011 — Monthly affiliate platform fees
-- Target: AWS RDS MySQL 8+
-- Safe to re-run.
--
-- RDS:
--   1. Select the Becoming database in the query editor.
--   2. Run this whole file.
--   3. Confirm: SHOW TABLES LIKE 'affiliate_monthly_payments';

USE becoming_master;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id VARCHAR(80) PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS affiliate_monthly_payments (
  id CHAR(36) PRIMARY KEY,
  affiliate_id CHAR(36) NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  status ENUM('pending','paid','failed','refunded') NOT NULL DEFAULT 'pending',
  paypal_order_id VARCHAR(64) NULL,
  paypal_capture_id VARCHAR(64) NULL,
  paid_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_amp_affiliate_period (affiliate_id, period_start),
  UNIQUE KEY uq_amp_paypal_order (paypal_order_id),
  UNIQUE KEY uq_amp_paypal_capture (paypal_capture_id),
  KEY idx_amp_status (status),
  KEY idx_amp_period (period_start),
  CONSTRAINT fk_amp_aff FOREIGN KEY (affiliate_id) REFERENCES affiliates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO schema_migrations (id)
VALUES ('011_affiliate_monthly_payments')
ON DUPLICATE KEY UPDATE applied_at = applied_at;
