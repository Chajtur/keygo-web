import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";
import { deleteObject } from "@/server/storage/s3";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ publicId: string }> };

export async function DELETE(_request: Request, context: Context) {
  const { publicId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(publicId)) return NextResponse.json({ error: "Identificador de evidencia inválido." }, { status: 400 });
  const deliveryAuth = await authorizeStaffPermission("deliveries.confirm", "TGU");
  if (!deliveryAuth.ok) return NextResponse.json({ error: deliveryAuth.status === 401 ? "Inicia sesión con una cuenta de empleado." : "No tienes permiso para gestionar evidencia de entrega en Honduras." }, { status: deliveryAuth.status });
  const auth = await authorizeStaffPermission("deliveries.record_evidence", "TGU");
  if (!auth.ok) return NextResponse.json({ error: auth.status === 401 ? "Inicia sesión con una cuenta de empleado." : "Tu rol no permite quitar evidencia de entrega." }, { status: auth.status });
  const database = getDatabase();
  const [files] = await database.execute<(RowDataPacket & { id: number; objectKey: string })[]>(`
    SELECT f.id,f.object_key objectKey FROM files f
    WHERE f.public_id=? AND f.uploaded_by=? AND f.status='READY' AND f.object_key LIKE 'delivery-evidence/%'
      AND NOT EXISTS (SELECT 1 FROM delivery_files df WHERE df.file_id=f.id) LIMIT 1`, [publicId, auth.userId]);
  if (!files.length) return NextResponse.json({ error: "La evidencia no existe, ya está vinculada a una entrega o no pertenece a esta cuenta." }, { status: 404 });
  try {
    await deleteObject(files[0].objectKey);
    await database.execute("DELETE FROM files WHERE id=?", [files[0].id]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delivery evidence cleanup error:", error);
    return NextResponse.json({ error: "No se pudo quitar la evidencia temporal." }, { status: 503 });
  }
}
