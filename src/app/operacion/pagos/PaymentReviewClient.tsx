"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ExternalLink, RefreshCw, X } from "lucide-react";

type Report = { publicId: string; reference: string; amount: string; status: string; createdAt: string; paidAtReported: string; currency: string; customerName: string; customerEmail: string; orderCode: string; paymentMethod: string; packageCodes: string; hasProof: boolean };

export default function PaymentReviewClient() {
  const [reports, setReports] = useState<Report[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/operation/payments", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudieron cargar los comprobantes.");
      setReports(body.reports || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los comprobantes."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/operation/payments", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudieron cargar los comprobantes."); setReports(body.reports || []); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudieron cargar los comprobantes."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function review(report: Report, action: "APPROVE" | "REJECT") {
    const reason = reasons[report.publicId]?.trim() || "";
    if (action === "REJECT" && reason.length < 3) { setError("Escribe el motivo del rechazo para que el cliente pueda corregirlo."); return; }
    if (action === "APPROVE" && !window.confirm(`¿Confirmas el pago ${report.currency} ${Number(report.amount).toFixed(2)} de ${report.customerName}?`)) return;
    setSaving(report.publicId); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/operation/payments/${encodeURIComponent(report.publicId)}/review`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudo revisar el pago.");
      setMessage(action === "APPROVE" ? `Pago de ${report.orderCode} confirmado; los paquetes con saldo cubierto fueron liberados.` : `Pago de ${report.orderCode} rechazado y devuelto al cliente con el motivo indicado.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo revisar el pago."); }
    finally { setSaving(null); }
  }

  return <section className="payment-review-page">
    <header className="operations-header"><p className="eyebrow">Finanzas · Honduras</p><div className="inventory-heading"><div><h1>Validar pagos</h1><p>Revisa la referencia y el comprobante antes de liberar los paquetes.</p></div><button className="inventory-refresh" type="button" onClick={() => void load()} disabled={loading || saving !== null}><RefreshCw size={16} />Actualizar</button></div></header>
    {error ? <p className="profile-error" role="alert">{error}</p> : null}{message ? <p className="profile-success" role="status">{message}</p> : null}
    {loading ? <div className="inventory-state">Cargando comprobantes pendientes…</div> : null}
    {!loading && !error && !reports.length ? <div className="inventory-state inventory-empty">No hay pagos pendientes de revisión.</div> : null}
    {reports.map((report) => <article className="payment-report-card" key={report.publicId}>
      <header><div><p className="eyebrow">{report.orderCode} · {report.paymentMethod}</p><h2>{report.customerName}</h2><p>{report.customerEmail}</p></div><strong>{report.currency} {Number(report.amount).toFixed(2)}</strong></header>
      <div className="payment-report-details"><span><small>Paquetes</small><b>{report.packageCodes}</b></span><span><small>Referencia</small><b>{report.reference}</b></span><span><small>Fecha reportada</small><b>{new Intl.DateTimeFormat("es-HN", { dateStyle: "medium" }).format(new Date(report.paidAtReported))}</b></span></div>
      {report.hasProof ? <a className="payment-proof-link" href={`/api/operation/payments/${encodeURIComponent(report.publicId)}/proof`} target="_blank" rel="noreferrer"><ExternalLink size={16} />Abrir comprobante</a> : <p className="manual-dispatch-hint error">Este reporte no tiene comprobante adjunto.</p>}
      <label className="payment-rejection-reason">Motivo de rechazo (requerido al rechazar)<textarea rows={2} maxLength={1000} value={reasons[report.publicId] || ""} onChange={(event) => setReasons((current) => ({ ...current, [report.publicId]: event.target.value }))} /></label>
      <div className="payment-review-actions"><button type="button" className="payment-reject" onClick={() => void review(report, "REJECT")} disabled={saving !== null}><X size={16} />Rechazar</button><button type="button" className="payment-approve" onClick={() => void review(report, "APPROVE")} disabled={saving !== null || !report.hasProof}><Check size={16} />{saving === report.publicId ? "Guardando…" : "Aprobar y liberar"}</button></div>
    </article>)}
  </section>;
}
