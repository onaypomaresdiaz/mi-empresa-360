"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  Send,
  CheckCircle2,
  XCircle,
  ArrowRightLeft,
  AlertCircle,
  User,
  Calendar,
  Package,
  StickyNote,
  ExternalLink,
  X,
} from "lucide-react";

interface QuoteDetailData {
  id: string;
  quoteNumber: string;
  status: string;
  rawStatus: string;
  isExpired: boolean;
  validUntil: string;
  notes: string | null;
  subtotal: number;
  discountTotal: number;
  taxBaseTotal: number;
  taxTotal: number;
  total: number;
  customerId: string;
  customer: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    taxId: string | null;
    address: string | null;
  };
  sellerName: string;
  convertedSaleId: string | null;
  convertedSaleNumber: string | null;
  createdAt: string;
  items: {
    id: string;
    productId: string;
    productName: string;
    productSku: string;
    productType: string;
    quantity: number;
    unitPrice: number;
    taxRate: number;
    discountAmount: number;
    grossTotal: number;
    netTotal: number;
  }[];
}

interface QuoteDetailClientProps {
  initialQuote: QuoteDetailData;
  company: {
    name: string;
    currency: string;
    primaryColor: string;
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

export function QuoteDetailClient({ initialQuote, company }: QuoteDetailClientProps) {
  const [quote, setQuote] = useState<QuoteDetailData>(initialQuote);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modal de conversión a venta
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD" | "TRANSFER">("CASH");
  const [amountReceived, setAmountReceived] = useState<string>(initialQuote.total.toFixed(2));
  const [reference, setReference] = useState<string>("");
  const [converting, setConverting] = useState(false);

  const badge = STATUS_BADGES[quote.status] || STATUS_BADGES.DRAFT;

  const handleTransition = async (nextStatus: "SENT" | "ACCEPTED" | "REJECTED") => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo cambiar el estado de la cotización");
      }
      setQuote(data.quote);
      setToast(`Estado actualizado a ${STATUS_BADGES[data.quote.status]?.label || data.quote.status}`);
      setTimeout(() => setToast(null), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión");
    } finally {
      setBusy(false);
    }
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setConverting(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/quotes/${quote.id}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMethod,
          amountReceived: paymentMethod === "CASH" ? parseFloat(amountReceived || "0") : null,
          reference: reference.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo convertir la cotización en venta");
      }

      setQuote(data.quote);
      setShowConvertModal(false);
      setToast(`Cotización convertida exitosamente en la venta ${data.sale.saleNumber}`);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("inventory:updated", {
            detail: { lowStockCount: data.lowStockCount },
          })
        );
      }
      setTimeout(() => setToast(null), 6000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión al convertir");
    } finally {
      setConverting(false);
    }
  };

  return (
    <div className="space-y-6">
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
            href="/app/cotizaciones"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver a Cotizaciones
          </Link>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 data-testid="quote-number" className="text-2xl font-bold font-mono text-slate-900">
              {quote.quoteNumber}
            </h1>
            <span
              data-testid="quote-status-badge"
              className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${badge.className}`}
            >
              {badge.label}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Cotización comercial de <span className="font-semibold text-slate-700">{company.name}</span> · Asesor: {quote.sellerName}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <a
            href={`/api/v1/quotes/${quote.id}/pdf`}
            data-testid="quote-pdf-download-btn"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-xs transition hover:opacity-95"
            style={{ backgroundColor: company.primaryColor }}
          >
            <Download className="w-4 h-4" />
            Descargar PDF
          </a>

          {quote.status === "DRAFT" && (
            <button
              type="button"
              data-testid="quote-mark-sent-btn"
              disabled={busy}
              onClick={() => void handleTransition("SENT")}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Marcar Enviada
            </button>
          )}

          {quote.status === "SENT" && (
            <button
              type="button"
              data-testid="quote-mark-accepted-btn"
              disabled={busy}
              onClick={() => void handleTransition("ACCEPTED")}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              Marcar Aceptada
            </button>
          )}

          {(quote.status === "SENT" || quote.status === "ACCEPTED") && (
            <button
              type="button"
              data-testid="quote-convert-btn"
              disabled={busy}
              onClick={() => {
                setError(null);
                setAmountReceived(quote.total.toFixed(2));
                setShowConvertModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition shadow-xs disabled:opacity-50"
            >
              <ArrowRightLeft className="w-4 h-4" />
              Convertir en Venta
            </button>
          )}

          {(quote.status === "DRAFT" || quote.status === "SENT" || quote.status === "ACCEPTED") && (
            <button
              type="button"
              data-testid="quote-mark-rejected-btn"
              disabled={busy}
              onClick={() => void handleTransition("REJECTED")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition disabled:opacity-50"
            >
              <XCircle className="w-4 h-4" />
              Rechazar
            </button>
          )}
        </div>
      </div>

      {/* Errores de operación */}
      {error && !showConvertModal && (
        <div
          data-testid="quote-error"
          className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm"
        >
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Banner de cotización convertida */}
      {quote.status === "CONVERTED" && quote.convertedSaleId && (
        <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-indigo-900">
            <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0" />
            <div className="text-sm">
              <p className="font-bold">Cotización convertida en venta confirmada</p>
              <p className="text-xs text-indigo-700">
                Esta cotización ya generó una operación comercial definitiva y quedó bloqueada para nuevas conversiones.
              </p>
            </div>
          </div>
          <Link
            href={`/app/ventas/${quote.convertedSaleId}`}
            data-testid="quote-converted-sale-link"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition whitespace-nowrap"
          >
            Ver venta {quote.convertedSaleNumber || ""}
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Banner de cotización vencida */}
      {quote.status === "EXPIRED" && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-3 text-amber-900 text-sm">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
          <span>
            Esta cotización expiró el{" "}
            <strong>{new Date(quote.validUntil).toLocaleDateString("es-ES")}</strong> y ya no puede convertirse en venta ni editarse.
          </span>
        </div>
      )}

      {/* Información de cliente y vigencia */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <User className="w-4 h-4" />
            Cliente
          </div>
          <Link
            href={`/app/clientes/${quote.customer.id}`}
            className="block text-base font-bold text-slate-900 hover:underline"
          >
            {quote.customer.name}
          </Link>
          <p className="text-xs text-slate-600">
            {[quote.customer.email, quote.customer.phone, quote.customer.taxId]
              .filter(Boolean)
              .join(" · ") || "Sin datos de contacto adicionales"}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <Calendar className="w-4 h-4" />
            Fechas y Vigencia
          </div>
          <p className="text-sm text-slate-700">
            Emitida: <strong>{new Date(quote.createdAt).toLocaleDateString("es-ES")}</strong>
          </p>
          <p className="text-sm text-slate-700">
            Válida hasta:{" "}
            <strong className={quote.isExpired ? "text-amber-700" : "text-slate-900"}>
              {new Date(quote.validUntil).toLocaleDateString("es-ES")}
            </strong>
          </p>
        </div>
      </div>

      {/* Detalle de líneas */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <Package className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
            Ítems Cotizados ({quote.items.length})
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
                <th className="py-3 px-4 text-right">Descuento</th>
                <th className="py-3 px-5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {quote.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-3.5 px-5 font-medium text-slate-900">{item.productName}</td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600">{item.productSku}</td>
                  <td className="py-3.5 px-4 text-right font-mono">{item.quantity}</td>
                  <td className="py-3.5 px-4 text-right font-mono">
                    {formatMoney(item.unitPrice, company.currency)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-rose-600">
                    {item.discountAmount > 0
                      ? `-${formatMoney(item.discountAmount, company.currency)}`
                      : "—"}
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
          <div className="w-full max-w-xs space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal bruto:</span>
              <span className="font-mono">{formatMoney(quote.subtotal, company.currency)}</span>
            </div>
            {quote.discountTotal > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>Descuentos:</span>
                <span className="font-mono">-{formatMoney(quote.discountTotal, company.currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-xs text-slate-500">
              <span>Base imponible:</span>
              <span className="font-mono">{formatMoney(quote.taxBaseTotal, company.currency)}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>Impuestos incluidos:</span>
              <span className="font-mono">{formatMoney(quote.taxTotal, company.currency)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total:</span>
              <span data-testid="quote-total" className="font-mono">
                {formatMoney(quote.total, company.currency)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Notas */}
      {quote.notes && (
        <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
          <StickyNote className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold uppercase text-amber-800 mb-1">
              Notas y condiciones comerciales
            </p>
            <p className="text-sm text-amber-950 whitespace-pre-line">{quote.notes}</p>
          </div>
        </div>
      )}

      {/* Modal de conversión a venta */}
      {showConvertModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <div className="flex items-center gap-2 text-emerald-900">
                <ArrowRightLeft className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-base">Convertir {quote.quoteNumber} en Venta</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConvertModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConvert} className="p-6 space-y-4">
              <p className="text-sm text-slate-600">
                Al confirmar, se generará una venta transaccional por{" "}
                <strong className="font-mono text-slate-900">
                  {formatMoney(quote.total, company.currency)}
                </strong>
                , se descontarán las existencias actuales y se registrará el ingreso financiero.
              </p>

              {error && (
                <div
                  data-testid="quote-error"
                  className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Método de cobro
                </label>
                <select
                  data-testid="quote-convert-payment-method"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as "CASH" | "CARD" | "TRANSFER")
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="CASH">Efectivo</option>
                  <option value="CARD">Tarjeta (terminal externa)</option>
                  <option value="TRANSFER">Transferencia bancaria</option>
                </select>
              </div>

              {paymentMethod === "CASH" && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Importe recibido
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={quote.total}
                    value={amountReceived}
                    onChange={(e) => setAmountReceived(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              {paymentMethod !== "CASH" && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Referencia / Comprobante (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: TRF-2026-001"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={converting}
                  onClick={() => setShowConvertModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="quote-convert-confirm-btn"
                  disabled={converting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 transition"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  {converting ? "Convirtiendo..." : "Confirmar Venta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
