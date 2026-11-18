"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Mail, PackageSearch, RefreshCw, Search, UserRound } from "lucide-react";

type Customer = {
  publicId: string;
  fullName: string;
  email: string;
  phone: string | null;
  lockerCode: string;
  lockerStatus: string;
  accountStatus: string;
  emailVerified: boolean;
  registeredAt: string;
  packageCount: number;
};
type CustomerPayload = { customers: Customer[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };

const dateLabel = (value: string) => new Date(value.replace(" ", "T")).toLocaleDateString("es-HN", { day: "numeric", month: "short", year: "numeric" });
const accountLabel = (status: string) => status === "ACTIVE" ? "Activa" : status === "INACTIVE" ? "Inactiva" : status;

export default function CustomersDirectoryClient() {
  const [data, setData] = useState<CustomerPayload>({ customers: [], pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 } });
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page) });
    if (search) params.set("q", search);
    fetch(`/api/operation/customers?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "No se pudo cargar el directorio.");
        return payload as CustomerPayload;
      })
      .then((payload) => {
        if (controller.signal.aborted) return;
        setData(payload);
        if (payload.pagination.page !== page) setPage(payload.pagination.page);
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudo cargar el directorio."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, search, reloadKey]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setPage(1);
    setSearch(searchText.trim());
    setReloadKey((value) => value + 1);
  }

  function clearSearch() {
    setLoading(true);
    setError("");
    setSearchText("");
    setSearch("");
    setPage(1);
    setReloadKey((value) => value + 1);
  }

  return <section className="customer-directory-page">
      <header className="operations-header">
      <p className="eyebrow">Administración · Clientes</p>
      <div className="inventory-heading"><div><h1>Clientes y casilleros</h1><p>Consulta las cuentas registradas y su actividad logística.</p></div><button className="inventory-refresh" type="button" onClick={() => { setLoading(true); setError(""); setReloadKey((value) => value + 1); }} disabled={loading}><RefreshCw size={16} />Actualizar</button></div>
    </header>

    <form className="customer-directory-search" onSubmit={submitSearch}>
      <label><Search size={18} /><input value={searchText} onChange={(event) => setSearchText(event.target.value)} maxLength={100} placeholder="Buscar por nombre, correo, teléfono o casillero" aria-label="Buscar clientes" /></label>
      {search ? <button className="customer-clear-search" type="button" onClick={clearSearch}>Limpiar</button> : null}
      <button className="customer-search-submit" type="submit">Buscar</button>
    </form>

    <div className="customer-directory-summary"><b>{data.pagination.total}</b><span>{data.pagination.total === 1 ? "cliente registrado" : "clientes registrados"}{search ? ` · resultados para “${search}”` : ""}</span></div>
    {error ? <div className="inventory-state inventory-error" role="alert">{error}<button type="button" onClick={() => { setLoading(true); setError(""); setReloadKey((value) => value + 1); }}>Reintentar</button></div> : null}
    {loading ? <div className="inventory-state">Cargando clientes…</div> : null}
    {!loading && !error && data.customers.length === 0 ? <div className="inventory-state inventory-empty"><UserRound size={22} /><span>{search ? "No encontramos clientes con esos datos." : "Todavía no hay casilleros registrados."}</span></div> : null}
    {!loading && !error && data.customers.length > 0 ? <>
      <div className="customer-directory-list">
        {data.customers.map((customer) => <Link className="customer-directory-card" href={`/operacion/clientes/${customer.publicId}`} key={customer.publicId}>
          <i><UserRound size={20} /></i>
          <span className="customer-directory-main"><b>{customer.fullName}</b><small><Mail size={13} />{customer.email}</small><small>{customer.phone || "Sin teléfono registrado"}</small></span>
          <span className="customer-directory-locker"><small>Casillero</small><b>{customer.lockerCode}</b><em className={customer.lockerStatus === "ACTIVE" ? "active" : ""}>{customer.lockerStatus === "ACTIVE" ? "Activo" : customer.lockerStatus}</em></span>
          <span className="customer-directory-activity"><small>Paquetes</small><b><PackageSearch size={15} />{customer.packageCount}</b><em>{customer.emailVerified ? "Correo verificado" : "Correo pendiente"}</em></span>
          <span className="customer-directory-date"><small>Registro</small><b>{dateLabel(customer.registeredAt)}</b><em className={customer.accountStatus === "ACTIVE" ? "active" : ""}>{accountLabel(customer.accountStatus)}</em></span>
          <ArrowRight className="customer-directory-arrow" size={18} />
        </Link>)}
      </div>
      {data.pagination.totalPages > 1 ? <nav className="customer-directory-pagination" aria-label="Páginas de clientes"><button type="button" onClick={() => { setLoading(true); setError(""); setPage((value) => Math.max(1, value - 1)); }} disabled={page <= 1 || loading}><ArrowLeft size={16} />Anterior</button><span>Página {data.pagination.page} de {data.pagination.totalPages}</span><button type="button" onClick={() => { setLoading(true); setError(""); setPage((value) => Math.min(data.pagination.totalPages, value + 1)); }} disabled={page >= data.pagination.totalPages || loading}>Siguiente<ArrowRight size={16} /></button></nav> : null}
    </> : null}
  </section>;
}
