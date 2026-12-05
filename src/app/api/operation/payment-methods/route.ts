import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";
type PaymentMethodRow = RowDataPacket & { code: string; name: string; accountReference: string | null; instructions: string | null; active: number | boolean };

export async function GET() {
  const auth = await authorizeStaffPermission("payments.methods_manage");
  if (!auth.ok) return NextResponse.json({ error: auth.status === 401 ? "Inicia sesión con una cuenta de empleado." : "No tienes permiso para administrar métodos de pago." }, { status: auth.status });
  const [methods] = await getDatabase().execute<PaymentMethodRow[]>("SELECT code,name,account_reference accountReference,instructions,active FROM payment_methods ORDER BY active DESC,name,code");
  return NextResponse.json({ methods: methods.map((method) => ({ ...method, active: Boolean(method.active) })) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await authorizeStaffPermission("payments.methods_manage");
  if (!auth.ok) return NextResponse.json({ error: auth.status === 401 ? "Inicia sesión con una cuenta de empleado." : "No tienes permiso para administrar métodos de pago." }, { status: auth.status });
  let body: { code?: unknown; name?: unknown; accountReference?: unknown; instructions?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  const code = String(body.code ?? "").trim().toUpperCase();
  const name = String(body.name ?? "").trim();
  const accountReference = String(body.accountReference ?? "").trim();
  const instructions = String(body.instructions ?? "").trim();
  if (!/^[A-Z0-9_-]{2,40}$/.test(code) || name.length < 2 || name.length > 120 || accountReference.length > 255 || instructions.length > 2000) return NextResponse.json({ error: "Revisa el código, nombre e instrucciones del método de pago." }, { status: 400 });
  try {
    await getDatabase().execute("INSERT INTO payment_methods (code,name,account_reference,instructions,active) VALUES (?,?,?,?,TRUE)", [code, name, accountReference || null, instructions || null]);
    return NextResponse.json({ ok: true, code }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ER_DUP_ENTRY") return NextResponse.json({ error: "Ya existe un método con ese código." }, { status: 409 });
    console.error("Payment method creation error:", error);
    return NextResponse.json({ error: "No se pudo crear el método de pago." }, { status: 500 });
  }
}
