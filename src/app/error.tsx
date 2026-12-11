"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [traceId, setTraceId] = useState<string>("");

  useEffect(() => {
    // Generar o recuperar identificador de traza anónimo
    const generatedTrace =
      error.digest || `err_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`;
    setTraceId(generatedTrace);
    // Log interno en cliente sin exponer al usuario
    console.error(`[Error de Aplicación - Trace ID: ${generatedTrace}]`, error);
  }, [error]);

  return (
    <div
      data-testid="error-page"
      className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-50 text-center"
    >
      <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-6 shadow-sm">
        <AlertTriangle className="w-8 h-8" />
      </div>

      <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
        Ha ocurrido un error inesperado
      </h1>

      <p className="mt-3 text-slate-600 max-w-md">
        Lo sentimos, no hemos podido procesar tu solicitud en este momento. Los detalles del error no se muestran por motivos de seguridad.
      </p>

      {traceId && (
        <div className="mt-4 px-4 py-2 bg-slate-200/80 rounded-lg text-xs font-mono text-slate-700 inline-flex items-center gap-2">
          <span>Identificador de traza:</span>
          <span data-testid="error-trace-id" className="font-bold text-slate-900">
            {traceId}
          </span>
        </div>
      )}

      <div className="mt-8 flex flex-col sm:flex-row gap-3">
        <button
          onClick={() => reset()}
          className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-xl shadow-sm transition"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Intentar de nuevo</span>
        </button>

        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-white hover:bg-slate-100 text-slate-800 font-medium rounded-xl border border-slate-300 shadow-sm transition"
        >
          <Home className="w-4 h-4" />
          <span>Volver al inicio</span>
        </Link>
      </div>
    </div>
  );
}
