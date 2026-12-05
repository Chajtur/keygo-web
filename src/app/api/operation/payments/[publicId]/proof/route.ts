import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";
import { getObject, isObjectStorageConfigured } from "@/server/storage/s3";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ publicId: string }> };

export async function GET(_request: Request, context: Context) {
  const { publicId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(publicId)) return NextResponse.json({ error: "Comprobante inválido." }, { status: 400 });
  const auth = await authorizeStaffPermission("payments.review", "TGU");
  if (!auth.ok) return NextResponse.json({ error: auth.status === 401 ? "Inicia sesión con una cuenta de empleado." : "No tienes permiso para consultar comprobantes." }, { status: auth.status });
  if (!isObjectStorageConfigured()) return NextResponse.json({ error: "El almacenamiento de comprobantes no está configurado." }, { status: 503 });
  const [files] = await getDatabase().execute<(RowDataPacket & { objectKey: string; mime: string })[]>(`
    SELECT f.object_key objectKey,f.mime FROM payment_reports pr
    JOIN payment_report_files prf ON prf.payment_report_id=pr.id
    JOIN files f ON f.id=prf.file_id AND f.status='READY'
    WHERE pr.public_id=? ORDER BY f.id LIMIT 1`, [publicId]);
  if (!files.length) return NextResponse.json({ error: "Este reporte no tiene comprobante adjunto." }, { status: 404 });
  try {
    const image = await getObject(files[0].objectKey);
    return new Response(new Uint8Array(image), { headers: { "Content-Type": files[0].mime, "Cache-Control": "private, no-store", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    console.error("Payment proof read error:", error);
    return NextResponse.json({ error: "No se pudo abrir el comprobante." }, { status: 502 });
  }
}
