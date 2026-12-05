import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { getCurrentCustomer } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";

const dueExpression = `
  COALESCE((SELECT SUM(ila.allocated_amount) FROM invoice_line_allocations ila JOIN invoices i ON i.id=ila.invoice_id WHERE ila.package_id=p.id AND i.status='ISSUED'),0)
  + COALESCE((SELECT SUM(CASE ia.debit_or_credit WHEN 'DEBIT' THEN iaa.allocated_amount ELSE -iaa.allocated_amount END) FROM invoice_adjustment_allocations iaa JOIN invoice_adjustments ia ON ia.id=iaa.adjustment_id WHERE iaa.package_id=p.id),0)
  - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa JOIN payments py ON py.id=pa.payment_id WHERE pa.package_id=p.id),0)
  + COALESCE((SELECT SUM(pra.amount) FROM payment_reversal_allocations pra JOIN payment_allocations pa ON pa.id=pra.payment_allocation_id WHERE pa.package_id=p.id),0)`;

export async function GET() {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "Inicia sesión para consultar tus pagos." }, { status: 401 });
  const database = getDatabase();
  const [packages] = await database.execute<(RowDataPacket & { code: string; tracking: string | null; description: string | null; invoiceCode: string; currency: string; due: string; lastReportStatus: string | null; rejectionReason: string | null })[]>(`
    SELECT p.code,p.tracking_raw tracking,pa.description,
           (SELECT i.code FROM invoice_packages ip JOIN invoices i ON i.id=ip.invoice_id WHERE ip.package_id=p.id AND i.status='ISSUED' ORDER BY i.issued_at DESC LIMIT 1) invoiceCode,
           (SELECT i.currency FROM invoice_packages ip JOIN invoices i ON i.id=ip.invoice_id WHERE ip.package_id=p.id AND i.status='ISSUED' ORDER BY i.issued_at DESC LIMIT 1) currency,
           (${dueExpression}) due,
           (SELECT pr.status FROM payment_order_items poi JOIN payment_reports pr ON pr.order_id=poi.order_id WHERE poi.package_id=p.id ORDER BY pr.created_at DESC,pr.id DESC LIMIT 1) lastReportStatus,
           (SELECT pr.review_reason FROM payment_order_items poi JOIN payment_reports pr ON pr.order_id=poi.order_id WHERE poi.package_id=p.id ORDER BY pr.created_at DESC,pr.id DESC LIMIT 1) rejectionReason
    FROM packages p JOIN warehouses w ON w.id=p.warehouse_id AND w.code='TGU'
    LEFT JOIN prealerts pa ON pa.id=p.prealert_id
    WHERE p.customer_id=? AND p.logistic_status='PAYMENT_PENDING'
      AND (${dueExpression})>0
      AND NOT EXISTS (SELECT 1 FROM payment_order_items poi JOIN payment_orders po ON po.id=poi.order_id WHERE poi.package_id=p.id AND po.status='SUBMITTED')
    ORDER BY p.received_at,p.id`, [customer.customerId]);
  const [methods] = await database.execute<(RowDataPacket & { code: string; name: string; accountReference: string | null; instructions: string | null })[]>("SELECT code,name,account_reference accountReference,instructions FROM payment_methods WHERE active=TRUE ORDER BY name,code");
  return NextResponse.json({ packages: packages.map((item) => ({ ...item, due: Number(item.due) })), methods }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "Inicia sesión para reportar un pago." }, { status: 401 });
  let body: { packageCodes?: unknown; methodCode?: unknown; reference?: unknown; paidAt?: unknown; proofFilePublicId?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  const codes = Array.isArray(body.packageCodes) ? [...new Set(body.packageCodes.map((item) => String(item).trim().toUpperCase()))] : [];
  const methodCode = String(body.methodCode ?? "").trim().toUpperCase();
  const reference = String(body.reference ?? "").trim().slice(0, 160);
  const paidAt = new Date(String(body.paidAt ?? ""));
  const proofFilePublicId = String(body.proofFilePublicId ?? "").trim();
  if (!codes.length || codes.length > 50 || codes.some((code) => !code || code.length > 32) || !/^[A-Z0-9_-]{2,40}$/.test(methodCode) || reference.length < 3 || Number.isNaN(paidAt.getTime()) || !/^[0-9a-f-]{36}$/i.test(proofFilePublicId)) {
    return NextResponse.json({ error: "Selecciona paquetes de una misma moneda, el método, la referencia, fecha y comprobante de pago." }, { status: 400 });
  }

  const connection = await getDatabase().getConnection();
  try {
    await connection.beginTransaction();
    const [packages] = await connection.query<(RowDataPacket & { id: number; code: string; status: string; invoiceId: number; currency: string; due: string; financialVersion: number })[]>(`
      SELECT p.id,p.code,p.logistic_status status,
             (SELECT ip.invoice_id FROM invoice_packages ip JOIN invoices i ON i.id=ip.invoice_id WHERE ip.package_id=p.id AND i.status='ISSUED' ORDER BY i.issued_at DESC LIMIT 1) invoiceId,
             (SELECT i.currency FROM invoice_packages ip JOIN invoices i ON i.id=ip.invoice_id WHERE ip.package_id=p.id AND i.status='ISSUED' ORDER BY i.issued_at DESC LIMIT 1) currency,
             (${dueExpression}) due,
             (SELECT ip.financial_version FROM invoice_packages ip JOIN invoices i ON i.id=ip.invoice_id WHERE ip.package_id=p.id AND i.status='ISSUED' ORDER BY i.issued_at DESC LIMIT 1) financialVersion
      FROM packages p JOIN warehouses w ON w.id=p.warehouse_id AND w.code='TGU'
      WHERE p.customer_id=? AND p.code IN (${codes.map(() => "?").join(",")}) AND p.logistic_status='PAYMENT_PENDING'
        AND (${dueExpression})>0
        AND NOT EXISTS (SELECT 1 FROM payment_order_items poi JOIN payment_orders po ON po.id=poi.order_id WHERE poi.package_id=p.id AND po.status='SUBMITTED')
      ORDER BY p.id FOR UPDATE`, [customer.customerId, ...codes]);
    if (packages.length !== codes.length) { await connection.rollback(); return NextResponse.json({ error: "Algún paquete no tiene saldo pendiente disponible o ya tiene un pago en revisión." }, { status: 409 }); }
    const currency = packages[0].currency;
    if (!currency || packages.some((item) => item.currency !== currency) || packages.some((item) => Number(item.due) <= 0)) { await connection.rollback(); return NextResponse.json({ error: "Solo puedes reportar paquetes con saldo y moneda compatibles en una misma orden." }, { status: 409 }); }

    const [methods] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM payment_methods WHERE code=? AND active=TRUE LIMIT 1", [methodCode]);
    if (!methods.length) { await connection.rollback(); return NextResponse.json({ error: "El método de pago ya no está disponible." }, { status: 409 }); }
    const [files] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM files WHERE public_id=? AND uploaded_by=? AND status='READY' LIMIT 1", [proofFilePublicId, customer.userId]);
    if (!files.length) { await connection.rollback(); return NextResponse.json({ error: "Vuelve a cargar la imagen del comprobante." }, { status: 409 }); }

    const total = Math.round(packages.reduce((sum, item) => sum + Number(item.due), 0) * 100) / 100;
    const orderPublicId = randomUUID();
    const orderCode = `KG-PO-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
    const [orderResult] = await connection.execute("INSERT INTO payment_orders (public_id,customer_id,code,currency,status,total_snapshot) VALUES (?,?,?,?,'SUBMITTED',?)", [orderPublicId, customer.customerId, orderCode, currency, total]);
    const orderId = Number((orderResult as { insertId: number }).insertId);
    for (const item of packages) await connection.execute("INSERT INTO payment_order_items (order_id,invoice_id,package_id,amount_snapshot,financial_version_snapshot) VALUES (?,?,?,?,?)", [orderId, item.invoiceId, item.id, item.due, item.financialVersion]);
    const [reportResult] = await connection.execute("INSERT INTO payment_reports (public_id,order_id,reported_by,method_id,amount,reference,paid_at_reported,status) VALUES (?,?,?,?,?,?,?,'SUBMITTED')", [randomUUID(), orderId, customer.userId, methods[0].id, total, reference, paidAt]);
    const reportId = Number((reportResult as { insertId: number }).insertId);
    await connection.execute("INSERT INTO payment_report_files (payment_report_id,file_id) VALUES (?,?)", [reportId, files[0].id]);
    for (const item of packages) await connection.execute("INSERT INTO package_events (package_id,event_code,from_status,to_status,actor_id,customer_visible,observation) VALUES (?,'PAYMENT_REPORTED',?,?,?,TRUE,?)", [item.id, item.status, item.status, customer.userId, `Comprobante enviado para revisión · orden ${orderCode}`]);
    await connection.execute("INSERT INTO notifications (user_id,type,payload) VALUES (?,'PAYMENT_REPORTED',JSON_OBJECT('title','Comprobante de pago enviado','detail',?,'orderCode',?))", [customer.userId, `El comprobante ${orderCode} quedó pendiente de revisión.`, orderCode]);
    await connection.commit();
    return NextResponse.json({ ok: true, orderCode, currency, total, packageCount: packages.length }, { status: 201 });
  } catch (error) {
    await connection.rollback(); console.error("Customer payment report error:", error);
    return NextResponse.json({ error: "No se pudo reportar el pago." }, { status: 500 });
  } finally { connection.release(); }
}
