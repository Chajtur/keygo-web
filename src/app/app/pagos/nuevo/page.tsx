"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CircleDollarSign, ImagePlus, Package, WalletCards } from "lucide-react";
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";

type PayablePackage = { code: string; tracking: string | null; description: string | null; invoiceCode: string; currency: string; due: number; lastReportStatus: string | null; rejectionReason: string | null };
type PaymentMethod = { code: string; name: string; accountReference: string | null; instructions: string | null };

function todayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function PaymentSelectionPage() {
  const [packages, setPackages] = useState<PayablePackage[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [methodCode, setMethodCode] = useState("");
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState(todayLocal());
  const [proof, setProof] = useState<File | null>(null);
  const [uploadedProofId, setUploadedProofId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/me/payment-orders", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudieron cargar tus saldos."); setPackages(body.packages || []); setMethods(body.methods || []); if (body.methods?.length) setMethodCode(body.methods[0].code); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudieron cargar tus saldos."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const selectedPackages = useMemo(() => packages.filter((item) => selected.includes(item.code)), [packages, selected]);
  const currency = selectedPackages[0]?.currency || "HNL";
  const total = selectedPackages.reduce((sum, item) => sum + item.due, 0);
  const availableCurrency = selectedPackages.length === 0 ? null : currency;

  function toggle(code: string) {
    const item = packages.find((candidate) => candidate.code === code);
    if (!item) return;
    if (selected.includes(code)) setSelected((current) => current.filter((candidate) => candidate !== code));
    else if (availableCurrency && item.currency !== availableCurrency) setError(`Elige paquetes de la misma moneda por orden. Esta selección usa ${availableCurrency}.`);
    else { setError(""); setSelected((current) => [...current, code]); }
  }

  function changeProof(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    setProof(file); setUploadedProofId(""); setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected.length || !methodCode || reference.trim().length < 3 || !paidAt) { setError("Completa los paquetes, el método, referencia y fecha del pago."); return; }
    if (!uploadedProofId && !proof) { setError("Adjunta una imagen del comprobante para reportar el pago."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      let proofFilePublicId = uploadedProofId;
      if (!proofFilePublicId && proof) {
        const form = new FormData(); form.set("file", proof);
        const upload = await fetch("/api/me/payment-proof", { method: "POST", body: form });
        const uploadBody = await upload.json();
        if (!upload.ok) throw new Error(uploadBody.error || "No se pudo subir el comprobante.");
        proofFilePublicId = uploadBody.filePublicId;
        setUploadedProofId(proofFilePublicId);
      }
      const response = await fetch("/api/me/payment-orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ packageCodes: selected, methodCode, reference: reference.trim(), paidAt, proofFilePublicId }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudo reportar el pago.");
      setMessage(`Comprobante enviado. Orden ${body.orderCode} · ${body.currency} ${Number(body.total).toFixed(2)}. KeyGo revisará el pago antes de liberar tus paquetes.`);
      setSelected([]); setReference(""); setProof(null); setUploadedProofId("");
      const refreshed = await fetch("/api/me/payment-orders", { cache: "no-store" });
      if (refreshed.ok) { const next = await refreshed.json(); setPackages(next.packages || []); setMethods(next.methods || []); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo reportar el pago."); }
    finally { setSaving(false); }
  }

  return <section className="flow-page">
    <Link href="/app" className="back-link"><ArrowLeft size={18} /> Inicio</Link><p className="eyebrow">Pagos por paquete</p><h1>Elige qué pagar</h1><p className="flow-intro">Solo aparecen paquetes recibidos en Honduras con su cargo final emitido. Los que no elijas seguirán pendientes.</p>
    {error ? <p className="profile-error" role="alert">{error}</p> : null}{message ? <p className="profile-success" role="status">{message}</p> : null}
    {loading ? <div className="inventory-state">Cargando paquetes con saldo…</div> : null}
    {!loading && !packages.length ? <div className="inventory-state inventory-empty"><Package size={22} />No tienes paquetes pendientes de pago. Cuando KeyGo emita el cargo final en Honduras, aparecerán aquí.</div> : null}
    {packages.length ? <form className="customer-payment-form" onSubmit={submit}>
      <div className="package-list">{packages.map((item) => { const isSelected = selected.includes(item.code); return <button type="button" onClick={() => toggle(item.code)} className={`selectable-package ${isSelected ? "selected" : ""}`} key={item.code}><span className="package-select">{isSelected && <Check size={15} />}</span><span className="package-list-icon"><Package size={21} /></span><span className="package-list-info"><b>{item.code}</b><small>{item.description || item.tracking || item.invoiceCode}</small><em className={item.lastReportStatus === "REJECTED" ? "blocked" : "ready"}>{item.lastReportStatus === "REJECTED" ? `Pago rechazado · ${item.rejectionReason || "Revisa el motivo y vuelve a reportar."}` : "Monto final pendiente de pago"}</em></span><span className="package-amount">{item.currency} {item.due.toFixed(2)}</span></button>; })}</div>
      <aside className="selection-total"><div><span>Total seleccionado</span><b>{currency} {total.toFixed(2)}</b><small>{selected.length} paquete{selected.length === 1 ? "" : "s"} · Una orden por moneda</small></div><CircleDollarSign size={30} /></aside>
      {selected.length ? <>
        <section className="payment-method-section"><h2><WalletCards size={19} />¿Cómo pagaste?</h2>{methods.length ? <div className="payment-method-options">{methods.map((method) => <label className={methodCode === method.code ? "selected" : ""} key={method.code}><input type="radio" name="payment-method" checked={methodCode === method.code} onChange={() => setMethodCode(method.code)} /><span><b>{method.name}</b>{method.accountReference ? <small>{method.accountReference}</small> : null}{method.instructions ? <small>{method.instructions}</small> : null}</span></label>)}</div> : <p className="info-box">KeyGo todavía no ha configurado métodos de pago. Contacta a Atención al Cliente.</p>}</section>
        <label className="payment-reference-field">Referencia de la transacción<input required minLength={3} maxLength={160} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Número de referencia o autorización" /></label>
        <label className="payment-reference-field">Fecha del pago<input required type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} /></label>
        <label className="payment-proof-upload"><ImagePlus size={20} /><span><b>Comprobante de pago</b><small>{proof ? `${proof.name} · ${(proof.size / 1024 / 1024).toFixed(2)} MB` : "JPG, PNG o WebP · máximo 6 MB"}</small></span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={changeProof} /></label>
        <button disabled={saving || !selected.length || !methods.length || !methodCode} className="form-button">{saving ? "Enviando comprobante…" : "Reportar pago y enviar comprobante"} <ArrowRight size={18} /></button>
      </> : null}
    </form> : null}
  </section>;
}
