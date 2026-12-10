-- Additive migration: product storefront fields + affiliates suite
-- Skip ALTER columns if you already ran an updated 001_init_schema.sql
USE becoming_master;

-- Products: affiliate/storefront catalog fields (ignore errors if columns exist)
-- ALTER TABLE products ADD COLUMN image_url VARCHAR(500) NULL AFTER description;
-- ALTER TABLE products ADD COLUMN short_description VARCHAR(500) NULL AFTER image_url;
-- ALTER TABLE products ADD COLUMN base_price DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER short_description;

SET @db := DATABASE();

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE products ADD COLUMN image_url VARCHAR(500) NULL AFTER description',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'products' AND COLUMN_NAME = 'image_url'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE products ADD COLUMN short_description VARCHAR(500) NULL AFTER image_url',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'products' AND COLUMN_NAME = 'short_description'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE products ADD COLUMN base_price DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER short_description',
    'SELECT 1'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'products' AND COLUMN_NAME = 'base_price'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------------------------------------------------------------------------
-- Affiliates (partners with storefronts)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS affiliates (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NULL,
  name VARCHAR(200) NOT NULL,
  code VARCHAR(40) NOT NULL,
  contact_name VARCHAR(150) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(40) NULL,
  city VARCHAR(100) NOT NULL,
  state CHAR(2) NOT NULL,
  status ENUM('Active','Pending','Paused','Churned') NOT NULL DEFAULT 'Pending',
  tier ENUM('Strategic','Growth','Emerging') NOT NULL DEFAULT 'Emerging',
  patients_referred INT UNSIGNED NOT NULL DEFAULT 0,
  monthly_revenue DECIMAL(12,2) NOT NULL DEFAULT 0,
  contract_start DATE NOT NULL,
  last_activity_at DATETIME NULL,
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_affiliates_code (code),
  UNIQUE KEY uq_affiliates_email (email),
  UNIQUE KEY uq_affiliates_user (user_id),
  CONSTRAINT fk_aff_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_aff_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS affiliate_storefronts (
  affiliate_id CHAR(36) PRIMARY KEY,
  brand_name VARCHAR(200) NOT NULL,
  tagline VARCHAR(255) NULL,
  logo_url VARCHAR(500) NULL,
  favicon_url VARCHAR(500) NULL,
  primary_color CHAR(7) NOT NULL DEFAULT '#0B0B10',
  accent_color CHAR(7) NOT NULL DEFAULT '#F5A623',
  support_email VARCHAR(255) NULL,
  subdomain VARCHAR(80) NOT NULL,
  custom_domain VARCHAR(255) NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  meta_title VARCHAR(160) NULL,
  meta_description VARCHAR(320) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_store_subdomain (subdomain),
  CONSTRAINT fk_store_aff FOREIGN KEY (affiliate_id) REFERENCES affiliates(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS affiliate_domains (
  id CHAR(36) PRIMARY KEY,
  affiliate_id CHAR(36) NOT NULL,
  host VARCHAR(255) NOT NULL,
  type ENUM('subdomain','custom') NOT NULL DEFAULT 'subdomain',
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  verified TINYINT(1) NOT NULL DEFAULT 0,
  ssl_status ENUM('pending','active','failed') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_aff_domain_host (host),
  CONSTRAINT fk_dom_aff FOREIGN KEY (affiliate_id) REFERENCES affiliates(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS affiliate_accounts (
  affiliate_id CHAR(36) PRIMARY KEY,
  legal_name VARCHAR(200) NULL,
  billing_email VARCHAR(255) NULL,
  tax_id_masked VARCHAR(40) NULL,
  payout_method ENUM('ach','paypal','wire','check') NOT NULL DEFAULT 'ach',
  payout_email VARCHAR(255) NULL,
  bank_name VARCHAR(120) NULL,
  account_last4 CHAR(4) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_acct_aff FOREIGN KEY (affiliate_id) REFERENCES affiliates(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS affiliate_commission_rules (
  id CHAR(36) PRIMARY KEY,
  affiliate_id CHAR(36) NOT NULL,
  product_id CHAR(36) NULL,
  type ENUM('percentage','fixed') NOT NULL DEFAULT 'percentage',
  rate DECIMAL(10,2) NOT NULL DEFAULT 0,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_comm_aff FOREIGN KEY (affiliate_id) REFERENCES affiliates(id) ON DELETE CASCADE,
  CONSTRAINT fk_comm_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS affiliate_products (
  affiliate_id CHAR(36) NOT NULL,
  product_id CHAR(36) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  custom_price DECIMAL(10,2) NULL,
  PRIMARY KEY (affiliate_id, product_id),
  CONSTRAINT fk_ap_aff FOREIGN KEY (affiliate_id) REFERENCES affiliates(id) ON DELETE CASCADE,
  CONSTRAINT fk_ap_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;
