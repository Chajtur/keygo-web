"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, PackageCheck, RefreshCw } from "lucide-react";

type PickupRequest = { publicId: string; code: string; status: string; customerName: string; lockerCode: string; phone: string | null; requestedAt: string; packageCount: number; packages: { code: string; tracking: string | null; description: string | null }[] };

const statusLabels: Record<string, string> = { SUBMITTED: "Nueva", PREPARING: "En preparación", PARTIALLY_FULFILLED: "Entrega parcial" };

export default function DeliveriesQueueClient() {
  const [requests, setRequests] = useState<PickupRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/operation/deliveries", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudieron cargar las solicitudes de retiro.");
      setRequests(body.requests || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las solicitudes."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/operation/deliveries", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudieron cargar las solicitudes de retiro."); setRequests(body.requests || []); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudieron cargar las solicitudes."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  return <>
    <div className="delivery-queue-heading"><h2>Solicitudes pendientes</h2><button className="inventory-refresh" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={16} />Actualizar</button></div>
    {error ? <p className="profile-error" role="alert">{error}</p> : null}
    {loading ? <div className="inventory-state">Cargando solicitudes…</div> : null}
    {!loading && !error && !requests.length ? <div className="inventory-state inventory-empty"><PackageCheck size={22} />No hay solicitudes de retiro activas con paquetes disponibles.</div> : null}
    <div className="delivery-request-list">{requests.map((request) => <article className="delivery-request-card" key={request.publicId}>
      <header><div><p className="eyebrow">{request.code} · {request.lockerCode}</p><h2>{request.customerName}</h2><p>{request.phone || "Sin teléfono registrado"}</p></div><span className="delivery-status">{statusLabels[request.status] || request.status}</span></header>
      <div className="delivery-request-packages"><b>{request.packageCount} paquete{request.packageCount === 1 ? "" : "s"} pendiente{request.packageCount === 1 ? "" : "s"}</b>{request.packages.map((item) => <span key={item.code}><PackageCheck size={15} /><strong>{item.code}</strong><small>{item.description || item.tracking || "Sin descripción"}</small></span>)}</div>
      <Link className="delivery-start-link" href={`/operacion/entregas/nueva?request=${encodeURIComponent(request.publicId)}`}>Preparar entrega <ArrowRight size={16} /></Link>
    </article>)}</div>
  </>;
}
