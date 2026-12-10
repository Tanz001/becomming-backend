-- Ensure treatments permission keys exist (alias of products catalog for admin UI)
USE becoming_master;

INSERT INTO permissions (module, action) VALUES
  ('treatments', 'view'), ('treatments', 'create'), ('treatments', 'edit'), ('treatments', 'delete')
ON DUPLICATE KEY UPDATE module = VALUES(module);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'super_admin' AND p.module = 'treatments';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'ops_admin' AND p.module = 'treatments';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.module = 'treatments' AND p.action = 'view'
WHERE r.code = 'support_agent';
