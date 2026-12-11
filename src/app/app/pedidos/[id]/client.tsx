"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Package,
  Truck,
  Ban,
  AlertTriangle,
  AlertCircle,
  ExternalLink,
  CreditCard,
  User,
  X,
} from "lucide-react";
import { formatDeterministicDateTime, formatDeterministicMoney } from "@/lib/formatters";

interface OrderDetailData {
  id: string;
  orderNumber: string;
  trackingToken: string;
  status: string;
  deliveryType: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  deliveryAddress: string | null;
  notes: string | null;
  paymentMode: string;
  paymentStatus: string;
  paymentProvider: string | null;
  paymentReference: string | null;
  paidAt: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  subtotal: number;
  taxBaseTotal: number;
  taxTotal: number;
  total: number;
  convertedSaleId: string | null;
  convertedSaleNumber: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    productSku: string;
    productType: string;
    quantity: number;
    unitPrice: number;
    netTotal: number;
  }>;
}

interface OrderDetailClientProps {
  initialOrder: OrderDetailData;
  canManage: boolean;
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
  READY: { label: "Listo para entrega", className: "bg-amber-50 text-amber-800 border-amber-200" },
  COMPLETED: { label: "Completado", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  CANCELLED: { label: "Cancelado", className: "bg-rose-50 text-rose-700 border-rose-200" },
};

const PAYMENT_BADGES: Record<string, { label: string; className: string }> = {
  PENDING: { label: "Pago pendiente", className: "bg-slate-100 text-slate-700 border-slate-200" },
  PAID: { label: "Pagado", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  FAILED: { label: "Pago fallido", className: "bg-rose-50 text-rose-700 border-rose-200" },
  REFUND_REQUIRED: {
    label: "Reembolso requerido",
    className: "bg-rose-100 text-rose-900 border-rose-300",
  },
};

function formatMoney(amount: number, currency: string): string {
  return formatDeterministicMoney(amount, currency);
}

export function OrderDetailClient({
  initialOrder,
  canManage,
  company,
}: OrderDetailClientProps) {
  const [order, setOrder] = useState<OrderDetailData>(initialOrder);
  const [busy, setBusy] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const statusBadge = STATUS_BADGES[order.status] || STATUS_BADGES.RECEIVED;
  const paymentBadge = PAYMENT_BADGES[order.paymentStatus] || PAYMENT_BADGES.PENDING;

  const handleTransition = async (
    nextStatus: "CONFIRMED" | "READY" | "COMPLETED" | "CANCELLED",
    reason?: string
  ) => {
    setBusy(true);
    setStockError(null);
    setGeneralError(null);
    try {
      const res = await fetch(`/api/v1/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          ...(reason !== undefined ? { cancelReason: reason } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "INSUFFICIENT_STOCK") {
          setStockError(data.error || "Existencias insuficientes para completar el pedido");
        } else {
          setGeneralError(data.error || "No se pudo actualizar el pedido");
        }
        return;
      }

      setOrder(data.order);
      setShowCancelModal(false);
      setCancelReason("");
      setToast(
        nextStatus === "COMPLETED"
          ? `Pedido completado y venta ${data.sale?.saleNumber || ""} generada correctamente.`
          : nextStatus === "CANCELLED"
          ? data.order.paymentStatus === "REFUND_REQUIRED"
            ? "Pedido cancelado. Se marcó como Reembolso Requerido por haber sido pagado previamente."
            : "Pedido cancelado correctamente."
          : `Estado actualizado a ${STATUS_BADGES[nextStatus]?.label || nextStatus}.`
      );
      setTimeout(() => setToast(null), 6000);

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("orders:updated", {
            detail: { pendingOrdersCount: data.pendingOrdersCount },
          })
        );
        if (typeof data.lowStockCount === "number") {
          window.dispatchEvent(
            new CustomEvent("inventory:updated", {
              detail: { lowStockCount: data.lowStockCount },
            })
          );
        }
      }
    } catch {
      setGeneralError("Error de conexión al actualizar el pedido");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="order-detail" className="space-y-6">
      {toast && (
        <div
          data-testid="toast-success"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl font-medium text-sm max-w-md"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/app/pedidos"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver a Pedidos Online
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold font-mono text-slate-900">{order.orderNumber}</h1>
            <span
              data-testid="order-status-badge"
              className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
            <span
              data-testid="order-payment-status"
              className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${paymentBadge.className}`}
            >
              {paymentBadge.label}
            </span>
            {order.paymentMode === "ONLINE" && order.paymentProvider && (
              <span
                data-testid="payment-mode-badge"
                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
              >
                {order.paymentProvider === "STRIPE_TEST"
                  ? "Stripe Pruebas"
                  : "Pasarela Simulada"}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Recibido el {formatDeterministicDateTime(order.createdAt)} ·{" "}
            <a
              href={`/c/${company.slug}/pedido/${order.trackingToken}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline inline-flex items-center gap-1"
            >
              Enlace de seguimiento del cliente <ExternalLink className="w-3 h-3" />
            </a>
          </p>
        </div>

        {/* Acciones de estado (ocultas para Almacén solo lectura) */}
        {canManage && order.status !== "COMPLETED" && order.status !== "CANCELLED" && (
          <div className="flex items-center gap-2 flex-wrap">
            {order.status === "RECEIVED" && (
              <button
                type="button"
                data-testid="order-confirm-btn"
                disabled={busy}
                onClick={() => void handleTransition("CONFIRMED")}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition"
              >
                Confirmar Pedido
              </button>
            )}

            {order.status === "CONFIRMED" && (
              <button
                type="button"
                data-testid="order-ready-btn"
                disabled={busy}
                onClick={() => void handleTransition("READY")}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 transition"
              >
                Marcar como Listo
              </button>
            )}

            {order.status === "READY" && (
              <button
                type="button"
                data-testid="order-complete-btn"
                disabled={busy}
                onClick={() => void handleTransition("COMPLETED")}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 transition"
              >
                Completar y Generar Venta
              </button>
            )}

            <button
              type="button"
              data-testid="order-cancel-btn"
              disabled={busy}
              onClick={() => {
                setGeneralError(null);
                setShowCancelModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-60 transition"
            >
              <Ban className="w-4 h-4" />
              Cancelar
            </button>
          </div>
        )}
      </div>

      {/* CA-16.10: Error de rotura de stock al completar pedido (con opciones de reponer o cancelar) */}
      {stockError && (
        <div
          data-testid="order-stock-error"
          className="p-4 bg-rose-50 border-2 border-rose-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-rose-900"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-sm space-y-1">
              <p className="font-bold">Existencias insuficientes para completar el pedido</p>
              <p>{stockError}</p>
              <p className="text-xs text-rose-700">
                No se ha generado ninguna venta. Puedes reponer stock en Inventario o cancelar este pedido
                {order.paymentStatus === "PAID"
                  ? " (pasará automáticamente a Reembolso Requerido)."
                  : "."}
              </p>
            </div>
          </div>
          <Link
            href="/app/inventario"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 whitespace-nowrap self-start sm:self-center"
          >
            Ir a Inventario
          </Link>
        </div>
      )}

      {/* CA-16.10 / CA-17.7: Advertencia destacada de Reembolso Requerido */}
      {order.paymentStatus === "REFUND_REQUIRED" && (
        <div
          data-testid="order-refund-required-notice"
          className="p-4 bg-rose-100 border-2 border-rose-400 rounded-2xl flex items-start gap-3 text-rose-950"
        >
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-extrabold">REEMBOLSO MANUAL REQUERIDO</p>
            <p>
              Este pedido ya contaba con pago confirmado ({order.paymentReference || "pago online"}) antes de ser cancelado. Coordina el reembolso manual con el cliente desde Stripe Dashboard o medio acordado.
            </p>
            {order.cancelReason && (
              <p className="text-xs">
                <strong>Motivo de cancelación:</strong> {order.cancelReason}
              </p>
            )}
          </div>
        </div>
      )}

      {generalError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{generalError}</span>
        </div>
      )}

      {/* Enlace directo a la venta generada al completar (CA-16.6) */}
      {order.status === "COMPLETED" && order.convertedSaleId && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="text-sm">
              <p className="font-bold">Pedido despachado y venta registrada</p>
              <p className="text-xs text-emerald-700">
                Se descontó el inventario y se registró el ingreso financiero automáticamente.
              </p>
            </div>
          </div>
          <Link
            href={`/app/ventas/${order.convertedSaleId}`}
            data-testid="order-sale-link"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition whitespace-nowrap"
          >
            Ver venta {order.convertedSaleNumber || ""}
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Tarjetas de Cliente, Entrega y Pago */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <User className="w-4 h-4" />
            Cliente
          </div>
          {order.customerId ? (
            <Link
              href={`/app/clientes/${order.customerId}`}
              className="block text-base font-bold text-slate-900 hover:underline"
            >
              {order.customerName}
            </Link>
          ) : (
            <p className="text-base font-bold text-slate-900">{order.customerName}</p>
          )}
          <p className="text-xs text-slate-600">{order.customerPhone}</p>
          {order.customerEmail && <p className="text-xs text-slate-600">{order.customerEmail}</p>}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <Truck className="w-4 h-4" />
            Entrega
          </div>
          <p className="text-base font-bold text-slate-900">
            {order.deliveryType === "DELIVERY" ? "Envío a domicilio" : "Recogida en tienda"}
          </p>
          {order.deliveryAddress && (
            <p className="text-xs text-slate-600">{order.deliveryAddress}</p>
          )}
          {order.notes && <p className="text-xs text-amber-800 pt-1">Nota: {order.notes}</p>}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <CreditCard className="w-4 h-4" />
            Pago
          </div>
          <p className="text-base font-bold text-slate-900">
            {order.paymentMode === "ONLINE" ? "Pago Online" : "Contra Entrega"}
          </p>
          {order.paymentReference && (
            <p className="text-xs font-mono text-slate-600 truncate">
              Ref: {order.paymentReference}
            </p>
          )}
          {order.paidAt && (
            <p className="text-xs text-emerald-700">
              Pagado el {formatDeterministicDateTime(order.paidAt)}
            </p>
          )}
        </div>
      </div>

      {/* Ítems del pedido */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <Package className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
            Productos Solicitados ({order.items.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <th className="py-3 px-5">Producto / Servicio</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4 text-right">Cant.</th>
                <th className="py-3 px-4 text-right">Precio Unit.</th>
                <th className="py-3 px-5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-3.5 px-5 font-medium text-slate-900">{item.productName}</td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600">{item.productSku}</td>
                  <td className="py-3.5 px-4 text-right font-mono">{item.quantity}</td>
                  <td className="py-3.5 px-4 text-right font-mono">
                    {formatMoney(item.unitPrice, company.currency)}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono font-bold text-slate-900">
                    {formatMoney(item.netTotal, company.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-5 bg-slate-50/70 border-t border-slate-200 flex justify-end">
          <div className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Impuestos incluidos:</span>
              <span className="font-mono">{formatMoney(order.taxTotal, company.currency)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total:</span>
              <span className="font-mono">{formatMoney(order.total, company.currency)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de cancelación */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/70">
              <h3 className="font-bold text-base text-rose-900">
                Cancelar pedido {order.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleTransition("CANCELLED", cancelReason);
              }}
              className="p-6 space-y-4"
            >
              {order.paymentStatus === "PAID" && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                  Este pedido ya está <strong>Pagado</strong>. Al cancelarlo, su estado de pago pasará automáticamente a <strong>Reembolso requerido</strong>.
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Motivo de cancelación *
                </label>
                <textarea
                  data-testid="order-cancel-reason-input"
                  rows={3}
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ej: Falta de existencias, solicitud del cliente..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowCancelModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  data-testid="order-cancel-confirm-btn"
                  disabled={busy || cancelReason.trim().length < 3}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60"
                >
                  {busy ? "Cancelando..." : "Confirmar Cancelación"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
