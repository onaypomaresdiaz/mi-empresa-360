"use client";

import { useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileSpreadsheet,
  Plus,
  Download,
  Eye,
  Trash2,
  X,
  AlertCircle,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { calculateCartTotals } from "@/lib/sales-calculator";

interface QuoteRow {
  id: string;
  quoteNumber: string;
  status: string;
  validUntil: string;
  total: number;
  customerId: string;
  customerName: string;
  sellerName: string;
  itemCount: number;
  convertedSaleId: string | null;
  convertedSaleNumber: string | null;
  createdAt: string;
}

interface CustomerOption {
  id: string;
  name: string;
  email: string | null;
}

interface ProductOption {
  id: string;
  name: string;
  sku: string;
  type: string;
  price: number;
  taxRate: number;
  trackStock: boolean;
  currentStock: number;
}

interface DraftLine {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number;
  taxRate: number;
  quantity: number;
  discountPercent: number;
}

interface QuotesClientProps {
  initialQuotes: QuoteRow[];
  initialTotal: number;
  customers: CustomerOption[];
  products: ProductOption[];
  role: string;
  company: {
    id: string;
    name: string;
    currency: string;
    primaryColor: string;
    quoteValidityDays: number;
    maxSellerDiscount: number;
  };
}

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  DRAFT: { label: "Borrador", className: "bg-slate-100 text-slate-700 border-slate-200" },
  SENT: { label: "Enviada", className: "bg-blue-50 text-blue-700 border-blue-200" },
  ACCEPTED: { label: "Aceptada", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  REJECTED: { label: "Rechazada", className: "bg-rose-50 text-rose-700 border-rose-200" },
  EXPIRED: { label: "Vencida", className: "bg-amber-50 text-amber-800 border-amber-200" },
  CONVERTED: { label: "Convertida", className: "bg-indigo-50 text-indigo-700 border-indigo-200" },
};

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("es-ES", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function getDefaultValidUntilStr(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(1, days || 15));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function QuotesClient({
  initialQuotes,
  initialTotal,
  customers,
  products,
  role,
  company,
}: QuotesClientProps) {
  const router = useRouter();
  const [quotes, setQuotes] = useState<QuoteRow[]>(initialQuotes);
  const [total, setTotal] = useState<number>(initialTotal);
  const [page, setPage] = useState<number>(1);
  const pageSize = 20;

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);

  // Modal de creación de cotización
  const [showModal, setShowModal] = useState<boolean>(false);
  const [customerId, setCustomerId] = useState<string>("");
  const [validUntil, setValidUntil] = useState<string>(() =>
    getDefaultValidUntilStr(company.quoteValidityDays)
  );
  const [notes, setNotes] = useState<string>("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const calc = useMemo(
    () =>
      calculateCartTotals({
        lines: lines.map((l) => ({
          productId: l.productId,
          sku: l.sku,
          name: l.name,
          unitPrice: l.unitPrice,
          taxRate: l.taxRate,
          quantity: l.quantity,
          discountType: "PERCENT",
          discountValue: l.discountPercent,
        })),
        globalDiscountType: "PERCENT",
        globalDiscountValue: 0,
      }),
    [lines]
  );

  const fetchQuotes = useCallback(
    async (opts: { status: string; q: string; page: number }) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (opts.status && opts.status !== "ALL") qs.set("status", opts.status);
        if (opts.q.trim()) qs.set("q", opts.q.trim());
        qs.set("page", String(opts.page));
        qs.set("pageSize", String(pageSize));

        const res = await fetch(`/api/v1/quotes?${qs.toString()}`);
        const data = await res.json();
        if (res.ok) {
          setQuotes(data.quotes || []);
          setTotal(data.pagination?.total ?? 0);
          setPage(data.pagination?.page ?? opts.page);
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handleAddProduct = (prodId: string) => {
    if (!prodId) return;
    const prod = productById.get(prodId);
    if (!prod) return;

    setLines((prev) => {
      const existing = prev.find((l) => l.productId === prod.id);
      if (existing) {
        return prev.map((l) =>
          l.productId === prod.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          unitPrice: prod.price,
          taxRate: prod.taxRate,
          quantity: 1,
          discountPercent: 0,
        },
      ];
    });
  };

  const handleOpenNewModal = () => {
    setCustomerId("");
    setValidUntil(getDefaultValidUntilStr(company.quoteValidityDays));
    setNotes("");
    setLines([]);
    setFormError(null);
    setShowModal(true);
  };

  const handleSaveQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!customerId) {
      setFormError("Debe seleccionar un cliente para emitir la cotización.");
      return;
    }
    if (lines.length === 0) {
      setFormError("Debe agregar al menos un producto o servicio.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/v1/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          validUntil,
          notes,
          items: lines.map((l) => ({
            productId: l.productId,
            quantity: l.quantity,
            discountType: "PERCENT",
            discountValue: l.discountPercent,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo guardar la cotización");
      }

      setShowModal(false);
      router.push(`/app/cotizaciones/${data.quote.id}`);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FileSpreadsheet className="w-7 h-7" style={{ color: company.primaryColor }} />
            Cotizaciones Comerciales
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Presupuestos formales en PDF, control de vigencia y conversión atómica en venta para{" "}
            <span className="font-semibold text-slate-800">{company.name}</span>.
          </p>
        </div>

        <button
          type="button"
          data-testid="quotes-new-btn"
          onClick={handleOpenNewModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-xs transition hover:opacity-95"
          style={{ backgroundColor: company.primaryColor }}
        >
          <Plus className="w-4 h-4" />
          Nueva Cotización
        </button>
      </div>

      {/* Filtros */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por número (COT-...) o nombre de cliente..."
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              setSearchQuery(val);
              void fetchQuotes({ status: statusFilter, q: val, page: 1 });
            }}
            className="w-full pl-10 pr-4 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            const val = e.target.value;
            setStatusFilter(val);
            void fetchQuotes({ status: val, q: searchQuery, page: 1 });
          }}
          className="px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="ALL">Todos los estados</option>
          <option value="DRAFT">Borrador</option>
          <option value="SENT">Enviada</option>
          <option value="ACCEPTED">Aceptada</option>
          <option value="CONVERTED">Convertida</option>
          <option value="REJECTED">Rechazada</option>
          <option value="EXPIRED">Vencida</option>
        </select>
      </div>

      {/* Tabla */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table data-testid="quotes-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <th className="py-3.5 px-4">Nº Cotización</th>
                <th className="py-3.5 px-4">Cliente</th>
                <th className="py-3.5 px-4">Emisión</th>
                <th className="py-3.5 px-4">Vigencia</th>
                <th className="py-3.5 px-4 text-center">Estado</th>
                <th className="py-3.5 px-4 text-right">Total</th>
                <th className="py-3.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Cargando cotizaciones...
                  </td>
                </tr>
              ) : quotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <FileSpreadsheet className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      No hay cotizaciones registradas todavía.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Crea tu primera cotización comercial en PDF usando el botón «Nueva Cotización».
                    </p>
                  </td>
                </tr>
              ) : (
                quotes.map((qt) => {
                  const badge = STATUS_BADGES[qt.status] || STATUS_BADGES.DRAFT;
                  return (
                    <tr
                      key={qt.id}
                      data-testid={`quote-row-${qt.quoteNumber}`}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-xs whitespace-nowrap">
                        <Link
                          href={`/app/cotizaciones/${qt.id}`}
                          className="hover:underline"
                          style={{ color: company.primaryColor }}
                        >
                          {qt.quoteNumber}
                        </Link>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-900">
                        <Link href={`/app/clientes/${qt.customerId}`} className="hover:underline">
                          {qt.customerName}
                        </Link>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {new Date(qt.createdAt).toLocaleDateString("es-ES")}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {new Date(qt.validUntil).toLocaleDateString("es-ES")}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatMoney(qt.total, company.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/app/cotizaciones/${qt.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Abrir
                          </Link>
                          <a
                            href={`/api/v1/quotes/${qt.id}/pdf`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
            <span>
              Página <strong>{page}</strong> de <strong>{totalPages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => void fetchQuotes({ status: statusFilter, q: searchQuery, page: page - 1 })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => void fetchQuotes({ status: statusFilter, q: searchQuery, page: page + 1 })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de creación de cotización */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full my-8 overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Nueva Cotización Comercial</h2>
                <p className="text-xs text-slate-500">
                  Se guardará inicialmente en estado Borrador (DRAFT) con numeración correlativa automática.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuote} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {formError && (
                <div
                  data-testid="quote-error"
                  className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2.5 text-sm text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Cliente *
                  </label>
                  <select
                    data-testid="quote-customer-select"
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Seleccione un cliente...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.email ? `(${c.email})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Válida hasta *
                  </label>
                  <input
                    type="date"
                    data-testid="quote-valid-until-input"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Selector de productos/servicios */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Agregar producto o servicio
                </label>
                <select
                  data-testid="quote-add-item-select"
                  value=""
                  onChange={(e) => handleAddProduct(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">+ Seleccione un producto o servicio para añadir...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.sku}] {p.name} — {formatMoney(p.price, company.currency)}
                      {p.type === "PRODUCT" && p.trackStock ? ` (Stock: ${p.currentStock})` : " (Servicio)"}
                    </option>
                  ))}
                </select>
              </div>

              {/* Líneas de cotización */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                      <th className="py-2.5 px-3">Concepto</th>
                      <th className="py-2.5 px-2 w-20 text-center">Cant.</th>
                      <th className="py-2.5 px-2 w-24 text-center">Desc. %</th>
                      <th className="py-2.5 px-3 text-right">Subtotal</th>
                      <th className="py-2.5 px-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lines.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                          Aún no hay productos o servicios añadidos.
                        </td>
                      </tr>
                    ) : (
                      lines.map((line, idx) => {
                        const lineCalc = calc.lines[idx];
                        return (
                          <tr key={line.productId} data-testid={`quote-line-${line.sku}`}>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-900 text-xs">{line.name}</p>
                              <p className="text-[11px] font-mono text-slate-500">
                                {line.sku} · {formatMoney(line.unitPrice, company.currency)} c/u
                              </p>
                            </td>
                            <td className="py-2.5 px-2">
                              <input
                                type="number"
                                min={1}
                                step={1}
                                value={line.quantity}
                                onChange={(e) => {
                                  const qty = Math.max(1, parseInt(e.target.value || "1", 10) || 1);
                                  setLines((prev) =>
                                    prev.map((l) =>
                                      l.productId === line.productId ? { ...l, quantity: qty } : l
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 text-center text-xs border border-slate-300 rounded-lg"
                              />
                            </td>
                            <td className="py-2.5 px-2">
                              <input
                                type="number"
                                data-testid={`quote-line-discount-${line.sku}`}
                                min={0}
                                max={100}
                                step={0.5}
                                value={line.discountPercent}
                                onChange={(e) => {
                                  const val = Math.max(
                                    0,
                                    Math.min(100, parseFloat(e.target.value || "0") || 0)
                                  );
                                  setLines((prev) =>
                                    prev.map((l) =>
                                      l.productId === line.productId
                                        ? { ...l, discountPercent: val }
                                        : l
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 text-center text-xs border border-slate-300 rounded-lg"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-xs text-slate-900">
                              {formatMoney(lineCalc?.netTotal ?? 0, company.currency)}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setLines((prev) =>
                                    prev.filter((l) => l.productId !== line.productId)
                                  )
                                }
                                className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                title="Eliminar línea"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {role === "SELLER" && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Límite de descuento configurado para Vendedor: hasta{" "}
                  <strong>{company.maxSellerDiscount}%</strong>.
                </p>
              )}

              {/* Notas */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Notas y condiciones comerciales
                </label>
                <textarea
                  data-testid="quote-notes-input"
                  rows={3}
                  placeholder="Ej: Entrega en 48 horas, pago contra entrega o transferencia bancaria..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Resumen de totales */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600 space-y-1">
                  <p>
                    Subtotal bruto:{" "}
                    <strong className="font-mono text-slate-800">
                      {formatMoney(calc.subtotal, company.currency)}
                    </strong>
                  </p>
                  <p>
                    Descuentos:{" "}
                    <strong className="font-mono text-rose-600">
                      -{formatMoney(calc.discountTotal, company.currency)}
                    </strong>{" "}
                    · Impuestos incluidos:{" "}
                    <strong className="font-mono text-slate-800">
                      {formatMoney(calc.taxTotal, company.currency)}
                    </strong>
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs font-bold uppercase text-slate-500">Total Cotización</p>
                  <p
                    data-testid="quote-total"
                    className="text-2xl font-extrabold font-mono text-slate-900"
                  >
                    {formatMoney(calc.total, company.currency)}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="quote-save-btn"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white shadow-xs transition hover:opacity-95 disabled:opacity-60"
                  style={{ backgroundColor: company.primaryColor }}
                >
                  {saving ? "Guardando..." : "Guardar Cotización"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
