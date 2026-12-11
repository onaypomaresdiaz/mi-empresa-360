"use client";

import { useState, useEffect } from "react";
import { CreditCard, CheckCircle2, XCircle, ShieldCheck, AlertCircle } from "lucide-react";
import { formatDeterministicMoney } from "@/lib/formatters";

interface SimulatedPaymentProps {
  order: {
    orderNumber: string;
    trackingToken: string;
    total: number;
    customerName: string;
    company: {
      name: string;
      slug: string;
      currency: string;
    };
  };
  sessionId: string;
}

function formatMoney(amount: number, currency: string): string {
  return formatDeterministicMoney(amount, currency);
}

export function SimulatedPaymentClient({ order, sessionId }: SimulatedPaymentProps) {
  const [hydrated, setHydrated] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const handleSimulate = async (outcome: "success" | "failure") => {
    setProcessing(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/public/orders/${encodeURIComponent(order.trackingToken)}/verify-payment`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            simulatedOutcome: outcome,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al procesar la simulación de pago");

      window.location.assign(
        `/c/${encodeURIComponent(order.company.slug)}/pedido/${encodeURIComponent(
          order.trackingToken
        )}?payment=${outcome === "success" ? "success" : "cancelled"}`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión");
      setProcessing(false);
    }
  };

  return (
    <div
      data-testid="payment-simulated-page"
      className="min-h-screen bg-slate-100 flex items-center justify-center p-4"
    >
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl shadow-xl overflow-hidden">
        <div className="bg-slate-900 text-white p-6 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
              <CreditCard className="w-4 h-4 text-indigo-400" />
              Checkout Electrónico
            </span>
            <span
              data-testid="payment-mode-badge"
              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-400 text-slate-950"
            >
              Modo Simulado (Sin cargos)
            </span>
          </div>
          <h1 className="text-xl font-extrabold">{order.company.name}</h1>
          <p className="text-xs text-slate-300">
            Pedido <span className="font-mono font-bold text-white">{order.orderNumber}</span> ·{" "}
            {order.customerName}
          </p>
        </div>

        <div className="p-6 space-y-5">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600">Total a autorizar</span>
            <span className="text-2xl font-extrabold font-mono text-slate-900">
              {formatMoney(order.total, order.company.currency)}
            </span>
          </div>

          <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-blue-50/70 border border-blue-200 rounded-xl p-3.5">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <p>
              Esta es la <strong>pasarela simulada local</strong> (0 llamadas externas y sin cobros
              reales). Selecciona el resultado que deseas simular para probar el flujo completo.
            </p>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              data-testid="payment-simulate-success-btn"
              disabled={!hydrated || processing}
              onClick={() => void handleSimulate("success")}
              className="w-full py-3 px-4 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 transition inline-flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              {processing ? "Procesando..." : "Simular Pago Exitoso"}
            </button>

            <button
              type="button"
              data-testid="payment-simulate-failure-btn"
              disabled={!hydrated || processing}
              onClick={() => void handleSimulate("failure")}
              className="w-full py-3 px-4 rounded-xl text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-60 transition inline-flex items-center justify-center gap-2"
            >
              <XCircle className="w-4 h-4" />
              Simular Pago Fallido / Cancelado
            </button>
          </div>

          <p className="text-[11px] font-mono text-center text-slate-400 truncate">
            Sesión: {sessionId || "N/A"}
          </p>
        </div>
      </div>
    </div>
  );
}
