"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Banknote, Pencil, Plus, RefreshCw, X } from "lucide-react";

type PaymentMethod = { code: string; name: string; accountReference: string | null; instructions: string | null; active: boolean };
const blank = { code: "", name: "", accountReference: "", instructions: "" };

export default function PaymentMethodsClient() {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/operation/payment-methods", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudieron cargar los métodos.");
      setMethods(body.methods || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los métodos."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/operation/payment-methods", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudieron cargar los métodos."); setMethods(body.methods || []); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudieron cargar los métodos."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  function startEdit(method: PaymentMethod) {
    setEditing(method.code); setForm({ code: method.code, name: method.name, accountReference: method.accountReference || "", instructions: method.instructions || "" }); setError(""); setMessage("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch(editing ? `/api/operation/payment-methods/${encodeURIComponent(editing)}` : "/api/operation/payment-methods", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, active: true }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No se pudo guardar el método.");
      setForm(blank); setEditing(""); setMessage(editing ? "Método actualizado." : "Método de pago agregado al portal cliente."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el método."); }
    finally { setSaving(false); }
  }

  async function toggle(method: PaymentMethod) {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/operation/payment-methods/${encodeURIComponent(method.code)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...method, active: !method.active }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "No se pudo cambiar el estado.");
      setMessage(`${method.name}: ${!method.active ? "activo" : "inactivo"}.`); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el estado."); }
    finally { setSaving(false); }
  }

  return <section className="payment-methods-page">
    <header className="operations-header"><p className="eyebrow">Finanzas · Configuración</p><div className="inventory-heading"><div><h1>Métodos de pago</h1><p>Configura las cuentas e instrucciones que verá el cliente al reportar un pago.</p></div><button className="inventory-refresh" type="button" onClick={() => void load()} disabled={loading || saving}><RefreshCw size={16} />Actualizar</button></div></header>
    {error ? <p className="profile-error" role="alert">{error}</p> : null}{message ? <p className="profile-success" role="status">{message}</p> : null}
    <form className="staff-form payment-method-form" onSubmit={submit}><div className="staff-form-heading"><h2>{editing ? `Editar ${editing}` : "Agregar método"}</h2>{editing ? <button className="staff-icon-button" type="button" onClick={() => { setEditing(""); setForm(blank); }} aria-label="Cancelar edición"><X size={17} /></button> : null}</div><div className="staff-fields">
      <label>Código interno<input required minLength={2} maxLength={40} disabled={Boolean(editing)} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} placeholder="TRANSFERENCIA" /></label>
      <label>Nombre visible<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Transferencia bancaria" /></label>
      <label>Cuenta o referencia<input maxLength={255} value={form.accountReference} onChange={(event) => setForm({ ...form, accountReference: event.target.value })} placeholder="Banco, cuenta o billetera" /></label>
      <label>Instrucciones<textarea maxLength={2000} rows={3} value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} placeholder="Datos que el cliente debe usar para hacer el pago" /></label>
    </div><button className="form-button" disabled={saving}>{saving ? "Guardando…" : editing ? "Guardar cambios" : <><Plus size={17} /> Agregar método</>}</button></form>
    <section className="staff-list"><div className="staff-list-heading"><h2>Métodos configurados</h2><span>{methods.length} métodos</span></div>{loading ? <div className="inventory-state">Cargando…</div> : methods.length ? methods.map((method) => <article className="payment-method-row" key={method.code}><i><Banknote size={19} /></i><div><b>{method.name}</b><small>{method.accountReference || "Sin cuenta/referencia"}</small>{method.instructions ? <small>{method.instructions}</small> : null}<em className={method.active ? "active" : ""}>{method.active ? "Visible al cliente" : "Desactivado"}</em></div><div className="payment-method-actions"><button className="staff-icon-button" type="button" onClick={() => startEdit(method)} disabled={saving} aria-label={`Editar ${method.name}`}><Pencil size={16} /></button><button className={`payment-method-toggle${method.active ? " active" : ""}`} type="button" onClick={() => void toggle(method)} disabled={saving}>{method.active ? "Desactivar" : "Activar"}</button></div></article>) : <p className="staff-empty">No hay métodos de pago configurados. El portal del cliente no podrá enviar comprobantes hasta agregar uno.</p>}</section>
  </section>;
}
