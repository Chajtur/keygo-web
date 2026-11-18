import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = await authorizeStaffPermission("shipments.receive_honduras", "TGU");
  if (!authorization.ok) return NextResponse.json({ error: authorization.status === 401 ? "Inicia sesión con una cuenta de empleado." : "Tu rol o bodega no permite recibir consolidaciones en Honduras." }, { status: authorization.status });

  const code = new URL(request.url).searchParams.get("code")?.trim().toUpperCase() ?? "";
  if (code.length < 6 || code.length > 32 || !/^KG-C-[A-Z0-9-]+$/.test(code)) return NextResponse.json({ error: "Escanea un código de consolidación válido." }, { status: 400 });

  try {
    const database = getDatabase();
    const [rows] = await database.execute<(RowDataPacket & {
      id: number;
      shipmentId: number;
      consolidationCode: string;
      customerName: string;
      lockerCode: string;
      shipmentPublicId: string;
      shipmentCode: string;
      method: "AIR" | "SEA";
      shipmentStatus: string;
      batchCode: string | null;
    })[]>(`
      SELECT co.id, s.id shipmentId, co.code consolidationCode, u.full_name customerName, l.code lockerCode,
             s.public_id shipmentPublicId, s.code shipmentCode, s.method, s.status shipmentStatus,
             b.code batchCode
      FROM consolidations co
      JOIN shipments s ON s.consolidation_id=co.id
      JOIN customers c ON c.id=co.customer_id
      JOIN users u ON u.id=c.user_id
      JOIN lockers l ON l.customer_id=c.id
      LEFT JOIN batch_shipments bs ON bs.shipment_id=s.id
      LEFT JOIN dispatch_batches b ON b.id=bs.batch_id
      WHERE co.code=? ORDER BY s.id DESC LIMIT 1`, [code]);
    if (!rows.length) return NextResponse.json({ error: "No encontramos una caja enviada con ese código de consolidación." }, { status: 404 });

    const consolidation = rows[0];
    const [packages] = await database.execute<RowDataPacket[]>(`
      SELECT p.public_id publicId, p.code, p.tracking_raw tracking,
             p.logistic_status status, pa.description, pa.store
      FROM shipment_packages sp
      JOIN packages p ON p.id=sp.package_id
      LEFT JOIN prealerts pa ON pa.id=p.prealert_id
      WHERE sp.shipment_id=?
      ORDER BY p.code`, [consolidation.shipmentId]);
    if (!packages.length) return NextResponse.json({ error: "La consolidación no tiene paquetes activos registrados." }, { status: 409 });

    const { id: internalId, shipmentId: _shipmentId, ...box } = consolidation;
    void internalId;
    void _shipmentId;
    return NextResponse.json({ box: { ...box, packageCodes: packages.map((item) => item.code), packages, packageCount: packages.length } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Consolidation scan query error:", error);
    return NextResponse.json({ error: "No se pudo consultar el contenido de la caja." }, { status: 500 });
  }
}
