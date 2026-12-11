"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import {
  Receipt,
  Download,
  Eye,
  Filter,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ShoppingCart,
  AlertCircle,
} from "lucide-react";

export interface SaleListItem {
  id: string;
  saleNumber: string;
  channel: string;
  status: string;
  total: number;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  customerId: string | null;
  customerName: string;
  sellerId: string;
  sellerName: string;
  paymentMethod: string;
  itemCount: number;
  voidReason: string | null;
  voidedAt: string | null;
  createdAt: string;
}

interface SalesHistoryClientProps {
  initialSales: SaleListItem[];
  initialTotal: number;
  sellers: { id: string; name: string }[];
  role: string;
  canVoid: boolean;
  company: {
    id: string;
    name: string;
    currency: string;
    primaryColor: string;
  };
}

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

const CHANNEL_LABELS: Record<string, string> = {
  POS: "POS",
  QUOTE: "Cotización",
  ONLINE: "Online",
};

const METHOD_LABELS: Record<string, string> = {
  CASH: "Efectivo",
  CARD: "Tarjeta",
  TRANSFER: "Transferencia",
  STRIPE: "Stripe",
};

export function SalesHistoryClient({
  initialSales,
  initialTotal,
  sellers,
  role,
  company,
}: SalesHistoryClientProps) {
  const [sales, setSales] = useState<SaleListItem[]>(initialSales);
  const [total, setTotal] = useState<number>(initialTotal);
  const [page, setPage] = useState<number>(1);
  const pageSize = 20;

  const [dateFilter, setDateFilter] = useState<string>("");
  const [sellerFilter, setSellerFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [channelFilter, setChannelFilter] = useState<string>("ALL");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSales = useCallback(
    async (opts: {
      date: string;
      sellerId: string;
      status: string;
      channel: string;
      method: string;
      page: number;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (opts.date) qs.set("date", opts.date);
        if (opts.sellerId && opts.sellerId !== "ALL") qs.set("sellerId", opts.sellerId);
        if (opts.status && opts.status !== "ALL") qs.set("status", opts.status);
        if (opts.channel && opts.channel !== "ALL") qs.set("channel", opts.channel);
        if (opts.method && opts.method !== "ALL") qs.set("method", opts.method);
        qs.set("page", String(opts.page));
        qs.set("pageSize", String(pageSize));

        const res = await fetch(`/api/v1/sales?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Error al consultar ventas");
        }
        setSales(data.sales || []);
        setTotal(data.pagination?.total ?? 0);
        setPage(data.pagination?.page ?? opts.page);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Error de conexión");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handleDateChange = (val: string) => {
    setDateFilter(val);
    void fetchSales({
      date: val,
      sellerId: sellerFilter,
      status: statusFilter,
      channel: channelFilter,
      method: methodFilter,
      page: 1,
    });
  };

  const handleSellerChange = (val: string) => {
    setSellerFilter(val);
    void fetchSales({
      date: dateFilter,
      sellerId: val,
      status: statusFilter,
      channel: channelFilter,
      method: methodFilter,
      page: 1,
    });
  };

  const handleStatusChange = (val: string) => {
    setStatusFilter(val);
    void fetchSales({
      date: dateFilter,
      sellerId: sellerFilter,
      status: val,
      channel: channelFilter,
      method: methodFilter,
      page: 1,
    });
  };

  const handleChannelChange = (val: string) => {
    setChannelFilter(val);
    void fetchSales({
      date: dateFilter,
      sellerId: sellerFilter,
      status: statusFilter,
      channel: val,
      method: methodFilter,
      page: 1,
    });
  };

  const handleMethodChange = (val: string) => {
    setMethodFilter(val);
    void fetchSales({
      date: dateFilter,
      sellerId: sellerFilter,
      status: statusFilter,
      channel: channelFilter,
      method: val,
      page: 1,
    });
  };

  const handleResetFilters = () => {
    setDateFilter("");
    setSellerFilter("ALL");
    setStatusFilter("ALL");
    setChannelFilter("ALL");
    setMethodFilter("ALL");
    void fetchSales({
      date: "",
      sellerId: "ALL",
      status: "ALL",
      channel: "ALL",
      method: "ALL",
      page: 1,
    });
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const confirmedTotalVisible = sales
    .filter((s) => s.status === "CONFIRMED")
    .reduce((acc, s) => acc + s.total, 0);

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Receipt className="w-7 h-7" style={{ color: company.primaryColor }} />
            Historial de Ventas
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {role === "SELLER"
              ? `Mostrando únicamente sus operaciones registradas en ${company.name}.`
              : `Consulta, filtros, tickets PDF y gestión de anulaciones de ${company.name}.`}
          </p>
        </div>

        <Link
          href="/app/pos"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-xs transition hover:opacity-95"
          style={{ backgroundColor: company.primaryColor }}
        >
          <ShoppingCart className="w-4 h-4" />
          Ir al Punto de Venta
        </Link>
      </div>

      {/* Barra de filtros */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5" />
            Filtros de búsqueda
          </span>
          {(dateFilter ||
            sellerFilter !== "ALL" ||
            statusFilter !== "ALL" ||
            channelFilter !== "ALL" ||
            methodFilter !== "ALL") && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar filtros
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Fecha</label>
            <input
              type="date"
              data-testid="sales-filter-date"
              value={dateFilter}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Vendedor</label>
            <select
              data-testid="sales-filter-seller"
              value={role === "SELLER" ? sellers[0]?.id ?? "ALL" : sellerFilter}
              disabled={role === "SELLER"}
              onChange={(e) => handleSellerChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {role !== "SELLER" && <option value="ALL">Todos los vendedores</option>}
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Estado</label>
            <select
              data-testid="sales-filter-status"
              value={statusFilter}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Todos los estados</option>
              <option value="CONFIRMED">Confirmadas</option>
              <option value="VOIDED">Anuladas</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Canal</label>
            <select
              data-testid="sales-filter-channel"
              value={channelFilter}
              onChange={(e) => handleChannelChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Todos los canales</option>
              <option value="POS">POS</option>
              <option value="QUOTE">Cotización</option>
              <option value="ONLINE">Online</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Método de pago</label>
            <select
              data-testid="sales-filter-method"
              value={methodFilter}
              onChange={(e) => handleMethodChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Todos los métodos</option>
              <option value="CASH">Efectivo</option>
              <option value="CARD">Tarjeta</option>
              <option value="TRANSFER">Transferencia</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Resumen rápido */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
        <span>
          Mostrando <strong className="text-slate-900">{sales.length}</strong> de{" "}
          <strong className="text-slate-900">{total}</strong> ventas encontradas
        </span>
        <span>
          Subtotal confirmado en página:{" "}
          <strong className="text-slate-900 font-mono">
            {formatMoney(confirmedTotalVisible, company.currency)}
          </strong>
        </span>
      </div>

      {/* Tabla de ventas */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table data-testid="sales-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <th className="py-3.5 px-4">Nº Venta</th>
                <th className="py-3.5 px-4">Fecha y Hora</th>
                <th className="py-3.5 px-4">Cliente</th>
                <th className="py-3.5 px-4">Vendedor</th>
                <th className="py-3.5 px-4">Canal / Pago</th>
                <th className="py-3.5 px-4 text-center">Estado</th>
                <th className="py-3.5 px-4 text-right">Total</th>
                <th className="py-3.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500 text-sm">
                    Consultando historial de ventas...
                  </td>
                </tr>
              ) : sales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      No se encontraron ventas con los filtros seleccionados.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Ajuste los criterios de búsqueda o registre una nueva venta en el Punto de Venta.
                    </p>
                  </td>
                </tr>
              ) : (
                sales.map((sale) => (
                  <tr
                    key={sale.id}
                    data-testid={`sales-row-${sale.saleNumber}`}
                    className="hover:bg-slate-50/70 transition"
                  >
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-xs whitespace-nowrap">
                      <Link
                        href={`/app/ventas/${sale.id}`}
                        className="hover:underline"
                        style={{ color: company.primaryColor }}
                      >
                        {sale.saleNumber}
                      </Link>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {new Date(sale.createdAt).toLocaleString("es-ES")}
                    </td>
                    <td className="py-3.5 px-4 text-sm font-medium text-slate-800">
                      {sale.customerId ? (
                        <Link
                          href={`/app/clientes/${sale.customerId}`}
                          className="hover:underline text-slate-900"
                        >
                          {sale.customerName}
                        </Link>
                      ) : (
                        <span className="text-slate-500">Consumidor final</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {sale.sellerName}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      <span className="font-semibold text-slate-800">
                        {CHANNEL_LABELS[sale.channel] || sale.channel}
                      </span>{" "}
                      · {METHOD_LABELS[sale.paymentMethod] || sale.paymentMethod}
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          sale.status === "CONFIRMED"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-rose-50 text-rose-700 border border-rose-200"
                        }`}
                      >
                        {sale.status === "CONFIRMED" ? "Confirmada" : "Anulada"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      <span className={sale.status === "VOIDED" ? "line-through text-slate-400" : ""}>
                        {formatMoney(sale.total, company.currency)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/app/ventas/${sale.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Detalle
                        </Link>
                        <a
                          href={`/api/v1/sales/${sale.id}/ticket`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition"
                          title="Descargar ticket PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
            <span>
              Página <strong>{page}</strong> de <strong>{totalPages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() =>
                  void fetchSales({
                    date: dateFilter,
                    sellerId: sellerFilter,
                    status: statusFilter,
                    channel: channelFilter,
                    method: methodFilter,
                    page: page - 1,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() =>
                  void fetchSales({
                    date: dateFilter,
                    sellerId: sellerFilter,
                    status: statusFilter,
                    channel: channelFilter,
                    method: methodFilter,
                    page: page + 1,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
