"use client";

import { FormEvent, useState } from "react";
import { AlertTriangle, Box, CalendarClock, PackageSearch, Plane, Search, Ship, UserRound } from "lucide-react";

type Customer = { publicId: string; fullName: string; email: string; phone: string | null; lockerCode: string };
type Package = { code: string; tracking: string | null; receivedAt: string; daysInWarehouse: number; weightKg: string | null; lengthCm: string | null; widthCm: string | null; heightCm: string | null };

const dateLabel = (value: string) => new Intl.DateTimeFormat("es-HN", { dateStyle: "medium" }).format(new Date(value.replace(" ", "T")));

export default function ManualDispatchRequestClient() {
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [packages, setPackages] = useState<Package[]>([]);
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [method, setMethod] = useState<"AIR" | "SEA">("AIR");
  const [reason, setReason] = useState<"CUSTOMER_CALLED" | "WAREHOUSE_AGING">("CUSTOMER_CALLED");
  const [consolidate, setConsolidate] = useState(false);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function searchCustomers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setMessage(""); setCustomer(null); setPackages([]); setSelectedCodes([]); setCustomers([]);
    const term = query.trim();
    if (term.length < 2) { setError("Escribe al menos 2 caracteres para buscar un cliente."); return; }
    setLoadingCustomers(true);
    try {
      const response = await fetch(`/api/operation/dispatch-requests/manual?q=${encodeURIComponent(term)}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudo buscar el cliente.");
      setCustomers(body.customers || []);
      if (!body.customers?.length) setMessage("No encontramos un cliente activo con esos datos.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo buscar el cliente."); }
    finally { setLoadingCustomers(false); }
  }

  async function selectCustomer(item: Customer) {
    setCustomer(item); setCustomers([]); setPackages([]); setSelectedCodes([]); setError(""); setMessage(""); setLoadingPackages(true);
    try {
      const response = await fetch(`/api/operation/dispatch-requests/manual?customerPublicId=${encodeURIComponent(item.publicId)}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudieron cargar sus paquetes.");
      setCustomer(body.customer);
      setPackages(body.packages || []);
      if (!body.packages?.length) setMessage("Este cliente no tiene paquetes disponibles en Miami para solicitar despacho.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar sus paquetes."); }
    finally { setLoadingPackages(false); }
  }

  function togglePackage(code: string) {
    setSelectedCodes((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]);
  }

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customer || !selectedCodes.length) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/operation/dispatch-requests/manual", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerPublicId: customer.publicId, packageCodes: selectedCodes, method, consolidate, reason }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudo registrar la solicitud.");
      setSelectedCodes([]);
      const methodLabel = method === "AIR" ? "aéreo" : "marítimo";
      const successMessage = `Solicitud ${body.shipmentCode} registrada para ${body.packageCount} paquete${body.packageCount === 1 ? "" : "s"} (${methodLabel}). Ya aparece en Despachos para incluirla en un lote.`;
      await selectCustomer(customer);
      setMessage(successMessage);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo registrar la solicitud."); }
    finally { setSaving(false); }
  }

  const selectedPackages = packages.filter((item) => selectedCodes.includes(item.code));
  const invalidAgingSelection = reason === "WAREHOUSE_AGING" && selectedPackages.some((item) => item.daysInWarehouse <= 30);

  return <section className="manual-dispatch-page">
    <header className="operations-header">
      <p className="eyebrow">Atención al cliente · Operaciones</p>
      <div className="inventory-heading"><div><h1>Solicitud manual de despacho</h1><p>Registra el envío cuando el cliente lo solicita por teléfono o cuando operaciones revisa paquetes con más de 30 días en Miami.</p></div></div>
    </header>

    <aside className="manual-dispatch-guidance"><AlertTriangle size={18} /><span>Los paquetes con más de 30 días se destacan para revisión. Esta pantalla crea una solicitud para el siguiente lote; el empleado debe seleccionar el transporte y confirmar la gestión. No despacha la carga automáticamente.</span></aside>

    {error ? <p className="profile-error" role="alert">{error}</p> : null}
    {message ? <p className="profile-success" role="status">{message}</p> : null}

    <form className="manual-dispatch-panel" onSubmit={searchCustomers}>
      <div className="manual-dispatch-panel-heading"><UserRound size={20} /><div><h2>Buscar al cliente</h2><p>Busca por nombre, correo, teléfono o número de casillero.</p></div></div>
      <div className="manual-dispatch-search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={100} placeholder="Nombre, correo, teléfono o KG-…" aria-label="Buscar cliente" /><button className="customer-search-submit" disabled={loadingCustomers}>{loadingCustomers ? "Buscando…" : "Buscar"}</button></div>
      {customers.length ? <div className="manual-dispatch-customer-list">{customers.map((item) => <button type="button" className="manual-dispatch-customer" key={item.publicId} onClick={() => void selectCustomer(item)}><i><UserRound size={18} /></i><span><b>{item.fullName}</b><small>{item.email} · {item.phone || "Sin teléfono"}</small></span><strong>{item.lockerCode}</strong></button>)}</div> : null}
    </form>

    {customer ? <form className="manual-dispatch-panel" onSubmit={createRequest}>
      <div className="manual-dispatch-panel-heading"><PackageSearch size={20} /><div><h2>Paquetes disponibles en Miami</h2><p>{customer.fullName} · Casillero {customer.lockerCode} · {customer.email}</p></div></div>
      {loadingPackages ? <div className="inventory-state">Cargando paquetes disponibles…</div> : null}
      {!loadingPackages && packages.length ? <div className="manual-dispatch-package-list">{packages.map((item) => {
        const checked = selectedCodes.includes(item.code);
        const overdue = item.daysInWarehouse > 30;
        return <label className={`dispatch-package-option${checked ? " selected" : ""}`} key={item.code}>
          <input type="checkbox" checked={checked} onChange={() => togglePackage(item.code)} />
          <Box size={19} />
          <span><b>{item.code}</b><small>Tracking: {item.tracking || "No registrado"} · Recibido {dateLabel(item.receivedAt)}</small><small>{item.weightKg ? `${Number(item.weightKg).toFixed(3)} kg` : "Peso pendiente"}{item.lengthCm && item.widthCm && item.heightCm ? ` · ${item.lengthCm} × ${item.widthCm} × ${item.heightCm} cm` : " · Dimensiones pendientes"}</small></span>
          <em className={overdue ? "overdue" : "age"}><CalendarClock size={14} />{item.daysInWarehouse} días{overdue ? " · Revisar" : ""}</em>
        </label>;
      })}</div> : null}
      {!loadingPackages && packages.length ? <>
        <fieldset className="manual-dispatch-reason"><legend>Motivo de la solicitud</legend>
          <label><input type="radio" checked={reason === "CUSTOMER_CALLED"} onChange={() => setReason("CUSTOMER_CALLED")} />El cliente la solicitó por teléfono</label>
          <label><input type="radio" checked={reason === "WAREHOUSE_AGING"} onChange={() => setReason("WAREHOUSE_AGING")} />Revisión por más de 30 días en bodega</label>
        </fieldset>
        {reason === "WAREHOUSE_AGING" ? <p className="manual-dispatch-hint"><CalendarClock size={15} />Para este motivo solo puedes seleccionar paquetes con más de 30 días en Miami.</p> : null}
        <fieldset className="manual-dispatch-method"><legend>Transporte solicitado</legend>
          <label className={method === "AIR" ? "selected" : ""}><input type="radio" name="method" checked={method === "AIR"} onChange={() => setMethod("AIR")} /><Plane size={19} /><span><b>Aéreo</b><small>Se agregará a la cola del siguiente envío aéreo.</small></span></label>
          <label className={method === "SEA" ? "selected" : ""}><input type="radio" name="method" checked={method === "SEA"} onChange={() => setMethod("SEA")} /><Ship size={19} /><span><b>Marítimo</b><small>Se agregará a la cola del siguiente envío marítimo.</small></span></label>
        </fieldset>
        <label className="manual-dispatch-consolidate"><input type="checkbox" checked={consolidate} onChange={(event) => setConsolidate(event.target.checked)} /><span><b>Solicitar consolidación</b><small>La caja llevará un identificador propio y agrupará los paquetes seleccionados.</small></span></label>
        {invalidAgingSelection ? <p className="manual-dispatch-hint error"><AlertTriangle size={15} />Quita los paquetes que aún no superan 30 días o cambia el motivo.</p> : null}
        <button className="form-button" disabled={saving || !selectedCodes.length || invalidAgingSelection}>{saving ? "Registrando solicitud…" : `Registrar solicitud para ${selectedCodes.length || "los paquetes seleccionados"}`}</button>
      </> : null}
    </form> : null}
  </section>;
}
