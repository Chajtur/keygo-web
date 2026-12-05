"use client";

import { useCallback, useEffect, useState } from "react";
import { Banknote, PackageCheck, RefreshCw } from "lucide-react";

type PackageItem = { code: string; tracking: string | null; description: string | null; weightKg: string | null; lengthCm: string | null; widthCm: string | null; heightCm: string | null };
type Shipment = { publicId: string; code: string; method: string; customerName: string; lockerCode: string; receivedAt: string; packages: PackageItem[] };
type Amounts = Record<string, string>;

export default function FinalInvoicesClient() {
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [amounts, setAmounts] = useState<Amounts>({});
  const [currencies, setCurrencies] = useState<Record<string, "HNL" | "USD">>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/operation/invoices", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudieron cargar los envíos recibidos.");
      setShipments(body.shipments || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los envíos."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/operation/invoices", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudieron cargar los envíos recibidos."); setShipments(body.shipments || []); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudieron cargar los envíos."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function issue(shipment: Shipment) {
    const missing = shipment.packages.some((pkg) => !Number.isFinite(Number(amounts[pkg.code])) || Number(amounts[pkg.code]) <= 0);
    if (missing) { setError("Ingresa un cargo final positivo para cada paquete del envío."); return; }
    setSaving(shipment.publicId); setError(""); setMessage("");
    try {
      const response = await fetch("/api/operation/invoices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shipmentPublicId: shipment.publicId, currency: currencies[shipment.publicId] || "HNL", packages: shipment.packages.map((pkg) => ({ packageCode: pkg.code, amount: Number(amounts[pkg.code]) })) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudo emitir la factura.");
      setMessage(`Factura ${body.invoiceCode} emitida por ${body.currency} ${Number(body.total).toFixed(2)} para ${shipment.customerName}.`);
      setShipments((current) => current.filter((item) => item.publicId !== shipment.publicId));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo emitir la factura."); }
    finally { setSaving(null); }
  }

  return <section className="invoice-operations-page">
    <header className="operations-header"><p className="eyebrow">Finanzas · Honduras</p><div className="inventory-heading"><div><h1>Facturación final</h1><p>Registra los cargos reales por paquete después de recibir el envío en Honduras.</p></div><button type="button" className="inventory-refresh" onClick={() => void load()} disabled={loading || saving !== null}><RefreshCw size={16} />Actualizar</button></div></header>
    <aside className="manual-dispatch-guidance"><Banknote size={18} /><span>El cargo final se define aquí con las medidas confirmadas. Al emitir la factura, el cliente podrá seleccionar qué paquetes pagar; los demás permanecerán pendientes.</span></aside>
    {error ? <p className="profile-error" role="alert">{error}</p> : null}{message ? <p className="profile-success" role="status">{message}</p> : null}
    {loading ? <div className="inventory-state">Cargando envíos recibidos en Honduras…</div> : null}
    {!loading && !error && shipments.length === 0 ? <div className="inventory-state inventory-empty"><PackageCheck size={22} />No hay envíos recibidos pendientes de facturación.</div> : null}
    {shipments.map((shipment) => <article className="invoice-shipment-card" key={shipment.publicId}>
      <header><div><h2>{shipment.code} · {shipment.method === "AIR" ? "Aéreo" : "Marítimo"}</h2><p>{shipment.customerName} · Casillero {shipment.lockerCode}</p></div><label>Moneda<select value={currencies[shipment.publicId] || "HNL"} onChange={(event) => setCurrencies((current) => ({ ...current, [shipment.publicId]: event.target.value as "HNL" | "USD" }))}><option value="HNL">HNL</option><option value="USD">USD</option></select></label></header>
      <div className="invoice-package-list">{shipment.packages.map((pkg) => <div className="invoice-package-row" key={pkg.code}><span><b>{pkg.code}</b><small>{pkg.description || pkg.tracking || "Paquete"} · {pkg.weightKg ? `${Number(pkg.weightKg).toFixed(3)} kg` : "Peso sin registrar"}{pkg.lengthCm && pkg.widthCm && pkg.heightCm ? ` · ${pkg.lengthCm} × ${pkg.widthCm} × ${pkg.heightCm} cm` : ""}</small></span><label><span>Cargo final</span><input type="number" min="0.01" step="0.01" inputMode="decimal" value={amounts[pkg.code] || ""} onChange={(event) => setAmounts((current) => ({ ...current, [pkg.code]: event.target.value }))} placeholder="0.00" /></label></div>)}</div>
      <button className="form-button" type="button" disabled={saving !== null} onClick={() => void issue(shipment)}>{saving === shipment.publicId ? "Emitiendo factura…" : "Emitir factura final"}</button>
    </article>)}
  </section>;
}
