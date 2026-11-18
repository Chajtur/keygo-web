-- Allow the administrator and customer service staff to view the customer directory.
INSERT INTO roles (code, description, active) VALUES
  ('ATENCION_CLIENTE', 'Consulta clientes y casilleros; administra FAQs y atiende tickets.', TRUE)
ON DUPLICATE KEY UPDATE description=VALUES(description), active=TRUE;

INSERT INTO permissions (code, description) VALUES
  ('customers.read', 'Consultar clientes, casilleros y el historial logístico asociado.')
ON DUPLICATE KEY UPDATE description=VALUES(description);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code='customers.read'
WHERE r.code IN ('ADMINISTRADOR_EMPRESA', 'ATENCION_CLIENTE');
