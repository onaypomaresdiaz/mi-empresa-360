"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  Search,
  Eye,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Lock,
} from "lucide-react";
import { formatDeterministicDateTime, formatDeterministicMoney } from "@/lib/formatters";

interface OrderListRow {
  id: string;
  orderNumber: string;
  trackingToken: string;
  status: string;
  deliveryType: string;
  customerName: string;
  customerPhone: string;
  paymentMode: string;
  paymentStatus: string;
  total: number;
  itemCount: number;
  convertedSaleId: string | null;
  convertedSaleNumber: string | null;
  createdAt: string;
}

interface OrdersListClientProps {
  initialOrders: OrderListRow[];
  initialTotal: number;
  canManage: boolean;
  role: string;
  company: {
    name: string;
    slug: string;
    currency: string;
    primaryColor: string;
  };
}

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  RECEIVED: { label: "Recibido", className: "bg-blue-50 text-blue-700 border-blue-200" },
  CONFIRMED: { label: "Confirmado", className: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  READY: { label: "Listo", className: "bg-amber-50 text-amber-800 border-amber-200" },
  COMPLETED: { label: "Completado", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  CANCELLED: { label: "Cancelado", className: "bg-rose-50 text-rose-700 border-rose-200" },
};

const PAYMENT_BADGES: Record<string, { label: string; className: string }> = {
  PENDING: { label: "Pendiente", className: "bg-slate-100 text-slate-700 border-slate-200" },
  PAID: { label: "Pagado", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  FAILED: { label: "Fallido", className: "bg-rose-50 text-rose-700 border-rose-200" },
  REFUND_REQUIRED: {
    label: "Reembolso req.",
    className: "bg-rose-100 text-rose-900 border-rose-300",
  },
};

function formatMoney(amount: number, currency: string): string {
  return formatDeterministicMoney(amount, currency);
}

export function OrdersListClient({
  initialOrders,
  initialTotal,
  canManage,
  role,
  company,
}: OrdersListClientProps) {
  const [orders, setOrders] = useState<OrderListRow[]>(initialOrders);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);

  const fetchOrders = useCallback(async (opts: { status: string; q: string; page: number }) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (opts.status !== "ALL") qs.set("status", opts.status);
      if (opts.q.trim()) qs.set("q", opts.q.trim());
      qs.set("page", String(opts.page));
      qs.set("pageSize", String(pageSize));
      const res = await fetch(`/api/v1/orders?${qs.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setOrders(data.orders || []);
        setTotal(data.pagination?.total ?? 0);
        setPage(data.pagination?.page ?? opts.page);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <ShoppingBag className="w-7 h-7" style={{ color: company.primaryColor }} />
            Pedidos Online
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gestión de pedidos recibidos desde el catálogo digital público de{" "}
            <span className="font-semibold text-slate-800">{company.name}</span>.
          </p>
        </div>

        <a
          href={`/c/${company.slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-xs transition self-start sm:self-auto"
        >
          <ExternalLink className="w-4 h-4" />
          Abrir Catálogo Público
        </a>
      </div>

      {!canManage && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-2.5 text-xs text-amber-900">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Tu rol actual (<strong>{role}</strong>) dispone de acceso de <strong>solo lectura</strong>{" "}
            para consultar pedidos online y preparar despachos. Los cambios de estado corresponden a Propietario, Administrador o Vendedor.
          </span>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por número (PED-...), cliente o teléfono..."
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              setSearchQuery(val);
              void fetchOrders({ status: statusFilter, q: val, page: 1 });
            }}
            className="w-full pl-10 pr-4 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            const val = e.target.value;
            setStatusFilter(val);
            void fetchOrders({ status: val, q: searchQuery, page: 1 });
          }}
          className="px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="ALL">Todos los estados</option>
          <option value="RECEIVED">Recibidos</option>
          <option value="CONFIRMED">Confirmados</option>
          <option value="READY">Listos</option>
          <option value="COMPLETED">Completados</option>
          <option value="CANCELLED">Cancelados</option>
        </select>
      </div>

      {/* Tabla */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table data-testid="orders-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <th className="py-3.5 px-4">Nº Pedido</th>
                <th className="py-3.5 px-4">Fecha</th>
                <th className="py-3.5 px-4">Cliente</th>
                <th className="py-3.5 px-4">Entrega</th>
                <th className="py-3.5 px-4 text-center">Estado</th>
                <th className="py-3.5 px-4 text-center">Pago</th>
                <th className="py-3.5 px-4 text-right">Total</th>
                <th className="py-3.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Consultando pedidos online...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      No se encontraron pedidos online.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Los pedidos enviados desde tu catálogo público aparecerán aquí automáticamente.
                    </p>
                  </td>
                </tr>
              ) : (
                orders.map((ord) => {
                  const st = STATUS_BADGES[ord.status] || STATUS_BADGES.RECEIVED;
                  const pay = PAYMENT_BADGES[ord.paymentStatus] || PAYMENT_BADGES.PENDING;
                  return (
                    <tr
                      key={ord.id}
                      data-testid={`order-row-${ord.orderNumber}`}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-xs whitespace-nowrap">
                        <Link
                          href={`/app/pedidos/${ord.id}`}
                          className="text-blue-700 hover:underline"
                        >
                          {ord.orderNumber}
                        </Link>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {formatDeterministicDateTime(ord.createdAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900">{ord.customerName}</p>
                        <p className="text-xs text-slate-500">{ord.customerPhone}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {ord.deliveryType === "DELIVERY" ? "Domicilio" : "Recogida en tienda"}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${st.className}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${pay.className}`}
                        >
                          {pay.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatMoney(ord.total, company.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <Link
                          href={`/app/pedidos/${ord.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Gestionar
                        </Link>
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
                onClick={() => void fetchOrders({ status: statusFilter, q: searchQuery, page: page - 1 })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => void fetchOrders({ status: statusFilter, q: searchQuery, page: page + 1 })}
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
