-- Allow customer service and logistics staff to submit shipment requests for a customer.
-- This records a request in the existing shipment queue; it does not dispatch cargo automatically.
INSERT INTO permissions (code, description) VALUES
  ('shipments.request_on_behalf', 'Crear solicitudes de despacho por cuenta de un cliente y revisar paquetes con antigüedad en Miami.')
ON DUPLICATE KEY UPDATE description=VALUES(description);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code='shipments.request_on_behalf'
WHERE r.code IN ('ADMINISTRADOR_EMPRESA', 'ATENCION_CLIENTE', 'OPERACIONES_LOGISTICAS');
