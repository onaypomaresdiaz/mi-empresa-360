"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  Ban,
  AlertCircle,
  CheckCircle2,
  User,
  Calendar,
  CreditCard,
  Package,
  X,
} from "lucide-react";

interface SaleDetailData {
  id: string;
  saleNumber: string;
  channel: string;
  status: string;
  subtotal: number;
  discountTotal: number;
  taxBaseTotal: number;
  taxTotal: number;
  total: number;
  customerId: string | null;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  sellerName: string;
  voidReason: string | null;
  voidedAt: string | null;
  createdAt: string;
  payment: {
    method: string;
    amount: number;
    amountReceived: number | null;
    changeAmount: number;
    reference: string | null;
  } | null;
  items: {
    id: string;
    productName: string;
    productSku: string;
    productType: string;
    quantity: number;
    unitPrice: number;
    taxRate: number;
    discountAmount: number;
    grossTotal: number;
    netTotal: number;
    taxBase: number;
    taxAmount: number;
  }[];
}

interface SaleDetailClientProps {
  initialSale: SaleDetailData;
  canVoid: boolean;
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

const METHOD_LABELS: Record<string, string> = {
  CASH: "Efectivo",
  CARD: "Tarjeta (terminal externa)",
  TRANSFER: "Transferencia bancaria",
  STRIPE: "Stripe",
};

const CHANNEL_LABELS: Record<string, string> = {
  POS: "Punto de Venta (POS)",
  QUOTE: "Conversión de Cotización",
  ONLINE: "Pedido Online",
};

export function SaleDetailClient({ initialSale, canVoid, company }: SaleDetailClientProps) {
  const [sale, setSale] = useState<SaleDetailData>(initialSale);
  const [showVoidModal, setShowVoidModal] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (voidReason.trim().length < 3) {
      setError("Debe ingresar un motivo de anulación de al menos 3 caracteres.");
      return;
    }

    setVoiding(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/sales/${sale.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo anular la venta");
      }

      setSale((prev) => ({
        ...prev,
        status: "VOIDED",
        voidReason: data.sale?.voidReason ?? voidReason.trim(),
        voidedAt: data.sale?.voidedAt ?? new Date().toISOString(),
      }));
      setShowVoidModal(false);
      setVoidReason("");
      setToast("Venta anulada correctamente. Se restituyó el inventario y se generó el contraasiento financiero.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("inventory:updated", {
            detail: { lowStockCount: data.lowStockCount },
          })
        );
      }
      setTimeout(() => setToast(null), 6000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión al anular");
    } finally {
      setVoiding(false);
    }
  };

  return (
    <div data-testid="sale-detail" className="space-y-6">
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
            href="/app/ventas"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver al Historial de Ventas
          </Link>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold font-mono text-slate-900">{sale.saleNumber}</h1>
            <span
              data-testid="sale-status-badge"
              className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${
                sale.status === "CONFIRMED"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-rose-50 text-rose-700 border border-rose-200"
              }`}
            >
              {sale.status === "CONFIRMED" ? "Confirmada" : "Anulada"}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {CHANNEL_LABELS[sale.channel] || sale.channel} · {company.name}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <a
            href={`/api/v1/sales/${sale.id}/ticket`}
            data-testid="sale-ticket-download-btn"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-xs transition hover:opacity-95"
            style={{ backgroundColor: company.primaryColor }}
          >
            <Download className="w-4 h-4" />
            Descargar Ticket PDF
          </a>

          {canVoid && sale.status === "CONFIRMED" && (
            <button
              type="button"
              data-testid="sale-void-btn"
              onClick={() => {
                setError(null);
                setShowVoidModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition"
            >
              <Ban className="w-4 h-4" />
              Anular Venta
            </button>
          )}
        </div>
      </div>

      {/* Aviso de anulación si ya está anulada */}
      {sale.status === "VOIDED" && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-3 text-rose-900">
          <Ban className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-bold">Esta venta fue anulada</p>
            {sale.voidReason && (
              <p>
                <span className="font-semibold">Motivo:</span> {sale.voidReason}
              </p>
            )}
            {sale.voidedAt && (
              <p className="text-xs text-rose-700">
                Fecha de anulación: {new Date(sale.voidedAt).toLocaleString("es-ES")} · Existencias restituidas y contraasiento financiero registrado.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Metadatos principales */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <User className="w-4 h-4" />
            Cliente
          </div>
          {sale.customerId ? (
            <Link
              href={`/app/clientes/${sale.customerId}`}
              className="block text-base font-bold text-slate-900 hover:underline"
            >
              {sale.customerName}
            </Link>
          ) : (
            <p className="text-base font-bold text-slate-800">Consumidor final</p>
          )}
          {(sale.customerEmail || sale.customerPhone) && (
            <p className="text-xs text-slate-500">
              {[sale.customerEmail, sale.customerPhone].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <Calendar className="w-4 h-4" />
            Operación y Vendedor
          </div>
          <p className="text-base font-bold text-slate-900">{sale.sellerName}</p>
          <p className="text-xs text-slate-500">
            Emitida el {new Date(sale.createdAt).toLocaleString("es-ES")}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <CreditCard className="w-4 h-4" />
            Pago Registrado
          </div>
          <p className="text-base font-bold text-slate-900">
            {sale.payment ? METHOD_LABELS[sale.payment.method] || sale.payment.method : "N/A"}
          </p>
          {sale.payment && (
            <p className="text-xs text-slate-500">
              {sale.payment.method === "CASH" && sale.payment.amountReceived !== null
                ? `Recibido: ${formatMoney(sale.payment.amountReceived, company.currency)} · Cambio: ${formatMoney(sale.payment.changeAmount, company.currency)}`
                : sale.payment.reference
                ? `Ref: ${sale.payment.reference}`
                : `Monto: ${formatMoney(sale.payment.amount, company.currency)}`}
            </p>
          )}
        </div>
      </div>

      {/* Líneas de la venta */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <Package className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
            Detalle de Productos y Servicios ({sale.items.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <th className="py-3 px-5">Concepto</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4 text-right">Cant.</th>
                <th className="py-3 px-4 text-right">Precio Unit.</th>
                <th className="py-3 px-4 text-right">Descuento</th>
                <th className="py-3 px-5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sale.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-3.5 px-5 font-medium text-slate-900">
                    {item.productName}
                    <span className="ml-2 text-[11px] font-semibold text-slate-400">
                      ({item.productType === "SERVICE" ? "Servicio" : "Producto"})
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600">{item.productSku}</td>
                  <td className="py-3.5 px-4 text-right font-mono text-slate-800">{item.quantity}</td>
                  <td className="py-3.5 px-4 text-right font-mono text-slate-700">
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

        {/* Totales */}
        <div className="p-5 bg-slate-50/70 border-t border-slate-200 flex justify-end">
          <div className="w-full max-w-xs space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal bruto:</span>
              <span className="font-mono">{formatMoney(sale.subtotal, company.currency)}</span>
            </div>
            {sale.discountTotal > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>Descuentos aplicados:</span>
                <span className="font-mono">-{formatMoney(sale.discountTotal, company.currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500 text-xs">
              <span>Base imponible:</span>
              <span className="font-mono">{formatMoney(sale.taxBaseTotal, company.currency)}</span>
            </div>
            <div className="flex justify-between text-slate-500 text-xs">
              <span>Impuestos incluidos:</span>
              <span className="font-mono">{formatMoney(sale.taxTotal, company.currency)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total:</span>
              <span className="font-mono">{formatMoney(sale.total, company.currency)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de confirmación de anulación */}
      {showVoidModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/70">
              <div className="flex items-center gap-2 text-rose-800">
                <Ban className="w-5 h-5 text-rose-600" />
                <h3 className="font-bold text-base">Anular venta {sale.saleNumber}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowVoidModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmVoid} className="p-6 space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                Esta acción es <strong className="text-slate-900">irreversible</strong>. Al confirmar:
                se marcará la venta como <strong>Anulada</strong>, se devolverán al inventario los
                productos con control de existencias y se registrará el contraasiento financiero
                correspondiente.
              </p>

              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Motivo de la anulación *
                </label>
                <textarea
                  data-testid="sale-void-reason-input"
                  rows={3}
                  required
                  placeholder="Ej: Error de digitación, devolución de cliente, cobro duplicado..."
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={voiding}
                  onClick={() => setShowVoidModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="sale-void-confirm-btn"
                  disabled={voiding}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 transition"
                >
                  <Ban className="w-4 h-4" />
                  {voiding ? "Anulando..." : "Confirmar Anulación"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
