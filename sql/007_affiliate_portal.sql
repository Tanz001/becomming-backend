-- Affiliate portal: permissions + demo login linked to an affiliate
USE becoming_master;

INSERT INTO permissions (module, action) VALUES
  ('affiliate_portal', 'view'),
  ('affiliate_portal', 'edit')
ON DUPLICATE KEY UPDATE module = VALUES(module);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'affiliate'
  AND p.module = 'affiliate_portal'
  AND p.action IN ('view', 'edit');

-- Demo affiliate user (password: Admin123!)
INSERT INTO users (id, email, password_hash, full_name, role_id, status)
SELECT
  '22222222-2222-2222-2222-222222222222',
  'affiliate@becoming.local',
  '$2a$10$5emczugaCjzIZpRB0cgaIuoyr6Uo98G20J2k3fH1dYAOic5Ynm5LK',
  'Demo Affiliate',
  r.id,
  'active'
FROM roles r
WHERE r.code = 'affiliate'
ON DUPLICATE KEY UPDATE
  password_hash = VALUES(password_hash),
  full_name = VALUES(full_name),
  role_id = VALUES(role_id),
  status = VALUES(status);

-- Ensure a demo affiliate org exists and is linked to the user
INSERT INTO affiliates (
  id, user_id, name, code, contact_name, email, phone, city, state, status, tier,
  contract_start, last_activity_at, notes
) VALUES (
  '33333333-3333-3333-3333-333333333333',
  '22222222-2222-2222-2222-222222222222',
  'Demo Partner Wellness',
  'DEMOAFF',
  'Demo Affiliate',
  'affiliate@becoming.local',
  '',
  'Austin',
  'TX',
  'Active',
  'Growth',
  CURDATE(),
  UTC_TIMESTAMP(),
  'Seeded affiliate portal demo account'
)
ON DUPLICATE KEY UPDATE
  user_id = VALUES(user_id),
  status = VALUES(status),
  name = VALUES(name);

INSERT INTO affiliate_storefronts (
  affiliate_id, brand_name, tagline, logo_url, primary_color, accent_color,
  support_email, subdomain, is_published
) VALUES (
  '33333333-3333-3333-3333-333333333333',
  'Demo Partner Wellness',
  'Care that meets you where you are',
  NULL,
  '#0B0B10',
  '#F5A623',
  'affiliate@becoming.local',
  'demoaff',
  1
)
ON DUPLICATE KEY UPDATE
  brand_name = VALUES(brand_name),
  subdomain = VALUES(subdomain),
  is_published = VALUES(is_published);

INSERT INTO affiliate_accounts (
  affiliate_id, legal_name, billing_email, payout_method, payout_email
) VALUES (
  '33333333-3333-3333-3333-333333333333',
  'Demo Partner Wellness',
  'affiliate@becoming.local',
  'paypal',
  'affiliate@becoming.local'
)
ON DUPLICATE KEY UPDATE
  payout_email = VALUES(payout_email);

INSERT INTO affiliate_commission_rules (id, affiliate_id, product_id, type, rate, is_default)
SELECT '44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333', NULL, 'percentage', 10, 1
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM affiliate_commission_rules
  WHERE affiliate_id = '33333333-3333-3333-3333-333333333333' AND is_default = 1
);

-- Assign a few active products if catalog exists
INSERT IGNORE INTO affiliate_products (affiliate_id, product_id, enabled, custom_price)
SELECT '33333333-3333-3333-3333-333333333333', p.id, 1, NULL
FROM products p
WHERE p.is_active = 1
ORDER BY p.created_at DESC
LIMIT 8;
