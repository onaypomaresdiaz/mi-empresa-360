"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Mail,
  Phone,
  FileText,
  MapPin,
  StickyNote,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  Calendar,
  Receipt,
  FileSpreadsheet,
  Globe,
  Power,
  CheckCircle2,
  AlertCircle,
  Download,
} from "lucide-react";

interface CustomerSaleRow {
  id: string;
  saleNumber: string;
  status: string;
  channel: string;
  total: number;
  paymentMethod: string;
  itemCount: number;
  createdAt: string;
}

interface CustomerQuoteRow {
  id: string;
  quoteNumber: string;
  status: string;
  total: number;
  validUntil: string;
  itemCount: number;
  convertedSaleId: string | null;
  convertedSaleNumber: string | null;
  createdAt: string;
}

const QUOTE_STATUS_BADGES: Record<string, { label: string; className: string }> = {
  DRAFT: { label: "Borrador", className: "bg-slate-100 text-slate-700 border-slate-200" },
  SENT: { label: "Enviada", className: "bg-blue-50 text-blue-700 border-blue-200" },
  ACCEPTED: { label: "Aceptada", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  REJECTED: { label: "Rechazada", className: "bg-rose-50 text-rose-700 border-rose-200" },
  EXPIRED: { label: "Vencida", className: "bg-amber-50 text-amber-800 border-amber-200" },
  CONVERTED: { label: "Convertida", className: "bg-indigo-50 text-indigo-700 border-indigo-200" },
};

interface CustomerOrderRow {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  deliveryType: string;
  total: number;
  createdAt: string;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  RECEIVED: "Recibido",
  CONFIRMED: "Confirmado",
  READY: "Listo",
  COMPLETED: "Completado",
  CANCELLED: "Cancelado",
};

interface CustomerDetailClientProps {
  initialCustomer: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    taxId: string | null;
    address: string | null;
    notes: string | null;
    isActive: boolean;
    createdAt: string;
  };
  metrics: {
    totalSpent: number;
    purchaseCount: number;
    averageTicket: number;
    lastPurchaseAt: string | null;
  };
  salesHistory?: CustomerSaleRow[];
  quotesHistory?: CustomerQuoteRow[];
  ordersHistory?: CustomerOrderRow[];
  company: {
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

export function CustomerDetailClient({
  initialCustomer,
  metrics,
  salesHistory = [],
  quotesHistory = [],
  ordersHistory = [],
  company,
}: CustomerDetailClientProps) {
  const [customer, setCustomer] = useState(initialCustomer);
  const [activeTab, setActiveTab] = useState<"sales" | "quotes" | "orders">("sales");
  const [toggling, setToggling] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleToggleStatus = async () => {
    setToggling(true);
    setError(null);
    try {
      if (customer.isActive) {
        const res = await fetch(`/api/v1/customers/${customer.id}`, { method: "DELETE" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al desactivar cliente");
        setCustomer((prev) => ({ ...prev, isActive: false }));
        setToast("Cliente desactivado (su historial comercial se conserva intacto)");
      } else {
        const res = await fetch(`/api/v1/customers/${customer.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: true }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al reactivar cliente");
        setCustomer((prev) => ({ ...prev, isActive: true }));
        setToast("Cliente reactivado exitosamente");
      }
      setTimeout(() => setToast(null), 5000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión");
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div
          data-testid="toast-success"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl font-medium text-sm"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/app/clientes"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver al Directorio de Clientes
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{customer.name}</h1>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                customer.isActive
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-slate-100 text-slate-600 border border-slate-200"
              }`}
            >
              {customer.isActive ? "Activo" : "Inactivo"}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Cliente de <span className="font-semibold text-slate-700">{company.name}</span> · Registrado el{" "}
            {new Date(customer.createdAt).toLocaleDateString("es-ES")}
          </p>
        </div>

        <button
          type="button"
          data-testid="customer-deactivate-btn"
          disabled={toggling}
          onClick={handleToggleStatus}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition border ${
            customer.isActive
              ? "text-rose-600 border-rose-200 bg-white hover:bg-rose-50"
              : "text-emerald-700 border-emerald-200 bg-white hover:bg-emerald-50"
          }`}
        >
          <Power className="w-4 h-4" />
          {customer.isActive ? "Desactivar Cliente" : "Reactivar Cliente"}
        </button>
      </div>

      {/* Datos de contacto */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="flex items-start gap-3">
          <Mail className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 uppercase">Correo</p>
            <p className="text-sm font-medium text-slate-900 mt-0.5 break-words">
              {customer.email || "No registrado"}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Phone className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">Teléfono</p>
            <p className="text-sm font-medium text-slate-900 mt-0.5">
              {customer.phone || "No registrado"}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <FileText className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">Documento / NIT</p>
            <p className="text-sm font-mono font-medium text-slate-900 mt-0.5">
              {customer.taxId || "No registrado"}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <MapPin className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">Dirección</p>
            <p className="text-sm font-medium text-slate-900 mt-0.5">
              {customer.address || "No registrada"}
            </p>
          </div>
        </div>
        {customer.notes && (
          <div className="md:col-span-2 lg:col-span-4 pt-3 border-t border-slate-100 flex items-start gap-3">
            <StickyNote className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">Notas comerciales</p>
              <p className="text-sm text-slate-700 mt-0.5">{customer.notes}</p>
            </div>
          </div>
        )}
      </div>

      {/* Métricas comerciales consolidadas (CA-08.4) */}
      <div
        data-testid="customer-detail-metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Total Comprado</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <p data-testid="customer-total-spent" className="text-2xl font-extrabold text-slate-900 mt-2">
            {formatMoney(metrics.totalSpent, company.currency)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Nº de Compras</span>
            <ShoppingBag className="w-4 h-4 text-blue-600" />
          </div>
          <p data-testid="customer-purchase-count" className="text-2xl font-extrabold text-slate-900 mt-2">
            {metrics.purchaseCount}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Ticket Promedio</span>
            <TrendingUp className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-2">
            {formatMoney(metrics.averageTicket, company.currency)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Última Compra</span>
            <Calendar className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-base font-bold text-slate-900 mt-3">
            {metrics.lastPurchaseAt
              ? new Date(metrics.lastPurchaseAt).toLocaleDateString("es-ES")
              : "Sin compras aún"}
          </p>
        </div>
      </div>

      {/* Pestañas de Historial Comercial (Ventas · Cotizaciones · Pedidos online) */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 px-4 pt-3 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            data-testid="customer-tab-sales"
            onClick={() => setActiveTab("sales")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition whitespace-nowrap ${
              activeTab === "sales"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Receipt className="w-4 h-4" />
            Ventas ({salesHistory.length})
          </button>

          <button
            type="button"
            data-testid="customer-tab-quotes"
            onClick={() => setActiveTab("quotes")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition whitespace-nowrap ${
              activeTab === "quotes"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Cotizaciones ({quotesHistory.length})
          </button>

          <button
            type="button"
            data-testid="customer-tab-orders"
            onClick={() => setActiveTab("orders")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition whitespace-nowrap ${
              activeTab === "orders"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Globe className="w-4 h-4" />
            Pedidos online ({ordersHistory.length})
          </button>
        </div>

        {activeTab === "sales" && salesHistory.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4">Nº Venta</th>
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Método</th>
                  <th className="py-3 px-4 text-center">Estado</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Ticket</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesHistory.map((sale) => (
                  <tr key={sale.id} data-testid={`customer-sale-row-${sale.saleNumber}`} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 text-xs">
                      <Link
                        href={`/app/ventas/${sale.id}`}
                        className="hover:underline text-blue-700"
                      >
                        {sale.saleNumber}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {new Date(sale.createdAt).toLocaleString("es-ES")}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {sale.paymentMethod === "CASH"
                        ? "Efectivo"
                        : sale.paymentMethod === "CARD"
                        ? "Tarjeta"
                        : sale.paymentMethod === "TRANSFER"
                        ? "Transferencia"
                        : sale.paymentMethod}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                          sale.status === "CONFIRMED"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-rose-50 text-rose-700 border border-rose-200"
                        }`}
                      >
                        {sale.status === "CONFIRMED" ? "Confirmada" : "Anulada"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {formatMoney(sale.total, company.currency)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <a
                        href={`/api/v1/sales/${sale.id}/ticket`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : activeTab === "quotes" && quotesHistory.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4">Nº Cotización</th>
                  <th className="py-3 px-4">Emisión</th>
                  <th className="py-3 px-4">Vigencia</th>
                  <th className="py-3 px-4 text-center">Estado</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Documento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quotesHistory.map((q) => {
                  const badge = QUOTE_STATUS_BADGES[q.status] || QUOTE_STATUS_BADGES.DRAFT;
                  return (
                    <tr
                      key={q.id}
                      data-testid={`customer-quote-row-${q.quoteNumber}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-xs">
                        <Link
                          href={`/app/cotizaciones/${q.id}`}
                          className="text-blue-700 hover:underline"
                        >
                          {q.quoteNumber}
                        </Link>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {new Date(q.createdAt).toLocaleDateString("es-ES")}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {new Date(q.validUntil).toLocaleDateString("es-ES")}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {formatMoney(q.total, company.currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <a
                          href={`/api/v1/quotes/${q.id}/pdf`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : activeTab === "orders" && ordersHistory.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4">Nº Pedido</th>
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Entrega</th>
                  <th className="py-3 px-4 text-center">Estado</th>
                  <th className="py-3 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ordersHistory.map((ord) => (
                  <tr
                    key={ord.id}
                    data-testid={`customer-order-row-${ord.orderNumber}`}
                    className="hover:bg-slate-50/70"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-xs">
                      <Link
                        href={`/app/pedidos/${ord.id}`}
                        className="text-blue-700 hover:underline"
                      >
                        {ord.orderNumber}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {new Date(ord.createdAt).toLocaleString("es-ES")}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {ord.deliveryType === "DELIVERY" ? "Domicilio" : "Recogida en tienda"}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                        {ORDER_STATUS_LABELS[ord.status] || ord.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {formatMoney(ord.total, company.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center" data-testid="customer-history-empty">
            {activeTab === "sales" && (
              <>
                <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">
                  Este cliente aún no registra ventas confirmadas.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Cuando se completen ventas asociadas a {customer.name}, aparecerán aquí con su ticket y método de pago.
                </p>
              </>
            )}
            {activeTab === "quotes" && (
              <>
                <FileSpreadsheet className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">
                  No existen cotizaciones emitidas para este cliente.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Las cotizaciones enviadas y convertidas a venta se reflejarán automáticamente en esta pestaña.
                </p>
              </>
            )}
            {activeTab === "orders" && (
              <>
                <Globe className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">
                  No hay pedidos online asociados a este cliente.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Los pedidos realizados desde el catálogo digital público aparecerán aquí con su estado de entrega.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
