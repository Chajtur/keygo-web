import { createHash, randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";
import { deleteObject, isObjectStorageConfigured, putObject } from "@/server/storage/s3";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const MAX_BYTES = 6 * 1024 * 1024;
const allowedTypes = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"]]);

export async function POST(request: Request) {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "Inicia sesión para subir el comprobante." }, { status: 401 });
  if (!isObjectStorageConfigured()) return NextResponse.json({ error: "Falta configurar el almacenamiento seguro para comprobantes." }, { status: 503 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "No se pudo leer el archivo enviado." }, { status: 400 }); }
  const value = form.get("file");
  if (!(value instanceof File)) return NextResponse.json({ error: "Selecciona una imagen del comprobante." }, { status: 400 });
  const extension = allowedTypes.get(value.type.toLowerCase());
  if (!extension || value.size <= 0 || value.size > MAX_BYTES) return NextResponse.json({ error: "Usa una imagen JPG, PNG o WebP de hasta 6 MB." }, { status: 400 });
  const bytes = Buffer.from(await value.arrayBuffer());
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const filePublicId = randomUUID();
  const objectKey = `payment-proofs/${customer.userId}/${filePublicId}.${extension}`;
  try {
    await putObject(objectKey, bytes, value.type.toLowerCase());
    await getDatabase().execute("INSERT INTO files (public_id,object_key,mime,byte_size,checksum,uploaded_by,status) VALUES (?,?,?,?,?,?,'READY')", [filePublicId, objectKey, value.type.toLowerCase(), bytes.byteLength, checksum, customer.userId]);
    return NextResponse.json({ ok: true, filePublicId, byteSize: bytes.byteLength, checksum }, { status: 201 });
  } catch (error) {
    try { await deleteObject(objectKey); } catch { /* Keep the original storage error for the caller. */ }
    console.error("Payment proof upload error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo guardar el comprobante." }, { status: 503 });
  }
}
