"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Printer, RefreshCw } from "lucide-react";
import Code128Barcode from "@/components/Code128Barcode";

type ConsolidationLabel = { consolidationPublicId: string; consolidationCode: string; customerName: string; lockerCode: string; shipmentCode: string; method: "AIR" | "SEA"; shipmentStatus: string; batchCode: string | null; packageCodes: string[]; packageCount: number };

export default function ConsolidationLabelClient({ publicId }: { publicId: string }) {
  const [label, setLabel] = useState<ConsolidationLabel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/operation/consolidations/${encodeURIComponent(publicId)}/label`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "No se pudo cargar la etiqueta."); return payload.label as ConsolidationLabel; })
      .then((payload) => { if (!controller.signal.aborted) setLabel(payload); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudo cargar la etiqueta."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [publicId, reloadKey]);

  return <section className="consolidation-label-page">
    <div className="consolidation-label-actions"><Link href="/operacion/despachos" className="back-link"><ArrowLeft size={17} /> Volver a despachos</Link><button className="inventory-refresh" type="button" onClick={() => window.print()} disabled={!label}><Printer size={16} /> Imprimir etiqueta</button></div>
    {loading ? <div className="inventory-state">Preparando la etiqueta…</div> : null}
    {error ? <div className="inventory-state inventory-error" role="alert">{error}<button type="button" onClick={() => { setLoading(true); setError(""); setReloadKey((value) => value + 1); }}><RefreshCw size={15} /> Reintentar</button></div> : null}
    {label ? <>
      <p className="consolidation-label-print-hint">Etiqueta de 100 × 70 mm · imprime en tamaño real para pegarla en la caja.</p>
      <article className="consolidation-label-sheet" aria-label={`Etiqueta ${label.consolidationCode}`}>
        <header><span className="consolidation-label-brand">KeyGo <b>CARGO EXPRESS</b></span><span className="consolidation-label-kind">CONSOLIDACIÓN</span></header>
        <Code128Barcode value={label.consolidationCode} label={`Código de barras ${label.consolidationCode}`} />
        <div className="consolidation-label-code">{label.consolidationCode}</div>
        <div className="consolidation-label-info"><div><small>CLIENTE</small><b>{label.customerName}</b></div><div><small>CASILLERO</small><b>{label.lockerCode}</b></div><div><small>ENVÍO</small><b>{label.shipmentCode} · {label.method === "AIR" ? "AÉREO" : "MARÍTIMO"}</b></div><div><small>CONTENIDO</small><b>{label.packageCount} paquetes</b></div></div>
        {label.batchCode ? <footer>Lote {label.batchCode} · Honduras</footer> : <footer>Escanear en recepción Honduras</footer>}
      </article>
    </> : null}
  </section>;
}
