import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ publicId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const authorization = await authorizeStaffPermission("shipments.dispatch", "MIA");
  if (!authorization.ok) return NextResponse.json({ error: authorization.status === 401 ? "Inicia sesión con una cuenta de empleado." : "Tu rol o bodega no permite imprimir etiquetas de consolidación." }, { status: authorization.status });

  const { publicId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(publicId)) return NextResponse.json({ error: "No se encontró esa consolidación." }, { status: 404 });

  try {
    const database = getDatabase();
    const [rows] = await database.execute<(RowDataPacket & {
      consolidationPublicId: string;
      consolidationCode: string;
      shipmentId: number;
      customerName: string;
      lockerCode: string;
      shipmentCode: string;
      method: "AIR" | "SEA";
      shipmentStatus: string;
      batchCode: string | null;
    })[]>(`
      SELECT co.public_id consolidationPublicId, co.code consolidationCode, s.id shipmentId,
             u.full_name customerName, l.code lockerCode, s.code shipmentCode,
             s.method, s.status shipmentStatus, b.code batchCode
      FROM consolidations co
      JOIN shipments s ON s.consolidation_id=co.id
      JOIN customers c ON c.id=co.customer_id
      JOIN users u ON u.id=c.user_id
      JOIN lockers l ON l.customer_id=c.id
      LEFT JOIN batch_shipments bs ON bs.shipment_id=s.id
      LEFT JOIN dispatch_batches b ON b.id=bs.batch_id
      WHERE co.public_id=? ORDER BY s.id DESC LIMIT 1`, [publicId]);
    if (!rows.length) return NextResponse.json({ error: "No se encontró una solicitud de envío para esa consolidación." }, { status: 404 });

    const consolidation = rows[0];
    const [packages] = await database.execute<(RowDataPacket & { code: string })[]>(`
      SELECT p.code FROM shipment_packages sp
      JOIN packages p ON p.id=sp.package_id
      WHERE sp.shipment_id=?
      ORDER BY p.code`, [consolidation.shipmentId]);
    if (!packages.length) return NextResponse.json({ error: "La consolidación no tiene paquetes activos para etiquetar." }, { status: 409 });

    const { shipmentId: _shipmentId, ...label } = consolidation;
    void _shipmentId;
    return NextResponse.json({ label: { ...label, method: label.method, packageCodes: packages.map((item) => item.code), packageCount: packages.length } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Consolidation label query error:", error);
    return NextResponse.json({ error: "No se pudo cargar la etiqueta de consolidación." }, { status: 500 });
  }
}
