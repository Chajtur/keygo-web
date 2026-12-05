import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };

export async function PATCH(request: Request, context: Context) {
  const auth = await authorizeStaffPermission("payments.methods_manage");
  if (!auth.ok) return NextResponse.json({ error: auth.status === 401 ? "Inicia sesión con una cuenta de empleado." : "No tienes permiso para administrar métodos de pago." }, { status: auth.status });
  const { code: rawCode } = await context.params;
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,40}$/.test(code)) return NextResponse.json({ error: "Código inválido." }, { status: 400 });
  let body: { name?: unknown; accountReference?: unknown; instructions?: unknown; active?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  const name = String(body.name ?? "").trim();
  const accountReference = String(body.accountReference ?? "").trim();
  const instructions = String(body.instructions ?? "").trim();
  const active = body.active === true;
  if (name.length < 2 || name.length > 120 || accountReference.length > 255 || instructions.length > 2000) return NextResponse.json({ error: "Revisa el nombre y las instrucciones del método." }, { status: 400 });
  const database = getDatabase();
  const [existing] = await database.execute<(RowDataPacket & { code: string })[]>("SELECT code FROM payment_methods WHERE code=? LIMIT 1", [code]);
  if (!existing.length) return NextResponse.json({ error: "No se encontró el método de pago." }, { status: 404 });
  await database.execute("UPDATE payment_methods SET name=?,account_reference=?,instructions=?,active=? WHERE code=?", [name, accountReference || null, instructions || null, active, code]);
  return NextResponse.json({ ok: true, code, active });
}
