"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  Search,
  Edit3,
  Power,
  Eye,
  Mail,
  Phone,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

export interface CustomerItem {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  taxId: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
}

interface CustomersClientProps {
  initialCustomers: CustomerItem[];
  initialTotal: number;
  company: {
    id: string;
    name: string;
    currency: string;
    primaryColor: string;
  };
}

function getReadableTextColor(hex: string): string {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = parseInt(full.substring(0, 2), 16) || 37;
  const g = parseInt(full.substring(2, 4), 16) || 99;
  const b = parseInt(full.substring(4, 6), 16) || 235;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65 ? "#0f172a" : "#ffffff";
}

export function CustomersClient({
  initialCustomers,
  initialTotal,
  company,
}: CustomersClientProps) {
  const brandText = getReadableTextColor(company.primaryColor || "#2563eb");

  const [customers, setCustomers] = useState<CustomerItem[]>(initialCustomers);
  const [total, setTotal] = useState<number>(initialTotal);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(Math.max(1, Math.ceil(initialTotal / 20)));
  const [loadingList, setLoadingList] = useState<boolean>(false);

  // Filtros
  const [search, setSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);

  // Feedback
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modal crear/editar
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerItem | null>(null);
  const [formName, setFormName] = useState<string>("");
  const [formEmail, setFormEmail] = useState<string>("");
  const [formPhone, setFormPhone] = useState<string>("");
  const [formTaxId, setFormTaxId] = useState<string>("");
  const [formAddress, setFormAddress] = useState<string>("");
  const [formNotes, setFormNotes] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<boolean>(false);

  const showSuccess = (msg: string) => {
    setSuccessMessage(msg);
    setErrorMessage(null);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  const showError = (msg: string) => {
    setErrorMessage(msg);
    setSuccessMessage(null);
  };

  const fetchCustomers = useCallback(
    async (opts?: { page?: number; search?: string; status?: string }) => {
      setLoadingList(true);
      try {
        const params = new URLSearchParams();
        const qSearch = opts?.search ?? search;
        const qStatus = opts?.status ?? statusFilter;
        const qPage = opts?.page ?? page;

        if (qSearch.trim()) params.set("search", qSearch.trim());
        params.set("status", qStatus);
        params.set("page", String(qPage));
        params.set("pageSize", "20");

        const res = await fetch(`/api/v1/customers?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al consultar clientes");

        setCustomers(data.customers || []);
        setTotal(data.pagination?.total ?? 0);
        setTotalPages(data.pagination?.totalPages ?? 1);
      } catch (err: unknown) {
        showError(err instanceof Error ? err.message : "No se pudieron cargar los clientes");
      } finally {
        setLoadingList(false);
      }
    },
    [search, statusFilter, page]
  );

  useEffect(() => {
    if (!hasInteracted) return;
    const timer = setTimeout(() => {
      fetchCustomers({ page });
    }, 180);
    return () => clearTimeout(timer);
  }, [search, statusFilter, page, hasInteracted, fetchCustomers]);

  const openNewModal = () => {
    setEditingCustomer(null);
    setFormName("");
    setFormEmail("");
    setFormPhone("");
    setFormTaxId("");
    setFormAddress("");
    setFormNotes("");
    setFieldErrors({});
    setIsModalOpen(true);
  };

  const openEditModal = (cust: CustomerItem) => {
    setEditingCustomer(cust);
    setFormName(cust.name);
    setFormEmail(cust.email || "");
    setFormPhone(cust.phone || "");
    setFormTaxId(cust.taxId || "");
    setFormAddress(cust.address || "");
    setFormNotes(cust.notes || "");
    setFieldErrors({});
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    const errors: Record<string, string> = {};
    if (formName.trim().length < 2) {
      errors.name = "El nombre del cliente es obligatorio (mínimo 2 caracteres)";
    }
    if (formEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formEmail.trim())) {
      errors.email = "Ingrese un correo electrónico válido";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: formName.trim(),
        email: formEmail.trim() || null,
        phone: formPhone.trim() || null,
        taxId: formTaxId.trim() || null,
        address: formAddress.trim() || null,
        notes: formNotes.trim() || null,
      };

      const url = editingCustomer ? `/api/v1/customers/${editingCustomer.id}` : "/api/v1/customers";
      const method = editingCustomer ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        else setFieldErrors({ general: data.error || "No fue posible guardar el cliente" });
        return;
      }

      setIsModalOpen(false);
      showSuccess(
        editingCustomer
          ? `Cliente "${data.customer.name}" actualizado`
          : `Cliente "${data.customer.name}" registrado exitosamente`
      );
      setPage(1);
      await fetchCustomers({ page: 1 });
    } catch {
      setFieldErrors({ general: "Error de conexión al guardar" });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (cust: CustomerItem) => {
    try {
      if (cust.isActive) {
        const res = await fetch(`/api/v1/customers/${cust.id}`, { method: "DELETE" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al desactivar cliente");
        showSuccess(`Cliente "${cust.name}" desactivado (historial conservado)`);
      } else {
        const res = await fetch(`/api/v1/customers/${cust.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: true }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al reactivar cliente");
        showSuccess(`Cliente "${cust.name}" reactivado`);
      }
      await fetchCustomers();
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Error al actualizar estado");
    }
  };

  return (
    <div className="space-y-6">
      {successMessage && (
        <div
          data-testid="toast-success"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl font-medium text-sm"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          data-testid="toast-error"
          className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm font-medium"
        >
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span className="flex-1">{errorMessage}</span>
          <button onClick={() => setErrorMessage(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shadow-xs"
              style={{ backgroundColor: company.primaryColor, color: brandText }}
            >
              <Users className="w-5 h-5" />
            </span>
            Directorio de Clientes
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gestiona clientes, datos de contacto y consulta su historial comercial en{" "}
            <span className="font-semibold text-slate-800">{company.name}</span>.
          </p>
        </div>

        <button
          type="button"
          data-testid="customers-new-btn"
          onClick={openNewModal}
          style={{ backgroundColor: company.primaryColor, color: brandText }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 shadow-xs transition"
        >
          <UserPlus className="w-4 h-4" />
          Nuevo Cliente
        </button>
      </div>

      {/* Búsqueda y filtros */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            data-testid="customers-search-input"
            value={search}
            onChange={(e) => {
              setHasInteracted(true);
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre, correo, teléfono o documento..."
            className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>

        <select
          data-testid="customers-filter-status"
          value={statusFilter}
          onChange={(e) => {
            setHasInteracted(true);
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="active">Clientes Activos</option>
          <option value="inactive">Clientes Inactivos</option>
          <option value="all">Todos</option>
        </select>
      </div>

      {/* Tabla de clientes */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            {loadingList
              ? "Buscando..."
              : `${total} ${total === 1 ? "cliente encontrado" : "clientes encontrados"}`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table data-testid="customers-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-3">Cliente</th>
                <th className="py-3 px-3">Contacto</th>
                <th className="py-3 px-3 hidden xl:table-cell">Documento</th>
                <th className="py-3 px-3 text-center">Estado</th>
                <th className="py-3 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="font-medium text-slate-700">
                      No se encontraron clientes para los criterios seleccionados.
                    </p>
                    <button
                      type="button"
                      onClick={openNewModal}
                      className="mt-3 text-xs font-semibold text-blue-600 hover:underline"
                    >
                      + Registrar el primer cliente
                    </button>
                  </td>
                </tr>
              ) : (
                customers.map((cust) => (
                  <tr
                    key={cust.id}
                    data-testid={`customer-row-${cust.id}`}
                    className={`hover:bg-slate-50/70 transition ${
                      !cust.isActive ? "opacity-60 bg-slate-50/40" : ""
                    }`}
                  >
                    <td className="py-3 px-3">
                      <Link
                        href={`/app/clientes/${cust.id}`}
                        className="font-semibold text-slate-900 hover:text-blue-600 transition block"
                      >
                        {cust.name}
                      </Link>
                      {cust.address && (
                        <span className="text-xs text-slate-500 truncate max-w-[200px] block">
                          {cust.address}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 space-y-0.5">
                      {cust.email && (
                        <div className="inline-flex items-center gap-1.5 font-mono">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{cust.email}</span>
                        </div>
                      )}
                      {cust.phone && (
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{cust.phone}</span>
                        </div>
                      )}
                      {!cust.email && !cust.phone && <span className="text-slate-400">—</span>}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap hidden xl:table-cell">
                      {cust.taxId || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          cust.isActive
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {cust.isActive ? "Activo" : "Inactivo"}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/app/clientes/${cust.id}`}
                          data-testid={`customer-view-btn-${cust.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Ficha
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(cust)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-600 transition"
                          title="Editar"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          data-testid="customer-deactivate-btn"
                          onClick={() => handleToggleStatus(cust)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                            cust.isActive
                              ? "text-rose-600 hover:bg-rose-50 border border-rose-200"
                              : "text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          {cust.isActive ? "Desactivar" : "Activar"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Página {page} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  setHasInteracted(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  setHasInteracted(true);
                  setPage((p) => Math.min(totalPages, p + 1));
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Creación / Edición de Cliente */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
              <h2 className="text-lg font-bold text-slate-900">
                {editingCustomer ? "Editar Cliente" : "Registrar Nuevo Cliente"}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {fieldErrors.general && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{fieldErrors.general}</span>
              </div>
            )}

            <form onSubmit={handleSave} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Nombre completo / Razón social *
                </label>
                <input
                  type="text"
                  data-testid="customer-name-input"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ej. María Fernanda López"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {fieldErrors.name && (
                  <p data-testid="customer-field-error-name" className="text-xs text-rose-600 mt-1 font-medium">
                    {fieldErrors.name}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    data-testid="customer-email-input"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="cliente@correo.com"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {fieldErrors.email && (
                    <p data-testid="customer-field-error-email" className="text-xs text-rose-600 mt-1 font-medium">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    data-testid="customer-phone-input"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+57 300 123 4567"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Documento / NIT / RFC
                  </label>
                  <input
                    type="text"
                    data-testid="customer-taxid-input"
                    value={formTaxId}
                    onChange={(e) => setFormTaxId(e.target.value)}
                    placeholder="Ej. 900123456-1"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Dirección
                  </label>
                  <input
                    type="text"
                    data-testid="customer-address-input"
                    value={formAddress}
                    onChange={(e) => setFormAddress(e.target.value)}
                    placeholder="Calle 45 # 12-30"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Notas comerciales
                </label>
                <textarea
                  rows={2}
                  data-testid="customer-notes-input"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Preferencias de entrega, método de pago habitual, observaciones..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="customer-save-btn"
                  disabled={saving}
                  style={{ backgroundColor: company.primaryColor, color: brandText }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingCustomer ? "Guardar Cambios" : "Guardar Cliente"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
