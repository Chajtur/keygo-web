"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Barcode, ClipboardCheck, CreditCard, LayoutDashboard, MessageSquareText, PackageSearch, ReceiptText, ScanLine, Send, UserRound, UsersRound } from "lucide-react";

const links = [
  { href: "/operacion", label: "Resumen", icon: LayoutDashboard },
  { href: "/operacion/recepcion", label: "Recepción", icon: ScanLine },
  { href: "/operacion/paquetes", label: "Inventario", icon: PackageSearch },
  { href: "/operacion/despachos", label: "Despachos", icon: Send },
  { href: "/operacion/solicitudes-manuales", label: "Solicitudes manuales", icon: PackageSearch, permission: "shipments.request_on_behalf" },
  { href: "/operacion/recepcion-honduras", label: "Recepción HN", icon: Barcode, permission: "shipments.receive_honduras" },
  { href: "/operacion/facturacion", label: "Facturación", icon: ReceiptText, permission: "invoices.finalize" },
  { href: "/operacion/pagos", label: "Validar pagos", icon: CreditCard, permission: "payments.review" },
  { href: "/operacion/metodos-pago", label: "Métodos de pago", icon: CreditCard, permission: "payments.methods_manage" },
  { href: "/operacion/entregas", label: "Entregas", icon: ClipboardCheck, permission: "deliveries.confirm" },
  { href: "/operacion/clientes", label: "Clientes", icon: UserRound, permission: "customers.read" },
  { href: "/operacion/tickets", label: "Tickets", icon: MessageSquareText },
  { href: "/operacion/soporte", label: "FAQs", icon: MessageSquareText },
  { href: "/operacion/personal", label: "Personal", icon: UsersRound },
];

export default function OperationsNavigation({ permissionCodes }: { permissionCodes: string }) {
  const pathname = usePathname();
  const permissions = new Set(permissionCodes.split(",").filter(Boolean));

  return <nav aria-label="Navegación operativa">
    {links.filter((link) => !link.permission || permissions.has(link.permission)).map(({ href, label, icon: Icon }) => {
      const active = href === "/operacion" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
      return <Link aria-current={active ? "page" : undefined} className={active ? "active" : undefined} href={href} key={href}><Icon size={19} />{label}</Link>;
    })}
  </nav>;
}
