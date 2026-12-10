-- Default super admin (change password after first login)
-- Email: admin@becoming.local
-- Password: Admin123!

USE becoming_master;

INSERT INTO users (id, email, password_hash, full_name, role_id, status)
SELECT
  '11111111-1111-1111-1111-111111111111',
  'admin@becoming.local',
  '$2a$10$5emczugaCjzIZpRB0cgaIuoyr6Uo98G20J2k3fH1dYAOic5Ynm5LK',
  'Platform Admin',
  r.id,
  'active'
FROM roles r
WHERE r.code = 'super_admin'
ON DUPLICATE KEY UPDATE
  password_hash = VALUES(password_hash),
  full_name = VALUES(full_name),
  role_id = VALUES(role_id),
  status = VALUES(status);
