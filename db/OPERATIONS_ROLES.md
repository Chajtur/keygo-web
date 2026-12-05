# Roles operativos de KeyGo

Después del esquema inicial, aplicar las migraciones en orden: `002_staff_roles_and_permissions.sql`, `003_support_faqs.sql`, `004_miami_warehouse_address.sql`, `005_customer_rtn.sql`, `006_customer_directory_permission.sql`, `007_manual_shipment_requests.sql` y `008_payment_method_management.sql`. Las migraciones 005, 006, 007 y 008 agregan el RTN opcional, el permiso del directorio de clientes, las solicitudes de despacho por personal y el permiso para configurar métodos de pago, respectivamente. La ubicación es `5145 Firestone Aly, St. Cloud, Florida 34771`.

| Rol | Funciones permitidas |
|---|---|
| `ADMINISTRADOR_EMPRESA` | Administrar personal y roles; acceso a todos los permisos operativos y reportes. Asignar también las bodegas correspondientes en `user_warehouse_access`. |
| `BODEGA_MIAMI` | Recibir paquetes preregistrados, capturar medidas, ubicar paquetes, revisar paquetes no identificados, preparar consolidaciones y apoyar el despacho desde Miami. |
| `OPERACIONES_LOGISTICAS` | Coordinar consolidaciones y despachos, actualizar el seguimiento del tránsito y registrar la recepción de carga en Honduras. |
| `BODEGA_HONDURAS` | Escanear y recibir cajas consolidadas, registrar su ubicación y preparar paquetes para retiro o entrega. |
| `FINANZAS` | Finalizar facturas con cargos reales al arribo; revisar comprobantes, confirmar pagos y consultar reportes financieros. |
| `ENTREGAS_HONDURAS` | Preparar entregas, confirmar entrega de paquetes liberados y registrar identidad del receptor y evidencia. |
| `ATENCION_CLIENTE` | Consultar clientes y casilleros, crear solicitudes de despacho a petición del cliente, mantener FAQs publicadas y atender, asignar y responder tickets. |

Los empleados pueden tener más de un rol. La restricción por bodega es adicional al permiso: asignar `BODEGA_MIAMI` sin acceso a `MIA` no autoriza registrar recepciones allí. Para las tareas financieras y de entrega se mantiene la regla de negocio: no se valida ni registra pago antes de emitir el monto final en Honduras; un paquete solo se entrega después de confirmar que su propio saldo está cubierto.

Estado de implementación: la migración 002 carga roles/permisos operativos y prepara las bodegas lógicas `MIA` y `TGU`; la migración 003 agrega FAQs y permisos de soporte; la migración 004 guarda la dirección estructurada de Miami; la migración 005 agrega el campo opcional de RTN del cliente; la migración 006 autoriza el directorio de clientes para administración y atención al cliente; la migración 007 habilita que atención al cliente y operaciones creen solicitudes en nombre de clientes; y la migración 008 permite que Administración y Finanzas administren métodos de pago. En `/operacion/solicitudes-manuales` el personal busca al cliente, ve los paquetes disponibles en Miami, elige el transporte, puede pedir consolidación y registra si fue por llamada o revisión de antigüedad. Los paquetes con más de 30 días se resaltan y pueden seleccionarse con el motivo de antigüedad; la solicitud entra a la misma cola de planificación de lotes. Es una creación manual confirmada por un empleado, no un despacho automático: el sistema no asigna transporte ni una tarifa por cuenta propia. El portal operativo también incluye el directorio paginado de clientes, búsqueda por nombre/correo/teléfono/casillero y ficha con preregistros y paquetes asociados, sin exponer identidad ni RTN. Los despachos consolidados generan una etiqueta imprimible Code 128 con el código de consolidación; el personal puede pasar cada envío a listo y confirmar su salida física de Miami. La recepción en Honduras permite escanear el código de la caja, revisar los paquetes incluidos y confirmar su ingreso a la bodega TGU. Finanzas emite el cargo definitivo después de esa recepción; el cliente puede seleccionar paquetes, cargar un comprobante y reportarlo; Finanzas valida o rechaza el comprobante; solo los paquetes sin saldo quedan listos para retiro. El cliente puede solicitar retiro total o parcial y el personal registra a quién entregó cada paquete, de forma selectiva. La dirección física de TGU queda como “Pendiente de configurar” hasta que KeyGo proporcione la dirección real. El sistema incluye acceso separado para empleados en `/empleados/ingresar`, protección de las páginas `/operacion`, CRUD de personal con desactivación lógica, FAQ pública con CRUD interno y tickets de soporte con conversación, notas internas, asignación y estados. Las migraciones aún deben aplicarse en cada entorno y los flujos deben probarse con cuentas autorizadas.

## Endpoints operativos

Todas las rutas requieren una sesión activa, cuenta verificada y permiso RBAC; las operaciones de bodega también validan acceso a la bodega indicada. El identificador público es UUID; nunca se acepta el ID incremental interno.

| Método y ruta | Permiso / bodega | Acción |
|---|---|---|
| `GET /api/operation/staff` | `staff.manage` | Lista personal, catálogo de roles y bodegas activas. |
| `GET /api/operation/customers` | `customers.read` | Lista clientes con casillero, búsqueda y paginación. |
| `GET /api/operation/customers/:publicId` | `customers.read` | Consulta contacto, casillero, preregistros y paquetes asociados del cliente. |
| `GET /api/operation/dispatch-requests/manual?q=…` | `shipments.request_on_behalf` | Busca clientes para registrar una solicitud asistida. |
| `GET /api/operation/dispatch-requests/manual?customerPublicId=…` | `shipments.request_on_behalf` | Devuelve paquetes disponibles en Miami y su antigüedad en bodega. |
| `POST /api/operation/dispatch-requests/manual` | `shipments.request_on_behalf` | Crea solicitud por llamada o por antigüedad superior a 30 días, registra al empleado y la añade a la cola de despachos. |
| `GET/POST /api/operation/dispatch-requests` | `shipments.dispatch` / MIA | Lista solicitudes y lotes; agrupa los envíos elegidos por transporte en un lote abierto. |
| `GET /api/operation/consolidations/:publicId/label` | `shipments.dispatch` / MIA | Devuelve los datos de la etiqueta imprimible y los paquetes activos de la consolidación. |
| `GET /api/operation/consolidations/scan?code=KG-C-…` | `shipments.receive_honduras` / TGU | Busca la caja por código de barras y lista los paquetes incluidos antes de registrar su recepción. |
| `POST /api/operation/staff` | `staff.manage` | Crea usuario con contraseña inicial, roles y bodegas. |
| `PATCH /api/operation/staff/:publicId` | `staff.manage` | Edita nombre, estado, contraseña, roles y bodegas. |
| `DELETE /api/operation/staff/:publicId` | `staff.manage` | Desactiva al empleado y revoca sus sesiones; no elimina historial. |
| `PATCH /api/operation/shipments/:publicId/status` | permiso según transición / MIA o TGU | Valida transición, guarda evento y actualiza paquetes. En MIA permite `ASSIGNED → READY_TO_DISPATCH → DISPATCHED`; al salir el último envío del lote, cierra el lote como despachado. En TGU, el escaneo registra arribo/recepción y mueve los paquetes a ubicación física. |
| `GET /api/operation/invoices` | `invoices.finalize` / TGU | Lista envíos recibidos pendientes de factura y los cargos/medidas por paquete. |
| `POST /api/operation/invoices` | `invoices.finalize` / TGU | Emite el cargo definitivo, con monto individual por cada paquete, solo después de recibir el envío en Honduras. |
| `GET/POST /api/operation/payment-methods` | `payments.methods_manage` | Lista o agrega los métodos e instrucciones que verá el cliente al reportar su pago. |
| `PATCH /api/operation/payment-methods/:code` | `payments.methods_manage` | Edita datos o activa/desactiva un método de pago. |
| `GET /api/me/payment-orders` | Sesión de cliente | Lista paquetes del cliente con saldo y métodos de pago activos. |
| `POST /api/me/payment-proof` | Sesión de cliente | Sube una imagen JPG, PNG o WebP de hasta 6 MB al almacenamiento S3 compatible. |
| `POST /api/me/payment-orders` | Sesión de cliente | Crea la orden y reporta el pago de paquetes seleccionados con referencia, fecha y comprobante. |
| `GET /api/operation/payments` | `payments.review` / TGU | Lista comprobantes pendientes y los paquetes de la orden. |
| `GET /api/operation/payments/:publicId/proof` | `payments.review` / TGU | Entrega el archivo del comprobante al personal autorizado. |
| `PATCH /api/operation/payments/:publicId/review` | `payments.review` / TGU | `{ "action": "APPROVE" }` asigna el pago por paquete y libera cada saldo cubierto; `{ "action": "REJECT", "reason": "..." }` rechaza con motivo. |
| `GET /api/pickup-requests` | Sesión de cliente | Lista paquetes elegibles y solicitudes activas de retiro. |
| `POST /api/pickup-requests` | Sesión de cliente | Reserva un conjunto de paquetes pagados para retiro; permite dejar otros pendientes. |
| `GET /api/operation/deliveries` | `deliveries.confirm` / TGU | Lista solicitudes de retiro y sus paquetes disponibles. |
| `POST /api/operation/delivery-proof` | `deliveries.record_evidence` / TGU | Sube evidencia fotográfica temporal de una entrega. |
| `DELETE /api/operation/delivery-proof/:publicId` | `deliveries.record_evidence` / TGU | Elimina evidencia temporal que todavía no esté asociada a una entrega. |
| `POST /api/operation/deliveries` | `deliveries.confirm` / TGU; evidencia también requiere `deliveries.record_evidence` | Registra entrega parcial o múltiple para un cliente, verifica que los paquetes estén listos y sin saldo ni incidentes, y guarda receptor/evidencia. |
| `GET /api/faqs` | Público | Lista solo FAQs publicadas para la página de soporte. |
| `GET /api/operation/faqs` | `faqs.manage` | Lista FAQs publicadas y borradores. |
| `POST /api/operation/faqs` | `faqs.manage` | Crea una FAQ, con publicación opcional. |
| `PATCH/DELETE /api/operation/faqs/:publicId` | `faqs.manage` | Edita o archiva (despublica) una FAQ. |
| `GET/POST /api/me/tickets` | Sesión de cliente | Lista tickets propios o abre uno con el primer mensaje y paquete opcional. |
| `GET/POST/PATCH/DELETE /api/me/tickets/:publicId` | Sesión de cliente, solo propietario | Consulta/responde, edita asunto mientras está abierto o cierra el ticket conservando historial. |
| `GET /api/operation/tickets` | `tickets.manage` | Filtra tickets por estado y opcionalmente por asignación. |
| `GET/PATCH/POST /api/operation/tickets/:publicId` | `tickets.manage` | Consulta conversación, asigna empleado, cambia estado, responde o agrega nota interna. |

El endpoint de factura recibe `shipmentPublicId`, `currency` y `packages: [{ packageCode, amount }]`. Exige exactamente los paquetes elegibles del envío y un monto final positivo por paquete. La asignación de costos comunes entre paquetes todavía requiere que Finanzas ingrese el monto final individual; no se inventa una regla de prorrateo. La carga de comprobantes requiere configurar un almacenamiento compatible con S3 y estas variables en cada entorno: `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` y `S3_SECRET_ACCESS_KEY`. El proceso guarda el comprobante antes de crear la orden, por lo que no se debe activar el módulo para clientes hasta validar esa configuración y aplicar las migraciones necesarias.

## Asignación inicial

Crear cada cuenta de empleado mediante el flujo de registro y confirmar su correo. Después, un operador autorizado de la base de datos puede asignar el rol y la bodega. Sustituir el correo por la cuenta real:

```sql
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
JOIN roles r ON r.code = 'BODEGA_MIAMI'
WHERE u.email_normalized = 'empleado@hondu.tech'
  AND u.status = 'ACTIVE'
  AND u.email_verified_at IS NOT NULL;

INSERT IGNORE INTO user_warehouse_access (user_id, warehouse_id)
SELECT u.id, w.id
FROM users u
JOIN warehouses w ON w.code = 'MIA' AND w.active = TRUE
WHERE u.email_normalized = 'empleado@hondu.tech'
  AND u.status = 'ACTIVE'
  AND u.email_verified_at IS NOT NULL;
```

Para crear el primer `ADMINISTRADOR_EMPRESA`, aplica primero la migración 002, configura temporalmente `ADMIN_BOOTSTRAP_TOKEN` con un valor aleatorio de al menos 32 caracteres y completa el formulario de `/empleados/configurar-admin`. El flujo solo puede ejecutarse una vez; elimina la variable de Railway y redepliega al terminar. La cuenta se crea activa y con correo verificado, se le asignan todas las bodegas activas y se registra en auditoría. Después, el administrador puede gestionar el equipo desde `/operacion/personal`.
