import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";

type CustomerRow = RowDataPacket & {
  id: number;
  publicId: string;
  fullName: string;
  email: string;
  phone: string | null;
  lockerCode: string;
};

type PackageRow = RowDataPacket & {
  id: number;
  code: string;
  tracking: string | null;
  receivedAt: string;
  daysInWarehouse: number | string;
  weightKg: string | null;
  lengthCm: string | null;
  widthCm: string | null;
  heightCm: string | null;
  measurementId: number | null;
};

const authError = (status: number) => NextResponse.json({
  error: status === 401 ? "Inicia sesión con una cuenta de empleado." : "Tu rol no permite crear solicitudes manuales de despacho.",
}, { status });

async function authorize() {
  return authorizeStaffPermission("shipments.request_on_behalf");
}

export async function GET(request: Request) {
  const authorization = await authorize();
  if (!authorization.ok) return authError(authorization.status);

  const url = new URL(request.url);
  const customerPublicId = (url.searchParams.get("customerPublicId") ?? "").trim();
  if (customerPublicId) {
    if (!/^[0-9a-f-]{36}$/i.test(customerPublicId)) return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });
    const database = getDatabase();
    const [customers] = await database.execute<CustomerRow[]>(`
      SELECT c.id,c.public_id publicId,u.full_name fullName,u.email_normalized email,c.phone,l.code lockerCode
      FROM customers c
      JOIN users u ON u.id=c.user_id AND u.status='ACTIVE'
      JOIN lockers l ON l.customer_id=c.id AND l.status='ACTIVE'
      WHERE c.public_id=? LIMIT 1`, [customerPublicId]);
    if (!customers.length) return NextResponse.json({ error: "No encontramos un cliente activo con ese casillero." }, { status: 404 });

    const [packages] = await database.execute<PackageRow[]>(`
      SELECT p.id,p.code,p.tracking_raw tracking,
             DATE_FORMAT(COALESCE(p.received_at,p.created_at),'%Y-%m-%d %H:%i:%s') receivedAt,
             GREATEST(TIMESTAMPDIFF(DAY,COALESCE(p.received_at,p.created_at),NOW(3)),0) daysInWarehouse,
             m.id measurementId,m.weight_kg weightKg,m.length_cm lengthCm,m.width_cm widthCm,m.height_cm heightCm
      FROM packages p
      JOIN warehouses w ON w.id=p.warehouse_id AND w.code='MIA'
      LEFT JOIN package_measurements m ON m.id=(SELECT pm.id FROM package_measurements pm WHERE pm.package_id=p.id ORDER BY pm.measured_at DESC,pm.id DESC LIMIT 1)
      WHERE p.customer_id=? AND p.logistic_status='RECEIVED_USA'
        AND NOT EXISTS (SELECT 1 FROM cargo_reservations cr WHERE cr.package_id=p.id)
      ORDER BY p.received_at,p.id`, [customers[0].id]);

    return NextResponse.json({
      customer: { publicId: customers[0].publicId, fullName: customers[0].fullName, email: customers[0].email, phone: customers[0].phone, lockerCode: customers[0].lockerCode },
      packages: packages.map((item) => ({ code: item.code, tracking: item.tracking, receivedAt: item.receivedAt, daysInWarehouse: Number(item.daysInWarehouse), weightKg: item.weightKg, lengthCm: item.lengthCm, widthCm: item.widthCm, heightCm: item.heightCm })),
    }, { headers: { "Cache-Control": "no-store" } });
  }

  const query = (url.searchParams.get("q") ?? "").trim();
  if (query.length > 100) return NextResponse.json({ error: "La búsqueda no puede superar 100 caracteres." }, { status: 400 });
  if (query.length < 2) return NextResponse.json({ customers: [] }, { headers: { "Cache-Control": "no-store" } });

  const [customers] = await getDatabase().execute<CustomerRow[]>(`
    SELECT c.id,c.public_id publicId,u.full_name fullName,u.email_normalized email,c.phone,l.code lockerCode
    FROM customers c
    JOIN users u ON u.id=c.user_id AND u.status='ACTIVE'
    JOIN lockers l ON l.customer_id=c.id AND l.status='ACTIVE'
    WHERE CONCAT_WS(' ',u.full_name,u.email_normalized,c.phone,l.code) LIKE ?
    ORDER BY u.full_name,c.id LIMIT 15`, [`%${query}%`]);
  return NextResponse.json({ customers: customers.map((customer) => ({ publicId: customer.publicId, fullName: customer.fullName, email: customer.email, phone: customer.phone, lockerCode: customer.lockerCode })) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let body: { customerPublicId?: unknown; packageCodes?: unknown; method?: unknown; consolidate?: unknown; reason?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }

  const customerPublicId = String(body.customerPublicId ?? "").trim();
  const packageCodes = Array.isArray(body.packageCodes) ? [...new Set(body.packageCodes.map((code) => String(code).trim().toUpperCase()))] : [];
  const method = String(body.method ?? "").toUpperCase();
  const consolidate = body.consolidate === true;
  const reason = String(body.reason ?? "").toUpperCase();
  if (!/^[0-9a-f-]{36}$/i.test(customerPublicId) || !packageCodes.length || packageCodes.length > 50 || packageCodes.some((code) => !code || code.length > 32) || !["AIR", "SEA"].includes(method) || !["CUSTOMER_CALLED", "WAREHOUSE_AGING"].includes(reason)) {
    return NextResponse.json({ error: "Selecciona un cliente, paquetes disponibles, un motivo y un transporte válido." }, { status: 400 });
  }

  const authorization = await authorize();
  if (!authorization.ok) return authError(authorization.status);
  const connection = await getDatabase().getConnection();
  try {
    await connection.beginTransaction();
    const currentAuthorization = await authorize();
    if (!currentAuthorization.ok) { await connection.rollback(); return authError(currentAuthorization.status); }

    const [customers] = await connection.query<CustomerRow[]>(`
      SELECT c.id,c.public_id publicId,u.full_name fullName,u.email_normalized email,c.phone,l.code lockerCode
      FROM customers c
      JOIN users u ON u.id=c.user_id AND u.status='ACTIVE'
      JOIN lockers l ON l.customer_id=c.id AND l.status='ACTIVE'
      WHERE c.public_id=? FOR UPDATE`, [customerPublicId]);
    if (!customers.length) { await connection.rollback(); return NextResponse.json({ error: "El cliente no está activo o ya no existe." }, { status: 404 }); }

    const [packages] = await connection.query<PackageRow[]>(`
      SELECT p.id,p.code,p.tracking_raw tracking,p.logistic_status status,
             GREATEST(TIMESTAMPDIFF(DAY,COALESCE(p.received_at,p.created_at),NOW(3)),0) daysInWarehouse,
             m.id measurementId
      FROM packages p
      JOIN warehouses w ON w.id=p.warehouse_id AND w.code='MIA'
      LEFT JOIN package_measurements m ON m.id=(SELECT pm.id FROM package_measurements pm WHERE pm.package_id=p.id ORDER BY pm.measured_at DESC,pm.id DESC LIMIT 1)
      WHERE p.customer_id=? AND p.code IN (${packageCodes.map(() => "?").join(",")})
        AND p.logistic_status='RECEIVED_USA'
        AND NOT EXISTS (SELECT 1 FROM cargo_reservations cr WHERE cr.package_id=p.id)
      ORDER BY p.id FOR UPDATE`, [customers[0].id, ...packageCodes]);
    if (packages.length !== packageCodes.length) { await connection.rollback(); return NextResponse.json({ error: "Algún paquete ya no está disponible para despacho. Actualiza la lista." }, { status: 409 }); }
    if (reason === "WAREHOUSE_AGING" && packages.some((item) => Number(item.daysInWarehouse) <= 30)) {
      await connection.rollback();
      return NextResponse.json({ error: "El motivo por antigüedad solo aplica a paquetes con más de 30 días en Miami." }, { status: 409 });
    }

    const [warehouses] = await connection.query<(RowDataPacket & { id: number; code: string })[]>("SELECT id,code FROM warehouses WHERE code IN ('MIA','TGU') AND active=TRUE");
    const origin = warehouses.find((warehouse) => warehouse.code === "MIA");
    const destination = warehouses.find((warehouse) => warehouse.code === "TGU");
    if (!origin || !destination) { await connection.rollback(); return NextResponse.json({ error: "No están configuradas las bodegas de origen y destino." }, { status: 409 }); }

    let consolidationId: number | null = null;
    let consolidationCode: string | null = null;
    if (consolidate) {
      consolidationCode = `KG-C-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
      const [result] = await connection.execute("INSERT INTO consolidations (public_id,code,customer_id,origin_warehouse_id,status,requested_by) VALUES (?,?,?,?,'REQUESTED',?)", [randomUUID(), consolidationCode, customers[0].id, origin.id, currentAuthorization.userId]);
      consolidationId = Number((result as { insertId: number }).insertId);
      for (const item of packages) await connection.execute("INSERT INTO consolidation_items (consolidation_id,package_id,actor_id) VALUES (?,?,?)", [consolidationId, item.id, currentAuthorization.userId]);
    }

    const shipmentCode = `KG-S-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
    const shipmentPublicId = randomUUID();
    await connection.execute("INSERT INTO shipments (public_id,code,customer_id,consolidation_id,method,origin_warehouse_id,destination_warehouse_id,status,destination_snapshot) VALUES (?,?,?,?,?,?,?,'REQUESTED',JSON_OBJECT('warehouse','TGU'))", [shipmentPublicId, shipmentCode, customers[0].id, consolidationId, method, origin.id, destination.id]);
    const [createdShipment] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM shipments WHERE public_id=?", [shipmentPublicId]);
    const shipmentId = Number(createdShipment[0].id);
    const reasonText = reason === "CUSTOMER_CALLED" ? "a petición del cliente, registrada por Atención al Cliente" : "por antigüedad mayor a 30 días en bodega Miami";
    const staffObservation = `Solicitud manual ${shipmentCode} ${reasonText} · ${method === "AIR" ? "Aéreo" : "Marítimo"}`;
    const customerObservation = reason === "CUSTOMER_CALLED"
      ? "KeyGo registró tu solicitud de despacho por medio de Atención al Cliente."
      : "KeyGo registró una solicitud de despacho para este paquete por el tiempo que lleva en bodega Miami.";
    await connection.execute("INSERT INTO shipment_events (shipment_id,to_status,actor_id,observation) VALUES (?,'REQUESTED',?,?)", [shipmentId, currentAuthorization.userId, staffObservation]);
    for (const item of packages) {
      await connection.execute("INSERT INTO shipment_packages (shipment_id,package_id,confirmed_measurement_id) VALUES (?,?,?)", [shipmentId, item.id, item.measurementId]);
      await connection.execute("INSERT INTO cargo_reservations (package_id,consolidation_id,shipment_id) VALUES (?,?,?)", [item.id, consolidationId, shipmentId]);
      await connection.execute("INSERT INTO package_events (package_id,event_code,from_status,to_status,actor_id,customer_visible,observation) VALUES (?,'SHIPMENT_REQUESTED',?,?,?,TRUE,?)", [item.id, item.status, item.status, currentAuthorization.userId, customerObservation]);
    }

    await connection.commit();
    return NextResponse.json({ ok: true, shipmentCode, shipmentPublicId, method, consolidate, consolidationCode, packageCount: packages.length }, { status: 201 });
  } catch (error) {
    await connection.rollback();
    console.error("Manual shipment request error:", error);
    return NextResponse.json({ error: "No se pudo registrar la solicitud manual de despacho." }, { status: 500 });
  } finally { connection.release(); }
}
