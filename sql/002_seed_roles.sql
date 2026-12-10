-- Roles, permissions, and admin/portal role grants
USE becoming_master;

INSERT INTO roles (code, label, portal) VALUES
  ('super_admin', 'Super Admin', 'admin'),
  ('ops_admin', 'Ops Admin', 'admin'),
  ('support_agent', 'Support Agent', 'admin'),
  ('provider', 'Provider', 'doctor'),
  ('patient', 'Patient', 'patient'),
  ('affiliate', 'Affiliate Partner', 'affiliate'),
  ('pharmacy_manager', 'Pharmacy Manager', 'pharmacy')
ON DUPLICATE KEY UPDATE label = VALUES(label), portal = VALUES(portal);

-- Modules aligned with the admin portal
INSERT INTO permissions (module, action) VALUES
  ('providers', 'view'), ('providers', 'create'), ('providers', 'edit'), ('providers', 'delete'),
  ('pharmacies', 'view'), ('pharmacies', 'create'), ('pharmacies', 'edit'), ('pharmacies', 'delete'),
  ('products', 'view'), ('products', 'create'), ('products', 'edit'), ('products', 'delete'),
  ('treatments', 'view'), ('treatments', 'create'), ('treatments', 'edit'), ('treatments', 'delete'),
  ('patients', 'view'), ('patients', 'create'), ('patients', 'edit'), ('patients', 'delete'),
  ('orders', 'view'), ('orders', 'create'), ('orders', 'edit'), ('orders', 'delete'),
  ('leads', 'view'), ('leads', 'create'), ('leads', 'edit'), ('leads', 'delete'),
  ('partners', 'view'), ('partners', 'create'), ('partners', 'edit'), ('partners', 'delete'),
  ('messenger', 'view'), ('messenger', 'create'), ('messenger', 'edit'), ('messenger', 'delete'),
  ('payments', 'view'), ('payments', 'create'), ('payments', 'edit'), ('payments', 'delete'),
  ('settings', 'view'), ('settings', 'create'), ('settings', 'edit'), ('settings', 'delete')
ON DUPLICATE KEY UPDATE module = VALUES(module);

-- Super admin: all permissions
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'super_admin';

-- Ops admin: all except settings delete
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'ops_admin'
  AND NOT (p.module = 'settings' AND p.action = 'delete');

-- Support agent: view most modules + edit leads/messenger
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'support_agent'
  AND (
    p.action = 'view'
    OR (p.module IN ('leads', 'messenger') AND p.action IN ('create', 'edit'))
  );

-- Doctor portal: view products only for now (expand later)
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.module = 'products' AND p.action = 'view'
WHERE r.code = 'provider';
