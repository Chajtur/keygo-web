import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ publicId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const authorization = await authorizeStaffPermission("customers.read");
  if (!authorization.ok) return NextResponse.json({ error: authorization.status === 401 ? "Inicia sesión con una cuenta de empleado." : "Tu rol no permite consultar clientes." }, { status: authorization.status });

  const { publicId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(publicId)) return NextResponse.json({ error: "No se encontró ese cliente." }, { status: 404 });

  try {
    const database = getDatabase();
    const [rows] = await database.execute<(RowDataPacket & {
      id: number;
      publicId: string;
      fullName: string;
      email: string;
      phone: string | null;
      lockerCode: string;
      lockerStatus: string;
      accountStatus: string;
      emailVerified: number | boolean;
      registeredAt: string;
    })[]>(`
      SELECT c.id, c.public_id publicId, u.full_name fullName, u.email_normalized email, c.phone,
             l.code lockerCode, l.status lockerStatus, u.status accountStatus,
             (u.email_verified_at IS NOT NULL) emailVerified,
             DATE_FORMAT(c.created_at, '%Y-%m-%d %H:%i:%s') registeredAt
      FROM customers c
      JOIN users u ON u.id=c.user_id
      JOIN lockers l ON l.customer_id=c.id
      WHERE c.public_id=? LIMIT 1`, [publicId]);
    if (!rows.length) return NextResponse.json({ error: "No se encontró ese cliente." }, { status: 404 });

    const customer = rows[0];
    const [packages] = await database.execute<RowDataPacket[]>(`
      SELECT p.public_id publicId, p.code, p.tracking_raw tracking, p.logistic_status status,
             DATE_FORMAT(COALESCE(p.received_at, p.created_at), '%Y-%m-%d %H:%i:%s') updatedAt,
             w.name warehouseName, wl.code location, pa.description, pa.store,
             (SELECT s.code FROM shipment_packages sp
              JOIN shipments s ON s.id=sp.shipment_id
              WHERE sp.package_id=p.id ORDER BY sp.added_at DESC LIMIT 1) shipmentCode
      FROM packages p
      LEFT JOIN warehouses w ON w.id=p.warehouse_id
      LEFT JOIN warehouse_locations wl ON wl.id=p.location_id
      LEFT JOIN prealerts pa ON pa.id=p.prealert_id
      WHERE p.customer_id=?
      ORDER BY COALESCE(p.received_at, p.created_at) DESC, p.id DESC
      LIMIT 100`, [customer.id]);
    const [prealerts] = await database.execute<RowDataPacket[]>(`
      SELECT public_id publicId, code, tracking_raw tracking, store, description, status,
             DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') createdAt
      FROM prealerts WHERE customer_id=?
      ORDER BY created_at DESC, id DESC LIMIT 100`, [customer.id]);

    const { id: _internalId, ...customerProfile } = customer;
    void _internalId;
    return NextResponse.json({
      customer: { ...customerProfile, emailVerified: Boolean(customer.emailVerified) },
      packages,
      prealerts,
      historyLimit: 100,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Operation customer details query error:", error);
    return NextResponse.json({ error: "No se pudo cargar la información del cliente." }, { status: 500 });
  }
}
