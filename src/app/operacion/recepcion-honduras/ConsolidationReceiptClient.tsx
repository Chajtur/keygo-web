"use client";

import { FormEvent, useRef, useState } from "react";
import { Barcode, Box, CheckCircle2, CircleAlert, PackageCheck, ScanLine } from "lucide-react";

type BoxDetails = {
  consolidationCode: string;
  customerName: string;
  lockerCode: string;
  shipmentPublicId: string;
  shipmentCode: string;
  method: "AIR" | "SEA";
  shipmentStatus: string;
  batchCode: string | null;
  packageCodes: string[];
  packageCount: number;
  packages: { publicId: string; code: string; tracking: string | null; status: string; description: string | null; store: string | null }[];
};

const shipmentStatusLabels: Record<string, string> = {
  REQUESTED: "Solicitud recibida", ASSIGNED: "Incluido en lote", READY_TO_DISPATCH: "Listo para despacho", DISPATCHED: "Despachado",
  IN_TRANSIT: "En tránsito", CUSTOMS_HN: "En aduanas", ARRIVED_HN: "Arribó a Honduras", RECEIVED_HN: "Recibido en Honduras",
};
const packageStatusLabels: Record<string, string> = {
  RECEIVED_USA: "Recibido en Miami", CONSOLIDATING: "En consolidación", CONSOLIDATED: "Consolidado", READY_TO_DISPATCH: "Listo para despacho",
  DISPATCHED: "Despachado", IN_TRANSIT: "En tránsito", CUSTOMS_HN: "En aduanas", ARRIVED_HN: "Arribó a Honduras", RECEIVED_HN: "Recibido en Honduras",
};
const receiptStatuses = ["DISPATCHED", "IN_TRANSIT", "CUSTOMS_HN", "ARRIVED_HN"];

export default function ConsolidationReceiptClient() {
  const [code, setCode] = useState("");
  const [box, setBox] = useState<BoxDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  async function findBox(scannedCode: string) {
    const normalizedCode = scannedCode.trim().toUpperCase();
    if (!normalizedCode) return null;
    setLoading(true); setError(""); setNotice(""); setBox(null); setCode(normalizedCode);
    try {
      const response = await fetch(`/api/operation/consolidations/scan?code=${encodeURIComponent(normalizedCode)}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo buscar la consolidación.");
      setBox(payload.box as BoxDetails);
      return payload.box as BoxDetails;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo buscar la consolidación."); return null; }
    finally { setLoading(false); inputRef.current?.focus(); }
  }

  async function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await findBox(code);
  }

  async function receiveBox() {
    if (!box || !receiptStatuses.includes(box.shipmentStatus)) return;
    setReceiving(true); setError(""); setNotice("");
    try {
      const setShipmentStatus = async (status: "ARRIVED_HN" | "RECEIVED_HN") => {
        const response = await fetch(`/api/operation/shipments/${encodeURIComponent(box.shipmentPublicId)}/status`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, observation: `Caja ${box.consolidationCode} verificada por escaneo en recepción Honduras` }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "No se pudo registrar la recepción de la caja.");
        return payload;
      };
      if (box.shipmentStatus !== "ARRIVED_HN") await setShipmentStatus("ARRIVED_HN");
      const payload = await setShipmentStatus("RECEIVED_HN");
      const refreshedBox = await findBox(box.consolidationCode);
      if (refreshedBox) setNotice(`Caja recibida. Se actualizaron ${payload.packagesUpdated} paquetes.`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "No se pudo registrar la recepción.";
      await findBox(box.consolidationCode);
      setError(message);
    }
    finally { setReceiving(false); }
  }

  return <section className="consolidation-receipt-page">
    <header className="operations-header"><p className="eyebrow">Bodega Honduras · Recepción</p><h1>Recibir caja consolidada</h1><p className="flow-intro">Escanea el código de la etiqueta para consultar y verificar todos los paquetes que vienen dentro de la caja.</p></header>
    <form className="consolidation-scan-form" onSubmit={submitSearch}><label htmlFor="consolidation-barcode"><Barcode size={20} /><span>Código de consolidación</span></label><div><ScanLine size={20} /><input id="consolidation-barcode" ref={inputRef} autoFocus autoComplete="off" maxLength={32} placeholder="Escanea o escribe KG-C-…" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} /><button type="submit" disabled={loading || !code.trim()}>{loading ? "Buscando…" : "Consultar caja"}</button></div><small>Usa un lector USB o Bluetooth; también puedes ingresar el código manualmente.</small></form>
    {error ? <p className="form-notice" role="alert"><CircleAlert size={17} />{error}</p> : null}
    {notice ? <p className="staff-success" role="status"><CheckCircle2 size={17} />{notice}</p> : null}
    {box ? <section className="consolidation-box-result">
      <header><div><p className="eyebrow">Caja identificada</p><h2>{box.consolidationCode}</h2></div><span className={box.shipmentStatus === "RECEIVED_HN" ? "received" : ""}>{shipmentStatusLabels[box.shipmentStatus] || box.shipmentStatus.replaceAll("_", " ")}</span></header>
      <div className="consolidation-box-summary"><div><small>CLIENTE</small><b>{box.customerName}</b></div><div><small>CASILLERO</small><b>{box.lockerCode}</b></div><div><small>ENVÍO</small><b>{box.shipmentCode} · {box.method === "AIR" ? "Aéreo" : "Marítimo"}</b></div><div><small>LOTE</small><b>{box.batchCode || "Sin lote asignado"}</b></div></div>
      <section className="consolidation-box-packages"><header><PackageCheck size={18} /><h3>Contenido de la caja</h3><span>{box.packageCount} paquetes</span></header><div>{box.packages.map((item) => <article key={item.publicId}><i><Box size={17} /></i><span><b>{item.code}</b><small>{item.description || item.store || (item.tracking ? `Tracking ${item.tracking}` : "Paquete registrado")}</small><small>{item.tracking ? `Tracking: ${item.tracking}` : "Sin tracking de transportista"}</small></span><em>{packageStatusLabels[item.status] || item.status.replaceAll("_", " ")}</em></article>)}</div></section>
      {receiptStatuses.includes(box.shipmentStatus) ? <><p className="consolidation-arrival-note">Al confirmar, la caja quedará marcada como arribada a Honduras si hace falta y luego se registrará su recepción en la bodega.</p><button className="form-button consolidation-receive-button" type="button" onClick={() => void receiveBox()} disabled={receiving}><CheckCircle2 size={18} />{receiving ? "Registrando recepción…" : "Confirmar recepción de caja y paquetes"}</button></> : box.shipmentStatus === "RECEIVED_HN" ? <p className="consolidation-received-note"><CheckCircle2 size={18} />Esta caja ya fue recibida en Honduras.</p> : <p className="consolidation-arrival-note">El envío aún no está despachado; no se puede registrar su recepción en Honduras.</p>}
    </section> : null}
  </section>;
}
