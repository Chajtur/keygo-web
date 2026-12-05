"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Barcode, Check, ClipboardCheck, Info, PackageCheck, ScanLine, Trash2, Upload } from "lucide-react";

type PickupRequest = { publicId: string; code: string; status: string; customerName: string; lockerCode: string; phone: string | null; requestedAt: string; packageCount: number; packages: { code: string; tracking: string | null; description: string | null }[] };

export default function NewDeliveryClient({ canAttachEvidence }: { canAttachEvidence: boolean }) {
  const [requests, setRequests] = useState<PickupRequest[]>([]);
  const [requestId, setRequestId] = useState("");
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [scanCode, setScanCode] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [recipientContact, setRecipientContact] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [evidence, setEvidence] = useState<{ publicId: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const scanInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/operation/deliveries", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudieron cargar las solicitudes de retiro.");
      const nextRequests: PickupRequest[] = body.requests || [];
      setRequests(nextRequests);
      setRequestId((current) => nextRequests.some((item) => item.publicId === current) ? current : nextRequests[0]?.publicId || "");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las solicitudes."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/operation/deliveries", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "No se pudieron cargar las solicitudes de retiro.");
        const nextRequests: PickupRequest[] = body.requests || [];
        const preferredId = new URLSearchParams(window.location.search).get("request");
        setRequests(nextRequests); setRequestId(nextRequests.find((item) => item.publicId === preferredId)?.publicId || nextRequests[0]?.publicId || "");
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudieron cargar las solicitudes."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const activeRequest = useMemo(() => requests.find((item) => item.publicId === requestId) || null, [requests, requestId]);
  const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);

  function chooseRequest(value: string) {
    setRequestId(value); setSelectedCodes([]); setScanCode(""); setMessage("");
  }

  function togglePackage(code: string) {
    setSelectedCodes((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]);
    setError(""); setMessage("");
  }

  function scanPackage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = scanCode.trim().toUpperCase();
    if (!code) return;
    if (!activeRequest?.packages.some((item) => item.code.toUpperCase() === code)) {
      setError("Ese código no pertenece a la solicitud seleccionada o ya no está disponible.");
      setScanCode(""); scanInput.current?.focus(); return;
    }
    setSelectedCodes((current) => current.includes(code) ? current : [...current, code]);
    setError(""); setMessage(`Paquete ${code} agregado a esta entrega.`); setScanCode(""); scanInput.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeRequest || !selectedCodes.length) { setError("Selecciona al menos un paquete de la solicitud."); return; }
    if (recipientName.trim().length < 2 || recipientId.trim().length < 3) { setError("Registra el nombre y la identidad de la persona que recibe."); return; }
    if (!window.confirm(`¿Confirmas la entrega de ${selectedCodes.length} paquete${selectedCodes.length === 1 ? "" : "s"} de ${activeRequest.customerName} a ${recipientName.trim()}?`)) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/operation/deliveries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pickupRequestPublicId: activeRequest.publicId, packageCodes: selectedCodes, recipient: { name: recipientName.trim(), idNumber: recipientId.trim(), contact: recipientContact.trim() }, method: "PICKUP", evidenceFilePublicIds: evidence ? [evidence.publicId] : [] }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudo confirmar la entrega.");
      setSelectedCodes([]); setRecipientName(""); setRecipientId(""); setRecipientContact("");
      setEvidence(null);
      setMessage(`Entrega registrada para ${body.packageCodes?.join(", ") || "los paquetes seleccionados"}.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo confirmar la entrega."); }
    finally { setSaving(false); }
  }

  async function uploadEvidence(file?: File) {
    if (!file) return;
    setUploading(true); setError(""); setMessage("");
    try {
      if (evidence) {
        const removed = await fetch(`/api/operation/delivery-proof/${encodeURIComponent(evidence.publicId)}`, { method: "DELETE" });
        if (!removed.ok) { const body = await removed.json(); throw new Error(body.error || "Quita la imagen anterior antes de adjuntar otra."); }
        setEvidence(null);
      }
      const formData = new FormData(); formData.set("file", file);
      const response = await fetch("/api/operation/delivery-proof", { method: "POST", body: formData });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudo subir la evidencia.");
      setEvidence({ publicId: body.filePublicId, name: body.fileName || file.name });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo subir la evidencia."); }
    finally { setUploading(false); }
  }

  async function removeEvidence() {
    if (!evidence) return;
    setUploading(true); setError("");
    try {
      const response = await fetch(`/api/operation/delivery-proof/${encodeURIComponent(evidence.publicId)}`, { method: "DELETE" });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudo quitar la evidencia.");
      setEvidence(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo quitar la evidencia."); }
    finally { setUploading(false); }
  }

  return <section className="receipt-page delivery-confirm-page">
    <Link className="delivery-back-link" href="/operacion/entregas"><ArrowLeft size={16} />Volver a entregas</Link>
    <p className="eyebrow">Entrega selectiva · Honduras</p><h1>Confirmar retiro</h1>
    <p className="flow-intro">Escanea o selecciona solo los paquetes incluidos en la solicitud. Los demás pueden permanecer pendientes para otro retiro.</p>
    {error ? <p className="profile-error" role="alert">{error}</p> : null}{message ? <p className="profile-success" role="status">{message}</p> : null}
    {loading ? <div className="inventory-state">Cargando solicitudes y paquetes…</div> : null}
    {!loading && !requests.length ? <div className="inventory-state inventory-empty"><PackageCheck size={22} />No hay solicitudes de retiro activas. El cliente debe solicitar el retiro después de que el pago sea confirmado.</div> : null}
    {!loading && requests.length ? <>
      <label className="delivery-request-select">Solicitud de retiro<select value={requestId} onChange={(event) => chooseRequest(event.target.value)}><option value="" disabled>Selecciona una solicitud</option>{requests.map((item) => <option key={item.publicId} value={item.publicId}>{item.code} · {item.customerName} · {item.packageCount} paquete{item.packageCount === 1 ? "" : "s"}</option>)}</select></label>
      {activeRequest ? <>
        <article className="delivery-customer-summary"><div><small>Cliente · casillero</small><b>{activeRequest.customerName}</b><span>{activeRequest.lockerCode} · {activeRequest.phone || "Sin teléfono registrado"}</span></div><strong>{activeRequest.code}</strong></article>
        <form className="delivery-scan-form" onSubmit={scanPackage}><label htmlFor="delivery-scan-code"><Barcode size={17} />Escanear código de paquete</label><div><ScanLine size={18} /><input ref={scanInput} id="delivery-scan-code" value={scanCode} onChange={(event) => setScanCode(event.target.value)} placeholder="Escanea o escribe KG-P-…" autoComplete="off" /><button type="submit">Agregar</button></div><small>El lector USB/Bluetooth escribe el código y envía Enter.</small></form>
        <section className="delivery-package-selection"><header><h2>Paquetes de la solicitud</h2><span>{selectedCodes.length} seleccionados</span></header>
          {activeRequest.packages.map((item) => <label className={`delivery-package-option${selectedSet.has(item.code) ? " selected" : ""}`} key={item.code}><input type="checkbox" checked={selectedSet.has(item.code)} onChange={() => togglePackage(item.code)} /><i>{selectedSet.has(item.code) ? <Check size={17} /> : <PackageCheck size={18} />}</i><span><b>{item.code}</b><small>{item.description || item.tracking || "Sin descripción"}</small>{item.tracking && item.description ? <small>Tracking: {item.tracking}</small> : null}</span></label>)}
        </section>
        <form className="delivery-recipient-form" onSubmit={submit}><h2>Persona que recibe</h2><div className="staff-fields"><label>Nombre completo<input required minLength={2} maxLength={160} value={recipientName} onChange={(event) => setRecipientName(event.target.value)} autoComplete="name" /></label><label>Número de identidad<input required minLength={3} maxLength={60} value={recipientId} onChange={(event) => setRecipientId(event.target.value)} /></label><label>Teléfono o contacto (opcional)<input maxLength={100} value={recipientContact} onChange={(event) => setRecipientContact(event.target.value)} /></label></div>
          {canAttachEvidence ? <div className="delivery-evidence-control"><label><Upload size={17} /> Evidencia de entrega (opcional)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading || saving} onChange={(event) => { void uploadEvidence(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>{evidence ? <div><span>{evidence.name}</span><button type="button" onClick={() => void removeEvidence()} disabled={uploading || saving}><Trash2 size={15} />Quitar</button></div> : <small>Imagen JPG, PNG o WebP de hasta 6 MB. El archivo quedará asociado al registro de entrega.</small>}{uploading ? <small>Subiendo evidencia…</small> : null}</div> : null}
          <aside className="info-box"><Info size={18} /><span>La API vuelve a verificar el cliente, la solicitud, el saldo, los incidentes y el estado de cada paquete antes de registrar la entrega.</span></aside>
          <button className="form-button" type="submit" disabled={saving || loading || !selectedCodes.length}>{saving ? "Registrando entrega…" : <><ClipboardCheck size={17} /> Validar y confirmar entrega</>}</button>
        </form>
      </> : null}
    </> : null}
  </section>;
}
