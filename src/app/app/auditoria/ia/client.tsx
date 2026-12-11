"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Activity, ArrowLeft, RefreshCw, Clock, Cpu, ShieldCheck, Wrench } from "lucide-react";
import { formatDeterministicDateTime } from "@/lib/formatters";

interface AuditActivityItem {
  traceId: string;
  userName: string;
  userRole: string;
  mode: string;
  provider: string;
  model: string | null;
  toolsUsed: Array<{ name: string; durationMs?: number; rowCount?: number }>;
  toolCallCount: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

interface AIAuditClientProps {
  company: {
    name: string;
    primaryColor: string;
  };
  initialSummary: {
    totalInteractions: number;
    avgLatencyMs: number;
    totalTokens: number;
  };
  initialItems: AuditActivityItem[];
}

function getStatusPill(status: string): string {
  switch (status) {
    case "SUCCESS":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "REFUSED":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "RATE_LIMITED":
      return "bg-orange-50 text-orange-800 border-orange-200";
    case "ERROR":
    default:
      return "bg-rose-50 text-rose-700 border-rose-200";
  }
}

export function AIAuditClient({ company, initialSummary, initialItems }: AIAuditClientProps) {
  const [summary, setSummary] = useState(initialSummary);
  const [items, setItems] = useState<AuditActivityItem[]>(initialItems);
  const [modeFilter, setModeFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(false);

  const primaryColor =
    company.primaryColor && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(company.primaryColor)
      ? company.primaryColor.toLowerCase()
      : "#2563eb";

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (modeFilter !== "ALL" && item.mode !== modeFilter) return false;
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      return true;
    });
  }, [items, modeFilter, statusFilter]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/audit/ai-activity");
      if (!res.ok) return;
      const data = await res.json();
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.items)) setItems(data.items);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-xs shrink-0"
            style={{ backgroundColor: primaryColor }}
          >
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Auditoría y Observabilidad de IA
            </h1>
            <p className="text-sm text-slate-600">
              Trazabilidad de interacciones del asistente en <strong>{company.name}</strong> (sin
              credenciales ni PII).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </button>
          <Link
            href="/app/asistente"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Asistente IA
          </Link>
        </div>
      </div>

      {/* KPIs de observabilidad */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-1">
          <p className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Turnos Registrados
          </p>
          <p className="text-2xl font-extrabold text-slate-900">{summary.totalInteractions}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-1">
          <p className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Latencia Promedio
          </p>
          <p className="text-2xl font-extrabold text-slate-900">{summary.avgLatencyMs} ms</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-1">
          <p className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" />
            Tokens Acumulados
          </p>
          <p className="text-2xl font-extrabold text-slate-900">{summary.totalTokens}</p>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-wrap items-center gap-3">
        <select
          aria-label="Filtrar por modo"
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 bg-white"
        >
          <option value="ALL">Todos los modos</option>
          <option value="SIMULATED">Modo Simulado</option>
          <option value="REAL">Modo Real (Gemini)</option>
        </select>
        <select
          aria-label="Filtrar por estado"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 bg-white"
        >
          <option value="ALL">Todos los estados</option>
          <option value="SUCCESS">SUCCESS</option>
          <option value="REFUSED">REFUSED</option>
          <option value="RATE_LIMITED">RATE_LIMITED</option>
          <option value="ERROR">ERROR</option>
        </select>
      </div>

      {/* Tabla oficial de actividad IA */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table data-testid="ai-activity-table" className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-4">Fecha / Trace ID</th>
                <th className="py-3 px-4">Usuario / Rol</th>
                <th className="py-3 px-4">Modo / Modelo</th>
                <th className="py-3 px-4">Herramientas</th>
                <th className="py-3 px-4">Tokens / Latencia</th>
                <th className="py-3 px-4">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No hay interacciones de IA registradas con estos filtros.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.traceId}
                    data-testid={`ai-activity-row-${row.traceId}`}
                    className="hover:bg-slate-50/70"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">
                        {formatDeterministicDateTime(row.createdAt)}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">{row.traceId}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{row.userName}</p>
                      <p className="text-[11px] text-slate-500">{row.userRole}</p>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                          row.mode === "REAL"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-indigo-50 text-indigo-700 border-indigo-200"
                        }`}
                      >
                        {row.mode}
                      </span>
                      <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                        {row.model || row.provider}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      {row.toolsUsed.length === 0 ? (
                        <span className="text-slate-400">Ninguna</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {row.toolsUsed.map((t, idx) => (
                            <span
                              key={`${row.traceId}-t-${idx}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] text-slate-700"
                            >
                              <Wrench className="w-2.5 h-2.5 text-slate-400" />
                              {t.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-700">
                      <p>{row.totalTokens} tok</p>
                      <p className="text-slate-500">{row.latencyMs} ms</p>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${getStatusPill(
                          row.status
                        )}`}
                      >
                        {row.status}
                      </span>
                      {row.errorCode && (
                        <p className="font-mono text-[10px] text-rose-700 mt-0.5">
                          {row.errorCode}
                        </p>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
