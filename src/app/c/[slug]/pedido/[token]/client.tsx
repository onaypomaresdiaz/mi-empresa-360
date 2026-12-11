"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  AlertTriangle,
  RefreshCw,
  ArrowLeft,
  Truck,
  Store,
  Copy,
  Check,
  ExternalLink,
  Link2,
} from "lucide-react";
import { formatDeterministicMoney } from "@/lib/formatters";
import { copyTextReliable } from "@/lib/clipboard";

interface PublicOrderData {
  orderNumber: string;
  trackingToken: string;
  status: string;
  deliveryType: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  deliveryAddress: string | null;
  notes: string | null;
  paymentMode: string;
  paymentStatus: string;
  paymentProvider: string | null;
  paymentSessionId: string | null;
  paymentReference: string | null;
  paidAt: string | null;
  cancelReason: string | null;
  subtotal: number;
  taxTotal: number;
  total: number;
  createdAt: string;
  company: {
    name: string;
    slug: string;
    currency: string;
    logoUrl: string | null;
    primaryColor: string;
    secondaryColor: string;
  };
  items: Array<{
    productName: string;
    productSku: string;
    quantity: number;
    unitPrice: number;
    netTotal: number;
  }>;
}

const ORDER_STATUS_INFO: Record<string, { label: string; className: string }> = {
  RECEIVED: { label: "Recibido", className: "bg-blue-50 text-blue-700 border-blue-200" },
  CONFIRMED: { label: "Confirmado", className: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  READY: { label: "Listo para entrega", className: "bg-amber-50 text-amber-800 border-amber-200" },
  COMPLETED: { label: "Completado", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  CANCELLED: { label: "Cancelado", className: "bg-rose-50 text-rose-700 border-rose-200" },
};

const PAYMENT_STATUS_INFO: Record<string, { label: string; className: string }> = {
  PENDING: { label: "Pago pendiente", className: "bg-amber-50 text-amber-800 border-amber-200" },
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

export function PublicOrderTrackingClient({
  initialOrder,
  publicTrackingUrl,
  relativeTrackingPath,
  sessionIdParam,
  paymentHint,
}: {
  initialOrder: PublicOrderData;
  publicTrackingUrl: string;
  relativeTrackingPath: string;
  sessionIdParam: string | null;
  paymentHint: string | null;
}) {
  const [order, setOrder] = useState<PublicOrderData>(initialOrder);
  const [hydrated, setHydrated] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  // CA-17.6: Verificación alternativa de sesión al regresar si el webhook aún no ha llegado
  useEffect(() => {
    if (
      sessionIdParam &&
      order.paymentMode === "ONLINE" &&
      order.paymentStatus !== "PAID"
    ) {
      setVerifying(true);
      fetch(`/api/v1/public/orders/${encodeURIComponent(order.trackingToken)}/verify-payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionIdParam }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.order) setOrder(data.order);
        })
        .catch(() => {})
        .finally(() => setVerifying(false));
    }
  }, [sessionIdParam, order.paymentMode, order.paymentStatus, order.trackingToken]);

  const handleCopyTrackingLink = async () => {
    const success = await copyTextReliable(publicTrackingUrl);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } else {
      setError("No se pudo copiar automáticamente; selecciona y copia el enlace manualmente.");
    }
  };

  const handleRefreshStatus = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/public/orders/${encodeURIComponent(order.trackingToken)}?slug=${encodeURIComponent(
          order.company.slug
        )}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo actualizar el estado del pedido");
      if (data?.order) setOrder(data.order);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión al actualizar el estado");
    } finally {
      setRefreshing(false);
    }
  };

  const handleRetryPayment = async () => {
    setRetrying(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/public/orders/${encodeURIComponent(order.trackingToken)}/retry-payment`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo reintentar el pago");
      if (data.paymentSession?.checkoutUrl) {
        window.location.href = data.paymentSession.checkoutUrl;
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión");
      setRetrying(false);
    }
  };

  const statusBadge = ORDER_STATUS_INFO[order.status] || ORDER_STATUS_INFO.RECEIVED;
  const paymentBadge = PAYMENT_STATUS_INFO[order.paymentStatus] || PAYMENT_STATUS_INFO.PENDING;
  const canRetryPayment =
    order.paymentMode === "ONLINE" &&
    (order.paymentStatus === "PENDING" || order.paymentStatus === "FAILED") &&
    order.status !== "CANCELLED" &&
    order.status !== "COMPLETED";

  return (
    <div className="min-h-screen bg-slate-50 py-6 px-4">
      <div
        data-testid="order-confirmation"
        className="max-w-2xl mx-auto space-y-5"
      >
        {/* Cabecera */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <Link
              href={`/c/${order.company.slug}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver a {order.company.name}
            </Link>

            {order.paymentProvider && order.paymentMode === "ONLINE" && (
              <span
                data-testid="payment-mode-badge"
                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200"
              >
                {order.paymentProvider === "STRIPE_TEST"
                  ? "Stripe (Modo Pruebas)"
                  : "Pasarela Simulada"}
              </span>
            )}
          </div>

          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1 flex-1 min-w-0">
              <p className="text-xs font-bold uppercase text-emerald-700">
                {order.status === "RECEIVED"
                  ? "Pedido confirmado · Seguimiento privado"
                  : "Seguimiento de Pedido"}
              </p>
              <h1
                data-testid="order-public-number"
                className="text-2xl font-extrabold font-mono text-slate-900"
              >
                {order.orderNumber}
              </h1>
              <div className="flex items-center gap-2 flex-wrap pt-1">
                <span
                  data-testid="order-public-status"
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border ${statusBadge.className}`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {statusBadge.label}
                </span>
                <span
                  data-testid="order-payment-status"
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border ${paymentBadge.className}`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  {verifying ? "Verificando pago..." : paymentBadge.label}
                </span>
              </div>
            </div>
          </div>

          {paymentHint === "cancelled" && order.paymentStatus !== "PAID" && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              El pago online fue cancelado o no se completó. Puedes reintentarlo en cualquier momento con el botón inferior.
            </div>
          )}

          {order.paymentStatus === "REFUND_REQUIRED" && (
            <div
              data-testid="order-refund-required-notice"
              className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Reembolso en proceso</p>
                <p className="mt-0.5">
                  Este pedido ya había sido pagado y posteriormente cancelado. La empresa gestionará el reembolso manual a tu favor.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          {canRetryPayment && (
            <div className="pt-1">
              <button
                type="button"
                data-testid="order-retry-payment-btn"
                disabled={!hydrated || retrying}
                onClick={handleRetryPayment}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition"
              >
                <RefreshCw className="w-4 h-4" />
                {retrying ? "Iniciando nueva sesión..." : "Reintentar Pago Online"}
              </button>
            </div>
          )}

          {/* Enlace privado de seguimiento del pedido (CA-16.1, CA-16.7) */}
          <div
            data-testid="order-tracking-link-card"
            className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                Enlace privado de seguimiento
              </p>
              <button
                type="button"
                data-testid="order-refresh-status-btn"
                disabled={!hydrated || refreshing}
                onClick={() => void handleRefreshStatus()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                {refreshing ? "Actualizando..." : "Actualizar estado"}
              </button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Guarda o copia este enlace privado para consultar los cambios de estado de tu pedido en
              cualquier momento sin iniciar sesión.
            </p>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden">
              <a
                href={relativeTrackingPath}
                data-testid="order-tracking-url"
                className="block font-mono text-xs text-blue-700 hover:underline break-all select-all"
              >
                {publicTrackingUrl}
              </a>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-testid="order-copy-tracking-link-btn"
                disabled={!hydrated}
                onClick={() => void handleCopyTrackingLink()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 transition"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Enlace copiado" : "Copiar enlace"}
              </button>
              <a
                href={relativeTrackingPath}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="order-open-tracking-link-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir seguimiento
              </a>
              {copied && (
                <span
                  data-testid="order-copy-tracking-feedback"
                  className="text-xs font-semibold text-emerald-700"
                >
                  Copiado al portapapeles
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Detalles de entrega y cliente */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs font-bold uppercase text-slate-500 mb-1">Cliente</p>
            <p className="font-bold text-slate-900">{order.customerName}</p>
            <p className="text-xs text-slate-600">{order.customerPhone}</p>
            {order.customerEmail && (
              <p className="text-xs text-slate-600">{order.customerEmail}</p>
            )}
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-slate-500 mb-1 flex items-center gap-1">
              {order.deliveryType === "DELIVERY" ? (
                <Truck className="w-3.5 h-3.5" />
              ) : (
                <Store className="w-3.5 h-3.5" />
              )}
              Entrega
            </p>
            <p className="font-bold text-slate-900">
              {order.deliveryType === "DELIVERY" ? "Envío a domicilio" : "Recogida en tienda"}
            </p>
            {order.deliveryAddress && (
              <p className="text-xs text-slate-600">{order.deliveryAddress}</p>
            )}
            {order.paymentReference && (
              <p className="text-[11px] font-mono text-slate-500 mt-1">
                Ref. pago: {order.paymentReference}
              </p>
            )}
          </div>
        </div>

        {/* Resumen de ítems */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs space-y-4">
          <h2 className="text-xs font-bold uppercase text-slate-500">Resumen del pedido</h2>
          <div className="divide-y divide-slate-100">
            {order.items.map((item, idx) => (
              <div key={idx} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 break-words">{item.productName}</p>
                  <p className="text-xs text-slate-500">
                    {item.quantity} × {formatMoney(item.unitPrice, order.company.currency)}
                  </p>
                </div>
                <span className="font-mono font-bold text-slate-900 whitespace-nowrap shrink-0">
                  {formatMoney(item.netTotal, order.company.currency)}
                </span>
              </div>
            ))}
          </div>
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-base font-extrabold text-slate-900">
            <span>Total:</span>
            <span className="font-mono">{formatMoney(order.total, order.company.currency)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
