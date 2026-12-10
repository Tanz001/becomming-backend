-- Becoming Master — Phase 1 schema
-- Run against MySQL 8+ (local or AWS RDS)

CREATE DATABASE IF NOT EXISTS becoming_master
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE becoming_master;

-- ---------------------------------------------------------------------------
-- Identity & RBAC (multi-portal)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS roles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  label VARCHAR(100) NOT NULL,
  portal ENUM('admin','doctor','patient','affiliate','pharmacy') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS permissions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  module VARCHAR(50) NOT NULL,
  action VARCHAR(20) NOT NULL,
  UNIQUE KEY uq_perm (module, action)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INT UNSIGNED NOT NULL,
  permission_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  role_id INT UNSIGNED NOT NULL,
  status ENUM('active','invited','disabled') NOT NULL DEFAULT 'active',
  last_login_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Feature 1 — Providers
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS providers (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  credentials VARCHAR(50) NOT NULL DEFAULT 'MD',
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(40) NULL,
  npi CHAR(10) NOT NULL,
  specialty ENUM(
    'Weight Care',
    'Hormone Therapy',
    'Sexual Health',
    'Dermatology',
    'Hair Restoration',
    'Mental Health',
    'Primary Care',
    'Longevity'
  ) NOT NULL,
  status ENUM('Active','Pending','Inactive','Suspended') NOT NULL DEFAULT 'Pending',
  notes TEXT NULL,
  consults_completed INT UNSIGNED NOT NULL DEFAULT 0,
  avg_review_hours DECIMAL(6,2) NOT NULL DEFAULT 0,
  joined_date DATE NOT NULL,
  last_active_at DATETIME NULL,
  created_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_providers_email (email),
  UNIQUE KEY uq_providers_npi (npi),
  UNIQUE KEY uq_providers_user (user_id),
  CONSTRAINT fk_providers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_providers_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS provider_licensed_states (
  provider_id CHAR(36) NOT NULL,
  state_code CHAR(2) NOT NULL,
  PRIMARY KEY (provider_id, state_code),
  CONSTRAINT fk_pls_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Feature 2 — Pharmacies
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS pharmacies (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  code VARCHAR(20) NOT NULL,
  contact_name VARCHAR(150) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(40) NULL,
  city VARCHAR(100) NOT NULL,
  state CHAR(2) NOT NULL,
  status ENUM('Active','Onboarding','Paused','Low Activity') NOT NULL DEFAULT 'Onboarding',
  orders_handled INT UNSIGNED NOT NULL DEFAULT 0,
  avg_fulfillment_hours DECIMAL(8,2) NOT NULL DEFAULT 0,
  on_time_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  error_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  created_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pharmacies_code (code),
  CONSTRAINT fk_pharmacies_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pharmacy_licensed_states (
  pharmacy_id CHAR(36) NOT NULL,
  state_code CHAR(2) NOT NULL,
  PRIMARY KEY (pharmacy_id, state_code),
  CONSTRAINT fk_phls_pharmacy FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Feature 3 — Products (treatments catalog)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS products (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  slug VARCHAR(220) NOT NULL,
  category ENUM(
    'Weight Management',
    'Hormone Therapy',
    'Dermatology',
    'Sexual Wellness',
    'Hair Restoration',
    'Longevity'
  ) NOT NULL,
  description TEXT NULL,
  image_url VARCHAR(500) NULL,
  short_description VARCHAR(500) NULL,
  base_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  monthly_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  quarterly_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  consultation_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  partner_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  markup_type ENUM('percentage','fixed') NOT NULL DEFAULT 'percentage',
  markup_value DECIMAL(10,2) NOT NULL DEFAULT 0,
  created_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_products_slug (slug),
  CONSTRAINT fk_products_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_medications (
  id CHAR(36) PRIMARY KEY,
  product_id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  dosage VARCHAR(100) NOT NULL,
  form ENUM('Injectable','Oral Capsule','Topical Cream','Sublingual Troche','Oral Tablet') NOT NULL,
  strength VARCHAR(100) NOT NULL,
  medication_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_pm_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_variants (
  id CHAR(36) PRIMARY KEY,
  product_id CHAR(36) NOT NULL,
  label VARCHAR(120) NOT NULL,
  dosage_tier VARCHAR(255) NOT NULL,
  price_delta DECIMAL(10,2) NOT NULL DEFAULT 0,
  sku VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_pv_sku (sku),
  CONSTRAINT fk_pv_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_available_states (
  product_id CHAR(36) NOT NULL,
  state_code CHAR(2) NOT NULL,
  PRIMARY KEY (product_id, state_code),
  CONSTRAINT fk_pas_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_pharmacies (
  product_id CHAR(36) NOT NULL,
  pharmacy_id CHAR(36) NOT NULL,
  priority INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (product_id, pharmacy_id),
  CONSTRAINT fk_pp_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_pp_pharmacy FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
) ENGINE=InnoDB;
