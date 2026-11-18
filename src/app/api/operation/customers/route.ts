import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { authorizeStaffPermission } from "@/server/auth";
import { getDatabase } from "@/server/db/mysql";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 25;

export async function GET(request: Request) {
  const authorization = await authorizeStaffPermission("customers.read");
  if (!authorization.ok) return NextResponse.json({ error: authorization.status === 401 ? "Inicia sesión con una cuenta de empleado." : "Tu rol no permite consultar clientes." }, { status: authorization.status });

  const url = new URL(request.url);
  const search = (url.searchParams.get("q") ?? "").trim();
  if (search.length > 100) return NextResponse.json({ error: "La búsqueda no puede superar 100 caracteres." }, { status: 400 });
  const requestedPage = Number(url.searchParams.get("page") ?? 1);
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) return NextResponse.json({ error: "El número de página no es válido." }, { status: 400 });

  const where = search ? "WHERE CONCAT_WS(' ', u.full_name, u.email_normalized, c.phone, l.code) LIKE ?" : "";
  const filterValues = search ? [`%${search}%`] : [];

  try {
    const database = getDatabase();
    const [countRows] = await database.execute<(RowDataPacket & { total: number | string })[]>(`
      SELECT COUNT(*) total
      FROM customers c
      JOIN users u ON u.id=c.user_id
      JOIN lockers l ON l.customer_id=c.id
      ${where}`, filterValues);
    const total = Number(countRows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(requestedPage, totalPages);
    const [customers] = await database.execute<(RowDataPacket & {
      publicId: string;
      fullName: string;
      email: string;
      phone: string | null;
      lockerCode: string;
      lockerStatus: string;
      accountStatus: string;
      emailVerified: number | boolean;
      registeredAt: string;
      packageCount: number | string;
    })[]>(`
      SELECT c.public_id publicId, u.full_name fullName, u.email_normalized email, c.phone,
             l.code lockerCode, l.status lockerStatus, u.status accountStatus,
             (u.email_verified_at IS NOT NULL) emailVerified,
             DATE_FORMAT(c.created_at, '%Y-%m-%d %H:%i:%s') registeredAt,
             (SELECT COUNT(*) FROM packages p WHERE p.customer_id=c.id) packageCount
      FROM customers c
      JOIN users u ON u.id=c.user_id
      JOIN lockers l ON l.customer_id=c.id
      ${where}
      ORDER BY c.created_at DESC, c.id DESC
      LIMIT ? OFFSET ?`, [...filterValues, PAGE_SIZE, (page - 1) * PAGE_SIZE]);

    return NextResponse.json({
      customers: customers.map((customer) => ({ ...customer, emailVerified: Boolean(customer.emailVerified), packageCount: Number(customer.packageCount) })),
      pagination: { page, pageSize: PAGE_SIZE, total, totalPages },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Operation customer directory query error:", error);
    return NextResponse.json({ error: "No se pudo cargar el listado de clientes." }, { status: 500 });
  }
}
