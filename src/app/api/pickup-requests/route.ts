import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { getCurrentCustomer } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";
const balanceExpression = `
  COALESCE((SELECT SUM(ila.allocated_amount) FROM invoice_line_allocations ila JOIN invoices i ON i.id=ila.invoice_id WHERE ila.package_id=p.id AND i.status='ISSUED'),0)
  + COALESCE((SELECT SUM(CASE ia.debit_or_credit WHEN 'DEBIT' THEN iaa.allocated_amount ELSE -iaa.allocated_amount END) FROM invoice_adjustment_allocations iaa JOIN invoice_adjustments ia ON ia.id=iaa.adjustment_id WHERE iaa.package_id=p.id),0)
  - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa JOIN payments py ON py.id=pa.payment_id WHERE pa.package_id=p.id),0)
  + COALESCE((SELECT SUM(pra.amount) FROM payment_reversal_allocations pra JOIN payment_allocations pa ON pa.id=pra.payment_allocation_id WHERE pa.package_id=p.id),0)`;

export async function GET() {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "Inicia sesión para solicitar un retiro." }, { status: 401 });
  const database = getDatabase();
  const [packages] = await database.execute<(RowDataPacket & { code: string; tracking: string | null; description: string | null; receivedAt: Date | string | null })[]>(`
    SELECT p.code,p.tracking_raw tracking,pa.description,p.received_at receivedAt
    FROM packages p JOIN warehouses w ON w.id=p.warehouse_id AND w.code='TGU'
    LEFT JOIN prealerts pa ON pa.id=p.prealert_id
    WHERE p.customer_id=? AND p.logistic_status='READY_FOR_PICKUP'
      AND NOT EXISTS (SELECT 1 FROM pickup_reservations pr WHERE pr.package_id=p.id)
      AND NOT EXISTS (SELECT 1 FROM incidents i WHERE i.package_id=p.id AND i.blocks_processing=TRUE AND i.status='OPEN')
      AND (${balanceExpression})<=0
    ORDER BY p.received_at,p.id`, [customer.customerId]);
  const [requests] = await database.execute<(RowDataPacket & { code: string; status: string; requestedAt: Date | string; packageCodes: string })[]>(`
    SELECT pr.code,pr.status,pr.requested_at requestedAt,GROUP_CONCAT(p.code ORDER BY p.code SEPARATOR ', ') packageCodes
    FROM pickup_requests pr JOIN pickup_request_items pri ON pri.request_id=pr.id AND pri.fulfilled_at IS NULL JOIN packages p ON p.id=pri.package_id
    WHERE pr.customer_id=? AND pr.status IN ('SUBMITTED','PREPARING','PARTIALLY_FULFILLED')
    GROUP BY pr.id ORDER BY pr.requested_at DESC LIMIT 10`, [customer.customerId]);
  return NextResponse.json({ packages, requests }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "Inicia sesión para solicitar un retiro." }, { status: 401 });
  let body: { packageCodes?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  const codes = Array.isArray(body.packageCodes) ? [...new Set(body.packageCodes.map((item) => String(item).trim().toUpperCase()))] : [];
  if (!codes.length || codes.length > 50 || codes.some((code) => !code || code.length > 32)) return NextResponse.json({ error: "Selecciona uno o más paquetes válidos." }, { status: 400 });

  const connection = await getDatabase().getConnection();
  try {
    await connection.beginTransaction();
    const [packages] = await connection.query<(RowDataPacket & { id: number; code: string; status: string })[]>(`
      SELECT p.id,p.code,p.logistic_status status FROM packages p
      JOIN warehouses w ON w.id=p.warehouse_id AND w.code='TGU'
      WHERE p.customer_id=? AND p.code IN (${codes.map(() => "?").join(",")}) AND p.logistic_status='READY_FOR_PICKUP'
        AND NOT EXISTS (SELECT 1 FROM pickup_reservations pr WHERE pr.package_id=p.id)
        AND NOT EXISTS (SELECT 1 FROM incidents i WHERE i.package_id=p.id AND i.blocks_processing=TRUE AND i.status='OPEN')
        AND (${balanceExpression})<=0
      ORDER BY p.id FOR UPDATE`, [customer.customerId, ...codes]);
    if (packages.length !== codes.length) { await connection.rollback(); return NextResponse.json({ error: "Algún paquete ya no está disponible para retiro. Actualiza la lista." }, { status: 409 }); }
    const [warehouses] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM warehouses WHERE code='TGU' AND active=TRUE LIMIT 1");
    if (!warehouses.length) { await connection.rollback(); return NextResponse.json({ error: "La bodega de Honduras no está disponible." }, { status: 409 }); }
    const code = `RT-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`;
    const [created] = await connection.execute("INSERT INTO pickup_requests (public_id,customer_id,warehouse_id,code,status) VALUES (?,?,?,?,'SUBMITTED')", [randomUUID(), customer.customerId, warehouses[0].id, code]);
    const requestId = Number((created as { insertId: number }).insertId);
    for (const pkg of packages) {
      await connection.execute("INSERT INTO pickup_request_items (request_id,package_id) VALUES (?,?)", [requestId, pkg.id]);
      await connection.execute("INSERT INTO pickup_reservations (package_id,request_id) VALUES (?,?)", [pkg.id, requestId]);
      await connection.execute("INSERT INTO package_events (package_id,event_code,from_status,to_status,actor_id,customer_visible,observation) VALUES (?,'PICKUP_REQUESTED',?,?,?,TRUE,?)", [pkg.id, pkg.status, pkg.status, customer.userId, `Solicitud de retiro ${code} enviada a KeyGo`]);
    }
    await connection.execute("INSERT INTO notifications (user_id,type,payload) VALUES (?,'PICKUP_REQUESTED',JSON_OBJECT('title','Solicitud de retiro recibida','detail',?,'requestCode',?))", [customer.userId, `${code} quedó en preparación.`, code]);
    await connection.commit();
    return NextResponse.json({ ok: true, requestCode: code, packageCodes: packages.map((pkg) => pkg.code) }, { status: 201 });
  } catch (error) {
    await connection.rollback(); console.error("Pickup request creation error:", error);
    return NextResponse.json({ error: "No se pudo crear la solicitud de retiro." }, { status: 500 });
  } finally { connection.release(); }
}
