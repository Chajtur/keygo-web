import { createHash, randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";
import { deleteObject, isObjectStorageConfigured, putObject } from "@/server/storage/s3";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const MAX_BYTES = 6 * 1024 * 1024;
const allowedTypes = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"]]);

export async function POST(request: Request) {
  const deliveryAuth = await authorizeStaffPermission("deliveries.confirm", "TGU");
  if (!deliveryAuth.ok) return NextResponse.json({ error: deliveryAuth.status === 401 ? "Inicia sesión con una cuenta de empleado." : "No tienes permiso para gestionar evidencia de entrega en Honduras." }, { status: deliveryAuth.status });
  const auth = await authorizeStaffPermission("deliveries.record_evidence", "TGU");
  if (!auth.ok) return NextResponse.json({ error: auth.status === 401 ? "Inicia sesión con una cuenta de empleado." : "Tu rol no permite adjuntar evidencia de entrega." }, { status: auth.status });
  if (!isObjectStorageConfigured()) return NextResponse.json({ error: "Falta configurar el almacenamiento seguro para evidencia." }, { status: 503 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "No se pudo leer el archivo enviado." }, { status: 400 }); }
  const value = form.get("file");
  if (!(value instanceof File)) return NextResponse.json({ error: "Selecciona una imagen de evidencia." }, { status: 400 });
  const mime = value.type.toLowerCase(), extension = allowedTypes.get(mime);
  if (!extension || value.size <= 0 || value.size > MAX_BYTES) return NextResponse.json({ error: "Usa una imagen JPG, PNG o WebP de hasta 6 MB." }, { status: 400 });
  const bytes = Buffer.from(await value.arrayBuffer()), checksum = createHash("sha256").update(bytes).digest("hex"), publicId = randomUUID();
  const objectKey = `delivery-evidence/${auth.userId}/${publicId}.${extension}`;
  try {
    await putObject(objectKey, bytes, mime);
    await getDatabase().execute("INSERT INTO files (public_id,object_key,mime,byte_size,checksum,uploaded_by,status) VALUES (?,?,?,?,?,?,'READY')", [publicId, objectKey, mime, bytes.byteLength, checksum, auth.userId]);
    return NextResponse.json({ ok: true, filePublicId: publicId, fileName: value.name }, { status: 201 });
  } catch (error) {
    try { await deleteObject(objectKey); } catch { /* Preserve the upload/database error. */ }
    console.error("Delivery evidence upload error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo guardar la evidencia." }, { status: 503 });
  }
}
