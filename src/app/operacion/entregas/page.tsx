import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { getCurrentStaff } from "@/server/auth";
import DeliveriesQueueClient from "./DeliveriesQueueClient";

export default async function DeliveriesPage() {
  const staff = await getCurrentStaff();
  if (!staff?.permissionCodes.split(",").includes("deliveries.confirm")) redirect("/operacion");
  return <section className="delivery-operations-page">
    <header className="operations-header"><p className="eyebrow">Sucursal Honduras · TGU</p><div className="inventory-heading"><div><h1>Entregas</h1><p>Consulta solicitudes de retiro activas y entrega solo los paquetes pagados y autorizados.</p></div><Link className="inventory-refresh" href="/operacion/entregas/nueva"><ClipboardCheck size={16} />Registrar entrega</Link></div></header>
    <DeliveriesQueueClient />
  </section>;
}
