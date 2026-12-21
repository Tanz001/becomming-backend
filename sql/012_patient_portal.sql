-- Migration 012 — Patient portal profile, permissions, and demo login
-- Target: AWS RDS MySQL 8+
-- Safe to re-run.
--
-- RDS:
--   1. Select the Becoming database in the query editor.
--   2. Run this whole file.
--   3. Confirm: SHOW TABLES LIKE 'patients';

USE becoming_master;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id VARCHAR(80) PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS patients (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NULL,
  email VARCHAR(255) NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  phone VARCHAR(40) NULL,
  shipping_address VARCHAR(255) NULL,
  shipping_apt VARCHAR(80) NULL,
  shipping_city VARCHAR(100) NULL,
  shipping_state VARCHAR(80) NULL,
  shipping_zip VARCHAR(20) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_patients_email (email),
  UNIQUE KEY uq_patients_user (user_id),
  CONSTRAINT fk_patients_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO permissions (module, action) VALUES
  ('patient_portal', 'view'),
  ('patient_portal', 'edit')
ON DUPLICATE KEY UPDATE module = VALUES(module);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'patient'
  AND p.module = 'patient_portal'
  AND p.action IN ('view', 'edit');

-- Demo patient (password: Admin123!)
INSERT INTO users (id, email, password_hash, full_name, role_id, status)
SELECT
  '55555555-5555-5555-5555-555555555555',
  'patient@becoming.local',
  '$2a$10$5emczugaCjzIZpRB0cgaIuoyr6Uo98G20J2k3fH1dYAOic5Ynm5LK',
  'Demo Patient',
  r.id,
  'active'
FROM roles r
WHERE r.code = 'patient'
ON DUPLICATE KEY UPDATE
  password_hash = VALUES(password_hash),
  full_name = VALUES(full_name),
  role_id = VALUES(role_id),
  status = VALUES(status);

INSERT INTO patients (id, user_id, email, first_name, last_name, phone)
SELECT
  '66666666-6666-6666-6666-666666666666',
  '55555555-5555-5555-5555-555555555555',
  'patient@becoming.local',
  'Demo',
  'Patient',
  ''
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM patients WHERE email = 'patient@becoming.local' OR user_id = '55555555-5555-5555-5555-555555555555'
);

-- If a storefront order already exists, give that customer a patient login
-- with the same demo password so the portal can show real orders.
INSERT INTO users (id, email, password_hash, full_name, role_id, status)
SELECT
  UUID(),
  LOWER(o.customer_email),
  '$2a$10$5emczugaCjzIZpRB0cgaIuoyr6Uo98G20J2k3fH1dYAOic5Ynm5LK',
  TRIM(CONCAT(o.customer_first_name, ' ', o.customer_last_name)),
  r.id,
  'active'
FROM orders o
JOIN roles r ON r.code = 'patient'
WHERE NOT EXISTS (
  SELECT 1 FROM users u WHERE u.email = LOWER(o.customer_email)
)
ORDER BY o.created_at DESC
LIMIT 1;

INSERT INTO patients (
  id, user_id, email, first_name, last_name, phone,
  shipping_address, shipping_apt, shipping_city, shipping_state, shipping_zip
)
SELECT
  UUID(),
  u.id,
  LOWER(o.customer_email),
  o.customer_first_name,
  o.customer_last_name,
  o.customer_phone,
  o.shipping_address,
  o.shipping_apt,
  o.shipping_city,
  o.shipping_state,
  o.shipping_zip
FROM orders o
JOIN users u ON u.email = LOWER(o.customer_email)
JOIN roles r ON r.id = u.role_id AND r.code = 'patient'
WHERE NOT EXISTS (
  SELECT 1 FROM patients p WHERE p.email = LOWER(o.customer_email) OR p.user_id = u.id
)
ORDER BY o.created_at DESC
LIMIT 1;

INSERT INTO schema_migrations (id)
VALUES ('012_patient_portal')
ON DUPLICATE KEY UPDATE applied_at = applied_at;
