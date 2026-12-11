"use client";

import { useState, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  TrendingUp,
  Plus,
  Tags,
  Pencil,
  Trash2,
  Lock,
  AlertCircle,
  CheckCircle2,
  X,
  ArrowUpCircle,
  ArrowDownCircle,
  Wallet,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

export interface FinanceTransactionRow {
  id: string;
  type: "INCOME" | "EXPENSE";
  origin: "SALE" | "SALE_VOID" | "MANUAL" | "ONLINE_ORDER";
  isManual: boolean;
  amount: number;
  description: string;
  occurredAt: string;
  createdAt: string;
  categoryId: string;
  categoryName: string;
  categoryNature: string;
  userName: string;
  saleId: string | null;
  saleNumber: string | null;
  saleStatus: string | null;
}

export interface FinanceCategoryRow {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE";
  nature: "OPERATING" | "INVENTORY_PURCHASE" | "OTHER";
  isSystem: boolean;
}

export interface OperatingResultsData {
  netSales: number;
  costOfSales: number;
  grossMargin: number;
  operatingExpenses: number;
  operatingResult: number;
  manualIncome: number;
  inventoryPurchases: number;
  otherExpenses: number;
  totalInflows: number;
  totalOutflows: number;
  netCashflow: number;
  confirmedSalesCount: number;
  voidedSalesCount: number;
}

interface FinanceClientProps {
  initialTransactions: FinanceTransactionRow[];
  initialTotal: number;
  initialResults: OperatingResultsData;
  initialCategories: FinanceCategoryRow[];
  initialFilters: {
    period: string;
    type: string;
    categoryId: string;
  };
  company: {
    id: string;
    name: string;
    currency: string;
    primaryColor: string;
  };
}

function getContrastTextColor(hexColor: string): string {
  const clean = hexColor.replace("#", "");
  if (clean.length !== 6 && clean.length !== 3) return "#ffffff";
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#0f172a" : "#ffffff";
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

function getTodayInputStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const ORIGIN_LABELS: Record<string, { label: string; className: string }> = {
  SALE: { label: "Venta (Automático)", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  SALE_VOID: {
    label: "Anulación (Contraasiento)",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  ONLINE_ORDER: {
    label: "Pedido Online (Automático)",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  MANUAL: { label: "Manual", className: "bg-slate-100 text-slate-700 border-slate-200" },
};

const NATURE_LABELS: Record<string, string> = {
  OPERATING: "Operativo",
  INVENTORY_PURCHASE: "Compra de inventario",
  OTHER: "Otros",
};

export function FinanceClient({
  initialTransactions,
  initialTotal,
  initialResults,
  initialCategories,
  initialFilters,
  company,
}: FinanceClientProps) {
  const [transactions, setTransactions] = useState<FinanceTransactionRow[]>(initialTransactions);
  const [total, setTotal] = useState<number>(initialTotal);
  const [page, setPage] = useState<number>(1);
  const pageSize = 25;

  const [results, setResults] = useState<OperatingResultsData>(initialResults);
  const [categories, setCategories] = useState<FinanceCategoryRow[]>(initialCategories);

  const [periodFilter, setPeriodFilter] = useState<string>(initialFilters.period);
  const [typeFilter, setTypeFilter] = useState<string>(initialFilters.type);
  const [categoryFilter, setCategoryFilter] = useState<string>(initialFilters.categoryId);

  const [loading, setLoading] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Modal de movimiento manual (Crear / Editar)
  const [showTxModal, setShowTxModal] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txType, setTxType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [txCategoryId, setTxCategoryId] = useState<string>("");
  const [txAmount, setTxAmount] = useState<string>("");
  const [txDate, setTxDate] = useState<string>(() => getTodayInputStr());
  const [txDescription, setTxDescription] = useState<string>("");
  const [savingTx, setSavingTx] = useState(false);
  const [txModalError, setTxModalError] = useState<string | null>(null);

  // Modal de categorías financieras
  const [showCatModal, setShowCatModal] = useState(false);
  const [catName, setCatName] = useState("");
  const [catType, setCatType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [catNature, setCatNature] = useState<"OPERATING" | "INVENTORY_PURCHASE" | "OTHER">("OPERATING");
  const [savingCat, setSavingCat] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);

  const primaryTextColor = getContrastTextColor(company.primaryColor);

  const categoriesForTxType = useMemo(
    () => categories.filter((c) => c.type === txType && !(c.isSystem && c.name.toLowerCase() === "ventas")),
    [categories, txType]
  );

  const fetchFinanceData = useCallback(
    async (opts: { period: string; type: string; categoryId: string; page: number }) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        qs.set("period", opts.period);
        if (opts.type && opts.type !== "ALL") qs.set("type", opts.type);
        if (opts.categoryId && opts.categoryId !== "ALL") qs.set("categoryId", opts.categoryId);
        qs.set("page", String(opts.page));
        qs.set("pageSize", String(pageSize));

        const res = await fetch(`/api/v1/finance/transactions?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al consultar finanzas");

        setTransactions(data.transactions || []);
        setTotal(data.pagination?.total ?? 0);
        setPage(data.pagination?.page ?? opts.page);
        if (data.results) setResults(data.results);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Error de conexión");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const handleOpenCreateTx = () => {
    setEditingTxId(null);
    const defaultType: "INCOME" | "EXPENSE" = "EXPENSE";
    setTxType(defaultType);
    const firstExp = categories.find((c) => c.type === defaultType);
    setTxCategoryId(firstExp?.id ?? "");
    setTxAmount("");
    setTxDate(getTodayInputStr());
    setTxDescription("");
    setTxModalError(null);
    setShowTxModal(true);
  };

  const handleOpenEditTx = (tx: FinanceTransactionRow) => {
    if (!tx.isManual) return;
    setEditingTxId(tx.id);
    setTxType(tx.type);
    setTxCategoryId(tx.categoryId);
    setTxAmount(tx.amount.toFixed(2));
    setTxDate(tx.occurredAt.slice(0, 10));
    setTxDescription(tx.description);
    setTxModalError(null);
    setShowTxModal(true);
  };

  const handleTxTypeChange = (nextType: "INCOME" | "EXPENSE") => {
    setTxType(nextType);
    const validForType = categories.filter(
      (c) => c.type === nextType && !(c.isSystem && c.name.toLowerCase() === "ventas")
    );
    setTxCategoryId(validForType[0]?.id ?? "");
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxModalError(null);
    const parsedAmt = parseFloat(txAmount);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setTxModalError("Ingrese un monto válido mayor a 0.");
      return;
    }
    if (!txCategoryId) {
      setTxModalError("Seleccione una categoría financiera.");
      return;
    }

    setSavingTx(true);
    try {
      const url = editingTxId
        ? `/api/v1/finance/transactions/${editingTxId}`
        : "/api/v1/finance/transactions";
      const method = editingTxId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: txType,
          categoryId: txCategoryId,
          amount: parsedAmt,
          occurredAt: txDate,
          description: txDescription.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar el movimiento");

      setShowTxModal(false);
      showToastMsg(
        editingTxId
          ? "Movimiento financiero actualizado correctamente."
          : "Movimiento financiero registrado correctamente."
      );
      await fetchFinanceData({
        period: periodFilter,
        type: typeFilter,
        categoryId: categoryFilter,
        page: 1,
      });
    } catch (err: unknown) {
      setTxModalError(err instanceof Error ? err.message : "Error de conexión");
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTx = async (tx: FinanceTransactionRow) => {
    if (!tx.isManual) return;
    setError(null);
    try {
      const res = await fetch(`/api/v1/finance/transactions/${tx.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo eliminar el movimiento");

      showToastMsg("Movimiento manual eliminado correctamente.");
      await fetchFinanceData({
        period: periodFilter,
        type: typeFilter,
        categoryId: categoryFilter,
        page,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al eliminar movimiento");
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);
    if (catName.trim().length < 2) {
      setCatError("Ingrese un nombre válido para la categoría.");
      return;
    }
    setSavingCat(true);
    try {
      const res = await fetch("/api/v1/finance/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: catName.trim(),
          type: catType,
          nature: catNature,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo crear la categoría");

      setCategories((prev) => [...prev, data.category]);
      setCatName("");
      showToastMsg(`Categoría "${data.category.name}" creada correctamente.`);
    } catch (err: unknown) {
      setCatError(err instanceof Error ? err.message : "Error al crear categoría");
    } finally {
      setSavingCat(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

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
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <TrendingUp className="w-7 h-7" style={{ color: company.primaryColor }} />
            Gestión Financiera
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Ingresos automáticos de ventas, contraasientos de anulaciones, gastos operativos y resultado de{" "}
            <span className="font-semibold text-slate-800">{company.name}</span>.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            data-testid="finance-categories-btn"
            onClick={() => {
              setCatError(null);
              setShowCatModal(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition shadow-xs"
          >
            <Tags className="w-4 h-4" />
            Categorías
          </button>
          <button
            type="button"
            data-testid="finance-new-btn"
            onClick={handleOpenCreateTx}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold shadow-xs transition hover:opacity-95"
            style={{ backgroundColor: company.primaryColor, color: primaryTextColor }}
          >
            <Plus className="w-4 h-4" />
            Nuevo Movimiento
          </button>
        </div>
      </div>

      {/* Estado de Resultados Operativo + Flujo de Caja Neto (CA-13.4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-slate-500">Ventas Netas</p>
          <p
            data-testid="results-net-sales"
            className="text-xl font-extrabold font-mono text-slate-900 mt-2"
          >
            {formatMoney(results.netSales, company.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {results.confirmedSalesCount} confirmadas
            {results.voidedSalesCount > 0 ? ` · ${results.voidedSalesCount} anuladas` : ""}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-slate-500">− Costo de Ventas</p>
          <p
            data-testid="results-cost-of-sales"
            className="text-xl font-extrabold font-mono text-rose-700 mt-2"
          >
            {formatMoney(results.costOfSales, company.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Costo snapshot de ítems</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-slate-500">= Margen Bruto</p>
          <p
            data-testid="results-gross-margin"
            className="text-xl font-extrabold font-mono text-blue-700 mt-2"
          >
            {formatMoney(results.grossMargin, company.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {results.netSales > 0
              ? `${((results.grossMargin / results.netSales) * 100).toFixed(1)}% margen`
              : "0.0% margen"}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-slate-500">− Gastos Operativos</p>
          <p
            data-testid="results-operating-expenses"
            className="text-xl font-extrabold font-mono text-amber-700 mt-2"
          >
            {formatMoney(results.operatingExpenses, company.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Categorías operativas</p>
        </div>

        <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-slate-700">= Resultado Operativo</p>
          <p
            data-testid="results-operating-result"
            className={`text-xl font-extrabold font-mono mt-2 ${
              results.operatingResult >= 0 ? "text-emerald-700" : "text-rose-700"
            }`}
          >
            {formatMoney(results.operatingResult, company.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Margen − Gastos op.</p>
        </div>

        <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-slate-300 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
            Flujo de Caja Neto
          </p>
          <p
            data-testid="cashflow-net"
            className={`text-xl font-extrabold font-mono mt-2 ${
              results.netCashflow >= 0 ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {formatMoney(results.netCashflow, company.currency)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Entradas − Todas las salidas
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Periodo</label>
          <select
            data-testid="finance-filter-period"
            value={periodFilter}
            onChange={(e) => {
              const val = e.target.value;
              setPeriodFilter(val);
              void fetchFinanceData({
                period: val,
                type: typeFilter,
                categoryId: categoryFilter,
                page: 1,
              });
            }}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="today">Hoy</option>
            <option value="7d">Últimos 7 días</option>
            <option value="30d">Últimos 30 días</option>
            <option value="month">Mes actual</option>
            <option value="all">Todo el histórico</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Tipo</label>
          <select
            data-testid="finance-filter-type"
            value={typeFilter}
            onChange={(e) => {
              const val = e.target.value;
              setTypeFilter(val);
              void fetchFinanceData({
                period: periodFilter,
                type: val,
                categoryId: categoryFilter,
                page: 1,
              });
            }}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Ingresos y Gastos</option>
            <option value="INCOME">Solo Ingresos</option>
            <option value="EXPENSE">Solo Gastos</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Categoría</label>
          <select
            data-testid="finance-filter-category"
            value={categoryFilter}
            onChange={(e) => {
              const val = e.target.value;
              setCategoryFilter(val);
              void fetchFinanceData({
                period: periodFilter,
                type: typeFilter,
                categoryId: val,
                page: 1,
              });
            }}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.type === "INCOME" ? "Ingreso" : "Gasto"})
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabla de movimientos */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table data-testid="finance-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <th className="py-3.5 px-4">Fecha</th>
                <th className="py-3.5 px-4">Tipo</th>
                <th className="py-3.5 px-4">Categoría</th>
                <th className="py-3.5 px-4">Descripción</th>
                <th className="py-3.5 px-4">Origen</th>
                <th className="py-3.5 px-4 text-right">Monto</th>
                <th className="py-3.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Actualizando movimientos financieros...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <TrendingUp className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      No hay movimientos financieros en este periodo.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Las ventas registradas en POS y los gastos manuales aparecerán automáticamente aquí.
                    </p>
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const originBadge = ORIGIN_LABELS[tx.origin] || ORIGIN_LABELS.MANUAL;
                  return (
                    <tr
                      key={tx.id}
                      data-testid={`finance-row-${tx.id}`}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {new Date(tx.occurredAt).toLocaleDateString("es-ES")}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {tx.type === "INCOME" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                            Ingreso
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                            <ArrowDownCircle className="w-3.5 h-3.5" />
                            Gasto
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-xs font-semibold text-slate-900">{tx.categoryName}</p>
                        <p className="text-[11px] text-slate-500">
                          {NATURE_LABELS[tx.categoryNature] || tx.categoryNature}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-sm text-slate-800 max-w-xs">
                        <p className="truncate" title={tx.description}>
                          {tx.description}
                        </p>
                        {tx.saleId && tx.saleNumber && (
                          <Link
                            href={`/app/ventas/${tx.saleId}`}
                            className="text-[11px] font-mono text-blue-600 hover:underline"
                          >
                            Ver {tx.saleNumber}
                          </Link>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          data-testid={`finance-row-source-${tx.id}`}
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${originBadge.className}`}
                        >
                          {originBadge.label}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono font-bold whitespace-nowrap ${
                          tx.type === "INCOME" ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {tx.type === "INCOME" ? "+" : "-"}
                        {formatMoney(tx.amount, company.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {tx.isManual ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              data-testid={`finance-edit-btn-${tx.id}`}
                              onClick={() => handleOpenEditTx(tx)}
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 transition"
                              title="Editar movimiento manual"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              data-testid={`finance-delete-btn-${tx.id}`}
                              onClick={() => void handleDeleteTx(tx)}
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition"
                              title="Eliminar movimiento manual"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400"
                            title="Los asientos automáticos de ventas y anulaciones son inmutables"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Inmutable
                          </span>
                        )}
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
              Página <strong>{page}</strong> de <strong>{totalPages}</strong> ({total} movimientos)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() =>
                  void fetchFinanceData({
                    period: periodFilter,
                    type: typeFilter,
                    categoryId: categoryFilter,
                    page: page - 1,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() =>
                  void fetchFinanceData({
                    period: periodFilter,
                    type: typeFilter,
                    categoryId: categoryFilter,
                    page: page + 1,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Crear / Editar Movimiento Manual */}
      {showTxModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingTxId ? "Editar Movimiento Manual" : "Nuevo Movimiento Financiero"}
              </h2>
              <button
                type="button"
                onClick={() => setShowTxModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTx} className="p-6 space-y-4">
              {txModalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{txModalError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Tipo *
                  </label>
                  <select
                    data-testid="finance-type-select"
                    value={txType}
                    onChange={(e) => handleTxTypeChange(e.target.value as "INCOME" | "EXPENSE")}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="EXPENSE">Gasto</option>
                    <option value="INCOME">Ingreso</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Fecha *
                  </label>
                  <input
                    type="date"
                    data-testid="finance-date-input"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Categoría *
                </label>
                <select
                  data-testid="finance-category-select"
                  value={txCategoryId}
                  onChange={(e) => setTxCategoryId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  <option value="">Seleccione una categoría...</option>
                  {categoriesForTxType.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({NATURE_LABELS[c.nature] || c.nature})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Monto ({company.currency}) *
                </label>
                <input
                  type="number"
                  data-testid="finance-amount-input"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Descripción *
                </label>
                <input
                  type="text"
                  data-testid="finance-description-input"
                  required
                  placeholder="Ej: Pago mensual de alquiler de local"
                  value={txDescription}
                  onChange={(e) => setTxDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={savingTx}
                  onClick={() => setShowTxModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="finance-save-btn"
                  disabled={savingTx}
                  className="px-4 py-2 rounded-xl text-sm font-semibold shadow-xs hover:opacity-95 disabled:opacity-60"
                  style={{ backgroundColor: company.primaryColor, color: primaryTextColor }}
                >
                  {savingTx ? "Guardando..." : "Guardar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Categorías Financieras */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Categorías Financieras</h2>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              <form onSubmit={handleCreateCategory} className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-bold uppercase text-slate-700">Nueva categoría personalizada</p>
                {catError && (
                  <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                    {catError}
                  </p>
                )}
                <input
                  type="text"
                  data-testid="finance-category-name-input"
                  placeholder="Ej: Servicios Públicos, Logística..."
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    data-testid="finance-category-type-select"
                    value={catType}
                    onChange={(e) => setCatType(e.target.value as "INCOME" | "EXPENSE")}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="EXPENSE">Gasto</option>
                    <option value="INCOME">Ingreso</option>
                  </select>
                  <select
                    data-testid="finance-category-nature-select"
                    value={catNature}
                    onChange={(e) =>
                      setCatNature(e.target.value as "OPERATING" | "INVENTORY_PURCHASE" | "OTHER")
                    }
                    className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="OPERATING">Operativo</option>
                    <option value="INVENTORY_PURCHASE">Compra de inventario</option>
                    <option value="OTHER">Otros</option>
                  </select>
                </div>
                <button
                  type="submit"
                  data-testid="finance-category-save-btn"
                  disabled={savingCat}
                  className="w-full py-2 rounded-xl text-sm font-semibold shadow-xs hover:opacity-95 disabled:opacity-60"
                  style={{ backgroundColor: company.primaryColor, color: primaryTextColor }}
                >
                  {savingCat ? "Creando..." : "Crear Categoría"}
                </button>
              </form>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase text-slate-500">
                  Categorías activas ({categories.length})
                </p>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {categories.map((cat) => (
                    <div
                      key={cat.id}
                      className="px-4 py-2.5 flex items-center justify-between text-sm bg-white"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{cat.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {NATURE_LABELS[cat.nature] || cat.nature}
                          {cat.isSystem ? " · Sistema" : ""}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          cat.type === "INCOME"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {cat.type === "INCOME" ? "Ingreso" : "Gasto"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
