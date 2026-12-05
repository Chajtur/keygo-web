-- Allow finance to maintain the payment instructions shown in the customer portal.
INSERT INTO permissions (code, description) VALUES
  ('payments.methods_manage', 'Configurar los métodos e instrucciones de pago disponibles para clientes.')
ON DUPLICATE KEY UPDATE description=VALUES(description);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code='payments.methods_manage'
WHERE r.code IN ('ADMINISTRADOR_EMPRESA','FINANZAS');
