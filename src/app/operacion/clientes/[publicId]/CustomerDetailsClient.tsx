"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Box, Mail, MapPin, PackageSearch, Phone, RefreshCw, Truck, UserRound } from "lucide-react";

type Customer = { publicId: string; fullName: string; email: string; phone: string | null; lockerCode: string; lockerStatus: string; accountStatus: string; emailVerified: boolean; registeredAt: string };
type PackageItem = { publicId: string; code: string; tracking: string | null; status: string; updatedAt: string; warehouseName: string | null; location: string | null; description: string | null; store: string | null; shipmentCode: string | null };
type Prealert = { publicId: string; code: string; tracking: string; store: string | null; description: string | null; status: string; createdAt: string };
type CustomerDetailsPayload = { customer: Customer; packages: PackageItem[]; prealerts: Prealert[]; historyLimit: number };

const statusLabels: Record<string, string> = {
  RECEIVED_USA: "Recibido en Miami", CONSOLIDATING: "En consolidación", CONSOLIDATED: "Consolidado", READY_TO_DISPATCH: "Listo para despacho",
  DISPATCHED: "Despachado", IN_TRANSIT: "En tránsito", CUSTOMS_HN: "En aduanas", ARRIVED_HN: "Arribó a Honduras", RECEIVED_HN: "Recibido en Honduras",
  PAYMENT_PENDING: "Pago pendiente", READY_FOR_PICKUP: "Listo para retiro", OUT_FOR_DELIVERY: "En ruta de entrega", DELIVERED: "Entregado",
};
const dateTimeLabel = (value: string) => new Date(value.replace(" ", "T")).toLocaleString("es-HN", { dateStyle: "medium", timeStyle: "short" });
const prealertLabel = (value: string) => ({ SUBMITTED: "Preregistrado", MATCHED: "Recibido", CANCELLED: "Cancelado" }[value] || value.replaceAll("_", " "));

export default function CustomerDetailsClient({ publicId }: { publicId: string }) {
  const [data, setData] = useState<CustomerDetailsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/operation/customers/${encodeURIComponent(publicId)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "No se pudo cargar el cliente."); return payload as CustomerDetailsPayload; })
      .then((payload) => { if (!controller.signal.aborted) setData(payload); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudo cargar el cliente."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [publicId, reloadKey]);

  return <section className="customer-details-page">
    <Link href="/operacion/clientes" className="back-link"><ArrowLeft size={17} /> Volver a clientes</Link>
    {loading ? <div className="inventory-state">Cargando la ficha del cliente…</div> : null}
    {error ? <div className="inventory-state inventory-error" role="alert">{error}<button type="button" onClick={() => { setLoading(true); setError(""); setReloadKey((value) => value + 1); }}><RefreshCw size={15} /> Reintentar</button></div> : null}
    {!loading && !error && data ? <>
      <header className="customer-profile-header">
        <i><UserRound size={24} /></i>
        <div><p className="eyebrow">Ficha del cliente · {data.customer.lockerCode}</p><h1>{data.customer.fullName}</h1><span className="customer-account-badges"><em className={data.customer.accountStatus === "ACTIVE" ? "active" : ""}>{data.customer.accountStatus === "ACTIVE" ? "Cuenta activa" : data.customer.accountStatus}</em><em>{data.customer.emailVerified ? "Correo verificado" : "Correo pendiente"}</em></span></div>
        <button className="inventory-refresh" type="button" onClick={() => { setLoading(true); setError(""); setReloadKey((value) => value + 1); }}><RefreshCw size={16} />Actualizar</button>
      </header>

      <section className="customer-contact-card" aria-label="Datos de contacto y casillero">
        <div><Mail size={17} /><span><small>Correo electrónico</small><a href={`mailto:${data.customer.email}`}>{data.customer.email}</a></span></div>
        <div><Phone size={17} /><span><small>Teléfono</small>{data.customer.phone ? <a href={`tel:${data.customer.phone}`}>{data.customer.phone}</a> : <b>Sin registrar</b>}</span></div>
        <div><Box size={17} /><span><small>Casillero</small><b>{data.customer.lockerCode} · {data.customer.lockerStatus === "ACTIVE" ? "Activo" : data.customer.lockerStatus}</b></span></div>
        <div><UserRound size={17} /><span><small>Cliente desde</small><b>{dateTimeLabel(data.customer.registeredAt)}</b></span></div>
      </section>

      <section className="customer-history-section">
        <header><PackageSearch size={19} /><div><h2>Paquetes</h2><p>Paquetes asociados al casillero y su estado logístico actual.</p></div><span>{data.packages.length}</span></header>
        {data.packages.length ? <div className="customer-history-list">{data.packages.map((item) => <article key={item.publicId}><i><Box size={18} /></i><div><b>{item.code}</b><small>{item.description || item.store || (item.tracking ? `Tracking ${item.tracking}` : "Sin descripción")}</small><small>{item.tracking ? `Tracking: ${item.tracking} · ` : ""}{item.warehouseName || "Ubicación pendiente"}{item.location ? ` · ${item.location}` : ""}{item.shipmentCode ? ` · Envío ${item.shipmentCode}` : ""}</small></div><em>{statusLabels[item.status] || item.status.replaceAll("_", " ")}</em></article>)}</div> : <p className="customer-history-empty">Este cliente todavía no tiene paquetes recibidos.</p>}
        {data.packages.length === data.historyLimit ? <p className="customer-history-note">Se muestran los últimos {data.historyLimit} registros.</p> : null}
      </section>

      <section className="customer-history-section">
        <header><Truck size={19} /><div><h2>Preregistros</h2><p>Tracking que el cliente registró antes de la recepción.</p></div><span>{data.prealerts.length}</span></header>
        {data.prealerts.length ? <div className="customer-history-list">{data.prealerts.map((item) => <article key={item.publicId}><i><MapPin size={18} /></i><div><b>{item.code}</b><small>Tracking: {item.tracking}</small><small>{item.store || "Tienda no indicada"}{item.description ? ` · ${item.description}` : ""} · {dateTimeLabel(item.createdAt)}</small></div><em>{prealertLabel(item.status)}</em></article>)}</div> : <p className="customer-history-empty">Este cliente no tiene preregistros.</p>}
        {data.prealerts.length === data.historyLimit ? <p className="customer-history-note">Se muestran los últimos {data.historyLimit} registros.</p> : null}
      </section>
    </> : null}
  </section>;
}
