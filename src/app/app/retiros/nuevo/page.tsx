"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, MapPin, PackageCheck, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

type PackageItem = { code: string; tracking: string | null; description: string | null; receivedAt: string | null };
type PickupRequest = { code: string; status: string; requestedAt: string | Date; packageCodes: string };
type Payload = { packages: PackageItem[]; requests: PickupRequest[] };
const statusLabels: Record<string, string> = { SUBMITTED: "Solicitud recibida", PREPARING: "En preparación", PARTIALLY_FULFILLED: "Entrega parcial" };

export default function PickupSelectionPage() {
  const [data, setData] = useState<Payload>({ packages: [], requests: [] });
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true); setError("");
    try { const response = await fetch("/api/pickup-requests", { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudieron cargar tus paquetes."); setData(body); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar tus paquetes."); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pickup-requests", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudieron cargar tus paquetes."); setData(body); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudieron cargar tus paquetes."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  function toggle(code: string) { setSelected((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]); }

  async function submit() {
    if (!selected.length) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/pickup-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ packageCodes: selected }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudo solicitar el retiro.");
      setMessage(`Solicitud ${body.requestCode} recibida para ${body.packageCodes.length} paquete${body.packageCodes.length === 1 ? "" : "s"}. KeyGo te avisará cuando estén preparados.`);
      setSelected([]); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo solicitar el retiro."); }
    finally { setSaving(false); }
  }

  return <section className="flow-page"><Link href="/app" className="back-link"><ArrowLeft size={18} /> Inicio</Link><p className="eyebrow">Retiro por selección</p><h1>Elige qué retirar</h1><p className="flow-intro">Puedes dejar paquetes pagados en bodega y solicitar solo los que recogerás en esta visita.</p>
    <div className="branch-display"><MapPin size={21} /><span><small>Punto de retiro</small><b>Bodega Honduras · KeyGo confirmará el punto y disponibilidad</b></span></div>
    {error ? <p className="profile-error" role="alert">{error}</p> : null}{message ? <p className="profile-success" role="status">{message}</p> : null}
    {data.requests.length ? <section className="pickup-request-history"><h2>Solicitudes en curso</h2>{data.requests.map((request) => <article key={request.code}><span><b>{request.code}</b><small>{request.packageCodes}</small></span><em>{statusLabels[request.status] || request.status}</em></article>)}</section> : null}
    {loading ? <div className="inventory-state">Cargando paquetes disponibles…</div> : null}
    {!loading && data.packages.length ? <div className="package-list">{data.packages.map((item) => { const checked = selected.includes(item.code); return <button type="button" onClick={() => toggle(item.code)} className={`selectable-package ${checked ? "selected" : ""}`} key={item.code}><span className="package-select">{checked && <Check size={15} />}</span><span className="package-list-icon"><PackageCheck size={21} /></span><span className="package-list-info"><b>{item.code}</b><small>{item.description || item.tracking || "Paquete"}</small><em className="ready">Pagado · Listo para retirar</em></span></button>; })}</div> : null}
    {!loading && !error && data.packages.length === 0 ? <div className="inventory-state inventory-empty"><PackageCheck size={22} />No tienes paquetes pagados disponibles para retiro. Los que sigan pendientes de pago permanecerán en la sección de pagos.</div> : null}
    {data.packages.length ? <button disabled={!selected.length || saving} onClick={() => void submit()} className="form-button">{saving ? "Enviando solicitud…" : `Solicitar retiro (${selected.length})`} <ArrowRight size={18} /></button> : null}
    <button className="inventory-refresh pickup-refresh" type="button" onClick={() => void load()} disabled={loading || saving}><RefreshCw size={15} />Actualizar paquetes</button>
  </section>;
}
