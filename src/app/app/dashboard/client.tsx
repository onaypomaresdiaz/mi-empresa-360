"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Palette,
  Users,
  Package,
  Store,
  ArrowRight,
  Building2,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  AlertTriangle,
  FileSpreadsheet,
  Receipt,
  RefreshCw,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  BarChart3,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import type { DashboardPayload } from "@/server/dashboard";

interface DashboardClientProps {
  initialData: DashboardPayload;
  company: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    timezone: string;
    primaryColor: string;
    secondaryColor: string;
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

function VariationBadge({
  value,
  testId,
}: {
  value: number | null | undefined;
  testId: string;
}) {
  if (value === null || value === undefined) {
    return (
      <span
        data-testid={testId}
        className="inline-flex items-center text-[11px] font-semibold text-slate-400"
      >
        Sin referencia
      </span>
    );
  }
  const isPositive = value > 0;
  const isNegative = value < 0;
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-0.5 text-[11px] font-bold px-2 py-0.5 rounded-full ${
        isPositive
          ? "bg-emerald-50 text-emerald-700"
          : isNegative
          ? "bg-rose-50 text-rose-700"
          : "bg-slate-100 text-slate-600"
      }`}
    >
      {isPositive ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : isNegative ? (
        <ArrowDownRight className="w-3 h-3" />
      ) : null}
      {isPositive ? `+${value}%` : `${value}%`} vs. periodo ant.
    </span>
  );
}

const PIE_COLORS = ["#2563eb", "#10b981", "#f59e0b", "#6366f1", "#ec4899"];

const METHOD_LABELS: Record<string, string> = {
  CASH: "Efectivo",
  CARD: "Tarjeta",
  TRANSFER: "Transferencia",
  STRIPE: "Online",
};

const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  ENTRY: "Entrada",
  ADJUSTMENT_IN: "Ajuste (+)",
  ADJUSTMENT_OUT: "Ajuste (-)",
  SALE: "Venta",
  SALE_VOID: "Devolución/Anulación",
};

export function DashboardClient({ initialData, company }: DashboardClientProps) {
  const router = useRouter();
  const [data, setData] = useState<DashboardPayload>(initialData);
  const [period, setPeriod] = useState<string>(initialData.period);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadPeriod = useCallback(async (nextPeriod: string) => {
    setPeriod(nextPeriod);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/dashboard?period=${encodeURIComponent(nextPeriod)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "No se pudo actualizar el dashboard");
      }
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión al cargar indicadores");
    } finally {
      setLoading(false);
    }
  }, []);

  const accentColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(company.primaryColor)
    ? company.primaryColor
    : "#2563eb";
  const secondaryColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(company.secondaryColor)
    ? company.secondaryColor
    : "#4f46e5";

  const isOwnerOrAdmin = data.role === "OWNER" || data.role === "ADMIN";
  const isSeller = data.role === "SELLER";
  const isWarehouse = data.role === "WAREHOUSE";

  return (
    <div className="space-y-6">
      {/* Encabezado contextual del negocio activo + selector temporal */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5 flex-wrap">
            <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold tracking-wide uppercase border border-blue-100 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              Empresa Activa
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-100">
              Rol: {data.role}
            </span>
            {isSeller && (
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-medium border border-indigo-100">
                Vista personal de ventas
              </span>
            )}
            {isWarehouse && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs font-medium border border-amber-200">
                Vista operativa de almacén
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {company.name}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Moneda: <span className="font-semibold text-slate-700">{company.currency}</span> • Zona
            horaria: <span className="font-semibold text-slate-700">{company.timezone}</span> •
            Catálogo: <span className="font-mono text-blue-600">/c/{company.slug}</span>
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {!isWarehouse && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="dashboard-period-select"
                className="text-xs font-bold uppercase text-slate-500"
              >
                Periodo:
              </label>
              <select
                id="dashboard-period-select"
                data-testid="dashboard-period-filter"
                value={period}
                disabled={loading}
                onChange={(e) => void loadPeriod(e.target.value)}
                className="px-3.5 py-2 text-sm font-semibold border border-slate-300 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="today">Hoy</option>
                <option value="7d">Últimos 7 días</option>
                <option value="30d">Últimos 30 días</option>
                <option value="month">Mes actual</option>
              </select>
            </div>
          )}

          {isOwnerOrAdmin && (
            <Link
              href="/app/onboarding"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 shadow-xs transition"
            >
              + Nueva Empresa
            </Link>
          )}
        </div>
      </div>

      {/* Recuperación ante errores de conexión (CA-14.6) */}
      {error && (
        <div className="p-5 bg-rose-50 border border-rose-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-rose-800 text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600" />
            <div>
              <p className="font-bold">No pudimos actualizar los indicadores del dashboard</p>
              <p className="text-xs text-rose-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            data-testid="dashboard-error-retry-btn"
            onClick={() => void loadPeriod(period)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 transition self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar
          </button>
        </div>
      )}

      {/* Estado de carga (Skeleton) (CA-14.6) */}
      {loading && (
        <div data-testid="dashboard-skeleton" className="space-y-6 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-28 bg-white border border-slate-200 rounded-2xl p-5">
                <div className="h-3 w-24 bg-slate-200 rounded mb-4" />
                <div className="h-7 w-32 bg-slate-200 rounded mb-3" />
                <div className="h-3 w-28 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-72 bg-white border border-slate-200 rounded-2xl" />
            <div className="h-72 bg-white border border-slate-200 rounded-2xl" />
          </div>
        </div>
      )}

      {/* Estado vacío guiado para empresas nuevas (CA-03.1 & CA-14.6) */}
      {!loading && !error && data.isEmpty && (
        <div
          data-testid="dashboard-empty-state"
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 shadow-xs"
        >
          <div className="max-w-3xl">
            <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mb-6">
              <Sparkles className="w-6 h-6" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Tu empresa está lista para comenzar
            </h2>
            <p className="mt-2 text-slate-600 text-sm sm:text-base leading-relaxed">
              El espacio de <span className="font-semibold text-slate-800">{company.name}</span>{" "}
              ha sido configurado con aislamiento total, cuentas maestras y plan contable inicial.
              Completa estos 4 pasos guiados para activar tus indicadores en tiempo real:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mt-8">
            <div className="group border border-slate-200 rounded-xl p-5 hover:border-blue-400 hover:shadow-sm transition bg-slate-50/50">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-sm">
                  1
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 group-hover:text-blue-600 transition flex items-center gap-2">
                    <Palette className="w-4 h-4 text-indigo-600" />
                    Configura tu Identidad
                  </h3>
                  <p className="text-xs text-slate-500">Logo, colores, impuestos y cotizaciones</p>
                </div>
              </div>
              <Link
                href="/app/configuracion"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Ir a Configuración <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="group border border-slate-200 rounded-xl p-5 hover:border-blue-400 hover:shadow-sm transition bg-slate-50/50">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm">
                  2
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 group-hover:text-blue-600 transition flex items-center gap-2">
                    <Package className="w-4 h-4 text-emerald-600" />
                    Carga tu Catálogo
                  </h3>
                  <p className="text-xs text-slate-500">Productos, servicios y stock inicial</p>
                </div>
              </div>
              <Link
                href="/app/productos"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Registrar Productos <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="group border border-slate-200 rounded-xl p-5 hover:border-blue-400 hover:shadow-sm transition bg-slate-50/50">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-sm">
                  3
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 group-hover:text-blue-600 transition flex items-center gap-2">
                    <Users className="w-4 h-4 text-amber-600" />
                    Invita a tu Equipo
                  </h3>
                  <p className="text-xs text-slate-500">Roles de Administrador, Venta y Almacén</p>
                </div>
              </div>
              <Link
                href="/app/equipo"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Gestionar Equipo <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="group border border-slate-200 rounded-xl p-5 hover:border-blue-400 hover:shadow-sm transition bg-slate-50/50">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm">
                  4
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 group-hover:text-blue-600 transition flex items-center gap-2">
                    <Store className="w-4 h-4 text-blue-600" />
                    Comienza a Vender
                  </h3>
                  <p className="text-xs text-slate-500">Punto de Venta y Catálogo Digital</p>
                </div>
              </div>
              <Link
                href="/app/pos"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Abrir Punto de Venta <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Vista de Almacén (WAREHOUSE): solo inventario y alertas de existencias (CA-14.4) */}
      {!loading && !error && !data.isEmpty && isWarehouse && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Link
              href="/app/inventario"
              data-testid="kpi-low-stock"
              className="bg-white border border-slate-200 hover:border-amber-400 rounded-2xl p-5 shadow-xs transition group"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Alertas de Stock Bajo</span>
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-3xl font-extrabold font-mono text-slate-900 mt-2">
                {data.kpis.lowStockCount ?? 0}
              </p>
              <p className="text-xs text-amber-700 font-semibold mt-2 inline-flex items-center gap-1">
                Ir a Inventario <ArrowRight className="w-3.5 h-3.5" />
              </p>
            </Link>

            <Link
              href="/app/inventario"
              className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 shadow-xs transition"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Productos Controlados</span>
                <Package className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-3xl font-extrabold font-mono text-slate-900 mt-2">
                {data.kpis.trackedProductsCount ?? 0}
              </p>
              <p className="text-xs text-slate-500 mt-2">Con seguimiento de existencias</p>
            </Link>

            <Link
              href="/app/inventario"
              className="bg-white border border-slate-200 hover:border-emerald-400 rounded-2xl p-5 shadow-xs transition"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Unidades en Bodega</span>
                <Layers className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-3xl font-extrabold font-mono text-slate-900 mt-2">
                {data.kpis.totalUnitsInStock ?? 0}
              </p>
              <p className="text-xs text-slate-500 mt-2">Stock físico consolidado</p>
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold uppercase text-slate-800">
                  Productos por Reponer
                </h2>
                <Link
                  href="/app/inventario"
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Gestionar stock →
                </Link>
              </div>
              {data.lowStockProducts && data.lowStockProducts.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {data.lowStockProducts.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-semibold text-slate-900">{p.name}</p>
                        <p className="text-xs font-mono text-slate-500">{p.sku}</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold font-mono">
                        {p.currentStock} / mín. {p.minStock}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 py-6 text-center">
                  Todos los productos se encuentran sobre el stock mínimo.
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
              <h2 className="text-sm font-bold uppercase text-slate-800 mb-4">
                Últimos Movimientos de Kárdex
              </h2>
              {data.recentMovements && data.recentMovements.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {data.recentMovements.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-semibold text-slate-900">{m.productName}</p>
                        <p className="text-xs text-slate-500">
                          {MOVEMENT_TYPE_LABELS[m.type] || m.type} ·{" "}
                          {new Date(m.createdAt).toLocaleDateString("es-ES")}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-bold text-xs ${
                          m.quantity >= 0 ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {m.quantity >= 0 ? `+${m.quantity}` : m.quantity} (queda {m.resultingStock})
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 py-6 text-center">
                  Aún no se registran movimientos en el kárdex.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vista OWNER / ADMIN / SELLER (CA-14.1 a CA-14.5) */}
      {!loading && !error && !data.isEmpty && !isWarehouse && (
        <div className="space-y-6">
          {/* Tarjetas KPI interactivas con navegación cruzada */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Link
              href="/app/ventas"
              data-testid="kpi-sales-total"
              className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 shadow-xs transition group"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>{isSeller ? "Mis Ventas del Periodo" : "Ventas Netas Confirmadas"}</span>
                <DollarSign className="w-4 h-4" style={{ color: accentColor }} />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 mt-2">
                {formatMoney(data.kpis.salesTotal ?? 0, company.currency)}
              </p>
              <div className="mt-2.5 flex items-center justify-between">
                <VariationBadge
                  value={data.kpis.salesTotalVariation}
                  testId="kpi-variation-sales-total"
                />
                <span className="text-xs font-semibold text-blue-600 opacity-0 group-hover:opacity-100 transition">
                  Ver ventas →
                </span>
              </div>
            </Link>

            <Link
              href="/app/ventas"
              data-testid="kpi-sales-count"
              className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 shadow-xs transition group"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>{isSeller ? "Mis Operaciones" : "Cantidad de Ventas"}</span>
                <ShoppingBag className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 mt-2">
                {data.kpis.salesCount ?? 0}
              </p>
              <div className="mt-2.5 flex items-center justify-between">
                <VariationBadge
                  value={data.kpis.salesCountVariation}
                  testId="kpi-variation-sales-count"
                />
                <span className="text-xs font-semibold text-blue-600 opacity-0 group-hover:opacity-100 transition">
                  Historial →
                </span>
              </div>
            </Link>

            <Link
              href="/app/ventas"
              data-testid="kpi-avg-ticket"
              className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 shadow-xs transition group"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Ticket Promedio</span>
                <BarChart3 className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 mt-2">
                {formatMoney(data.kpis.avgTicket ?? 0, company.currency)}
              </p>
              <div className="mt-2.5">
                <VariationBadge
                  value={data.kpis.avgTicketVariation}
                  testId="kpi-variation-avg-ticket"
                />
              </div>
            </Link>

            {isOwnerOrAdmin && (
              <Link
                href={`/app/finanzas?period=${period}`}
                data-testid="kpi-operating-result"
                className="bg-white border border-slate-200 hover:border-emerald-400 rounded-2xl p-5 shadow-xs transition group"
              >
                <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                  <span>Resultado Operativo</span>
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                </div>
                <p
                  className={`text-2xl sm:text-3xl font-extrabold font-mono mt-2 ${
                    (data.kpis.operatingResult ?? 0) >= 0 ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {formatMoney(data.kpis.operatingResult ?? 0, company.currency)}
                </p>
                <div className="mt-2.5 flex items-center justify-between">
                  <VariationBadge
                    value={data.kpis.operatingResultVariation}
                    testId="kpi-variation-operating-result"
                  />
                  <span className="text-xs font-semibold text-emerald-700 opacity-0 group-hover:opacity-100 transition">
                    Finanzas →
                  </span>
                </div>
              </Link>
            )}

            {isOwnerOrAdmin && (
              <Link
                href="/app/inventario"
                data-testid="kpi-low-stock"
                className="bg-white border border-slate-200 hover:border-amber-400 rounded-2xl p-5 shadow-xs transition group"
              >
                <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                  <span>Alertas de Stock Bajo</span>
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 mt-2">
                  {data.kpis.lowStockCount ?? 0}
                </p>
                <p className="text-xs text-slate-500 mt-2.5">
                  Productos en o por debajo del mínimo ·{" "}
                  <span className="text-amber-700 font-semibold">Revisar →</span>
                </p>
              </Link>
            )}

            <Link
              href="/app/cotizaciones"
              data-testid="kpi-open-quotes"
              className="bg-white border border-slate-200 hover:border-indigo-400 rounded-2xl p-5 shadow-xs transition group"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Cotizaciones Abiertas</span>
                <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 mt-2">
                {data.kpis.openQuotesCount ?? 0}
              </p>
              <p className="text-xs text-slate-500 mt-2.5">
                Vigentes pendientes de conversión ·{" "}
                <span className="text-indigo-700 font-semibold">Gestionar →</span>
              </p>
            </Link>

            <Link
              href="/app/pedidos"
              data-testid="kpi-pending-orders"
              className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 shadow-xs transition group"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Pedidos Online Pendientes</span>
                <ShoppingBag className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 mt-2">
                {data.kpis.pendingOrdersCount ?? 0}
              </p>
              <p className="text-xs text-slate-500 mt-2.5">
                Recibidos, confirmados o listos ·{" "}
                <span className="text-blue-700 font-semibold">Atender →</span>
              </p>
            </Link>
          </div>

          {/* Gráficos interactivos Recharts (CA-14.2 y CA-14.3) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Gráfico 1: Ventas por día */}
            <div
              data-testid="chart-sales-by-day"
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Ventas por Día</h2>
                  <p className="text-xs text-slate-500">Evolución diaria de ventas confirmadas</p>
                </div>
                <Link
                  href="/app/ventas"
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Ver historial →
                </Link>
              </div>
              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height={250} minWidth={220}>
                  <AreaChart
                    data={data.charts.salesByDay || []}
                    onClick={() => router.push("/app/ventas")}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: unknown) => [
                        formatMoney(Number(val) || 0, company.currency),
                        "Ventas",
                      ]}
                    />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Ventas"
                      stroke={accentColor}
                      fill={accentColor}
                      fillOpacity={0.18}
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Gráfico 2: Ingresos vs Gastos (exclusivo OWNER / ADMIN) */}
            {isOwnerOrAdmin && (
              <div
                data-testid="chart-income-vs-expense"
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs"
              >
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Ingresos vs. Gastos</h2>
                    <p className="text-xs text-slate-500">
                      Comparativa diaria neta de flujos financieros
                    </p>
                  </div>
                  <Link
                    href={`/app/finanzas?period=${period}`}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Ir a Finanzas →
                  </Link>
                </div>
                <div className="w-full h-64">
                  <ResponsiveContainer width="100%" height={250} minWidth={220}>
                    <BarChart
                      data={data.charts.incomeVsExpense || []}
                      onClick={() => router.push(`/app/finanzas?period=${period}`)}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(val: unknown, name: unknown) => [
                          formatMoney(Number(val) || 0, company.currency),
                          String(name || ""),
                        ]}
                      />
                      <Legend />
                      <Bar dataKey="income" name="Ingresos" fill="#10b981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="expense" name="Gastos" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Gráfico 3: Top Productos */}
            <div
              data-testid="chart-top-products"
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Top Productos y Servicios</h2>
                  <p className="text-xs text-slate-500">Mayores ingresos en el periodo</p>
                </div>
                <Link
                  href="/app/productos"
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Ver catálogo →
                </Link>
              </div>
              {data.charts.topProducts && data.charts.topProducts.length > 0 ? (
                <div className="w-full h-64">
                  <ResponsiveContainer width="100%" height={250} minWidth={220}>
                    <BarChart
                      layout="vertical"
                      data={data.charts.topProducts}
                      margin={{ left: 10, right: 16 }}
                      onClick={() => router.push("/app/productos")}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={120}
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip
                        formatter={(val: unknown) => [
                          formatMoney(Number(val) || 0, company.currency),
                          "Ingresos",
                        ]}
                      />
                      <Legend />
                      <Bar
                        dataKey="revenue"
                        name="Ingresos"
                        fill={secondaryColor}
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  Sin ventas confirmadas en este periodo para calcular ranking.
                </div>
              )}
            </div>

            {/* Gráfico 4: Métodos de Pago */}
            <div
              data-testid="chart-payment-methods"
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Métodos de Cobro</h2>
                  <p className="text-xs text-slate-500">Distribución de ventas confirmadas</p>
                </div>
                <Link
                  href="/app/ventas"
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Filtrar ventas →
                </Link>
              </div>
              {data.charts.paymentMethods && data.charts.paymentMethods.length > 0 ? (
                <div className="w-full h-64">
                  <ResponsiveContainer width="100%" height={250} minWidth={220}>
                    <PieChart>
                      <Pie
                        data={data.charts.paymentMethods}
                        dataKey="total"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        outerRadius={82}
                        innerRadius={44}
                        paddingAngle={3}
                        onClick={() => router.push("/app/ventas")}
                      >
                        {data.charts.paymentMethods.map((entry, idx) => (
                          <Cell
                            key={entry.method}
                            fill={PIE_COLORS[idx % PIE_COLORS.length]}
                            cursor="pointer"
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: unknown) => [
                          formatMoney(Number(val) || 0, company.currency),
                          "Total",
                        ]}
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  Sin cobros confirmados en este periodo.
                </div>
              )}
            </div>
          </div>

          {/* Ventas recientes */}
          <div
            data-testid="dashboard-recent-sales"
            className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  {isSeller ? "Mis Ventas Recientes" : "Ventas Recientes"}
                </h2>
              </div>
              <Link
                href="/app/ventas"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Ver todas →
              </Link>
            </div>

            {data.recentSales && data.recentSales.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                      <th className="py-3 px-4">Nº Venta</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4">Fecha</th>
                      <th className="py-3 px-4">Método</th>
                      <th className="py-3 px-4 text-center">Estado</th>
                      <th className="py-3 px-4 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentSales.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-xs">
                          <Link
                            href={`/app/ventas/${s.id}`}
                            className="text-blue-700 hover:underline"
                          >
                            {s.saleNumber}
                          </Link>
                        </td>
                        <td className="py-3 px-4 text-slate-800">{s.customerName}</td>
                        <td className="py-3 px-4 text-xs text-slate-500">
                          {new Date(s.createdAt).toLocaleString("es-ES")}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {METHOD_LABELS[s.paymentMethod] || s.paymentMethod}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                              s.status === "CONFIRMED"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-rose-50 text-rose-700 border border-rose-200"
                            }`}
                          >
                            {s.status === "CONFIRMED" ? "Confirmada" : "Anulada"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          <span className={s.status === "VOIDED" ? "line-through text-slate-400" : ""}>
                            {formatMoney(s.total, company.currency)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                Aún no se registran ventas en esta empresa.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
