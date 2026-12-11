"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Layers,
  ArrowDownToLine,
  SlidersHorizontal,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  Package,
  History,
  Lock,
} from "lucide-react";

interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  categoryName: string | null;
  price: number;
  cost?: number;
  currentStock: number;
  minStock: number;
  isLowStock: boolean;
  imageUrl: string | null;
}

interface MovementItem {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  type: "ENTRY" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "SALE" | "SALE_VOID";
  quantity: number;
  resultingStock: number;
  unitCost?: number | null;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  userName: string;
  createdAt: string;
}

interface InventoryClientProps {
  initialItems: InventoryItem[];
  initialMovements: MovementItem[];
  initialLowStockCount: number;
  canManage: boolean;
  role: string;
  company: {
    id: string;
    name: string;
    currency: string;
    primaryColor: string;
  };
}

function getReadableTextColor(hex: string): string {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = parseInt(full.substring(0, 2), 16) || 37;
  const g = parseInt(full.substring(2, 4), 16) || 99;
  const b = parseInt(full.substring(4, 6), 16) || 235;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65 ? "#0f172a" : "#ffffff";
}

function formatMovementType(type: MovementItem["type"]): { label: string; badgeClass: string } {
  switch (type) {
    case "ENTRY":
      return { label: "Entrada", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "ADJUSTMENT_IN":
      return { label: "Ajuste (+)", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" };
    case "ADJUSTMENT_OUT":
      return { label: "Ajuste (-)", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" };
    case "SALE":
      return { label: "Venta", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" };
    case "SALE_VOID":
      return { label: "Anulación", badgeClass: "bg-purple-50 text-purple-700 border-purple-200" };
  }
}

export function InventoryClient({
  initialItems,
  initialMovements,
  initialLowStockCount,
  canManage,
  company,
}: InventoryClientProps) {
  const brandText = getReadableTextColor(company.primaryColor || "#2563eb");

  const [items, setItems] = useState<InventoryItem[]>(initialItems);
  const [movements, setMovements] = useState<MovementItem[]>(initialMovements);
  const [lowStockCount, setLowStockCount] = useState<number>(initialLowStockCount);

  // Filtros del kárdex
  const [filterProduct, setFilterProduct] = useState<string>("ALL");
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  const [loadingMovements, setLoadingMovements] = useState<boolean>(false);

  // Modal de movimiento
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<"ENTRY" | "ADJUST">("ENTRY");
  const [productId, setProductId] = useState<string>(initialItems[0]?.id || "");
  const [movementType, setMovementType] = useState<"ENTRY" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT">("ENTRY");
  const [qty, setQty] = useState<string>("1");
  const [unitCost, setUnitCost] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [movementError, setMovementError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Feedback global
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const showSuccess = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  const fetchInventory = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/inventory");
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.items || []);
      if (typeof data.lowStockCount === "number") {
        setLowStockCount(data.lowStockCount);
        window.dispatchEvent(
          new CustomEvent("inventory:updated", { detail: { lowStockCount: data.lowStockCount } })
        );
      }
    } catch {
      // Silencioso
    }
  }, []);

  const fetchMovements = useCallback(async () => {
    setLoadingMovements(true);
    try {
      const params = new URLSearchParams();
      if (filterProduct !== "ALL") params.set("productId", filterProduct);
      if (filterType !== "ALL") params.set("type", filterType);
      if (filterDateFrom) params.set("dateFrom", filterDateFrom);
      if (filterDateTo) params.set("dateTo", filterDateTo);

      const res = await fetch(`/api/v1/inventory/movements?${params.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setMovements(data.movements || []);
    } catch {
      // Silencioso
    } finally {
      setLoadingMovements(false);
    }
  }, [filterProduct, filterType, filterDateFrom, filterDateTo]);

  const [hasFiltered, setHasFiltered] = useState(false);
  useEffect(() => {
    if (!hasFiltered) return;
    fetchMovements();
  }, [filterProduct, filterType, filterDateFrom, filterDateTo, hasFiltered, fetchMovements]);

  const openEntryModal = (preselectedProductId?: string) => {
    setModalMode("ENTRY");
    setMovementType("ENTRY");
    setProductId(preselectedProductId || items[0]?.id || "");
    setQty("1");
    setUnitCost("");
    setReason("");
    setMovementError(null);
    setIsModalOpen(true);
  };

  const openAdjustModal = (preselectedProductId?: string) => {
    setModalMode("ADJUST");
    setMovementType("ADJUSTMENT_OUT");
    setProductId(preselectedProductId || items[0]?.id || "");
    setQty("1");
    setUnitCost("");
    setReason("");
    setMovementError(null);
    setIsModalOpen(true);
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setMovementError(null);

    if (!productId) {
      setMovementError("Seleccione un producto con control de stock");
      return;
    }

    const parsedQty = Number(qty);
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setMovementError("La cantidad debe ser un número entero mayor a 0");
      return;
    }

    if ((movementType === "ADJUSTMENT_IN" || movementType === "ADJUSTMENT_OUT") && !reason.trim()) {
      setMovementError("El motivo es obligatorio para registrar un ajuste manual de inventario");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        productId,
        type: movementType,
        quantity: parsedQty,
        reason: reason.trim() || undefined,
      };
      if (movementType === "ENTRY" && unitCost !== "") {
        payload.unitCost = Number(unitCost);
      }

      const res = await fetch("/api/v1/inventory/movements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setMovementError(data.error || "No fue posible registrar el movimiento");
        return;
      }

      setIsModalOpen(false);
      showSuccess(
        movementType === "ENTRY"
          ? `Entrada registrada. Nuevo stock: ${data.productStock.currentStock} u.`
          : `Ajuste aplicado. Nuevo stock: ${data.productStock.currentStock} u.`
      );

      await Promise.all([fetchInventory(), fetchMovements()]);
    } catch {
      setMovementError("Error de conexión al registrar el movimiento");
    } finally {
      setSubmitting(false);
    }
  };

  const totalUnits = items.reduce((acc, i) => acc + i.currentStock, 0);

  return (
    <div className="space-y-8">
      {/* Toast de éxito */}
      {successMessage && (
        <div
          data-testid="toast-success"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl font-medium text-sm"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shadow-xs"
              style={{ backgroundColor: company.primaryColor, color: brandText }}
            >
              <Layers className="w-5 h-5" />
            </span>
            Inventario y Kárdex de Existencias
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Control de existencias, alertas de stock mínimo y trazabilidad inmutable para{" "}
            <span className="font-semibold text-slate-800">{company.name}</span>.
          </p>
        </div>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="inventory-entry-btn"
              disabled={items.length === 0}
              onClick={() => openEntryModal()}
              style={{ backgroundColor: company.primaryColor, color: brandText }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-40 shadow-xs transition"
            >
              <ArrowDownToLine className="w-4 h-4" />
              Registrar Entrada
            </button>
            <button
              type="button"
              data-testid="inventory-adjust-btn"
              disabled={items.length === 0}
              onClick={() => openAdjustModal()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-800 rounded-xl text-sm font-semibold hover:bg-slate-50 disabled:opacity-40 shadow-xs transition"
            >
              <SlidersHorizontal className="w-4 h-4 text-slate-600" />
              Registrar Ajuste
            </button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold border border-slate-200">
            <Lock className="w-3.5 h-3.5" />
            Modo solo lectura
          </span>
        )}
      </div>

      {/* Indicadores KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Productos Controlados
          </p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{items.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Unidades en Existencia
          </p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{totalUnits}</p>
        </div>
        <div
          className={`border rounded-2xl p-5 shadow-xs ${
            lowStockCount > 0
              ? "bg-amber-50/70 border-amber-200"
              : "bg-white border-slate-200"
          }`}
        >
          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
            <AlertTriangle
              className={`w-4 h-4 ${lowStockCount > 0 ? "text-amber-600" : "text-slate-400"}`}
            />
            Alertas de Stock Bajo
          </p>
          <p
            className={`text-2xl font-extrabold mt-1 ${
              lowStockCount > 0 ? "text-amber-700" : "text-emerald-700"
            }`}
          >
            {lowStockCount}
          </p>
        </div>
      </div>

      {/* Tabla de Existencias */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Existencias Actuales</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Solo se muestran productos activos con control de inventario (los servicios están excluidos)
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table data-testid="inventory-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Producto</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4 text-center">Stock Mínimo</th>
                <th className="py-3 px-4 text-center">Stock Actual</th>
                <th className="py-3 px-4 text-center">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    <Package className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    No hay productos con control de inventario registrados en esta empresa.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    data-testid={`inventory-row-${item.sku}`}
                    className="hover:bg-slate-50/70 transition"
                  >
                    <td className="py-3 px-4 font-semibold text-slate-900">{item.name}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 font-semibold">
                      {item.sku}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {item.categoryName || <span className="text-slate-400">Sin categoría</span>}
                    </td>
                    <td className="py-3 px-4 text-center text-xs text-slate-600 font-medium">
                      {item.minStock}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        data-testid={`inventory-stock-${item.sku}`}
                        className="font-extrabold text-slate-900 text-base"
                      >
                        {item.currentStock}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.isLowStock ? (
                        <span
                          data-testid={`inventory-low-stock-badge-${item.sku}`}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          Stock bajo
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Óptimo
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Kárdex Inmutable */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              Kárdex de Movimientos (Inmutable)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Historial auditable e inalterable de entradas, ajustes, ventas y anulaciones
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              data-testid="movements-filter-product"
              value={filterProduct}
              onChange={(e) => {
                setHasFiltered(true);
                setFilterProduct(e.target.value);
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium bg-white"
            >
              <option value="ALL">Todos los productos</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.sku} — {item.name}
                </option>
              ))}
            </select>

            <select
              data-testid="movements-filter-type"
              value={filterType}
              onChange={(e) => {
                setHasFiltered(true);
                setFilterType(e.target.value);
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium bg-white"
            >
              <option value="ALL">Todos los tipos</option>
              <option value="ENTRY">Entrada</option>
              <option value="ADJUSTMENT_IN">Ajuste (+)</option>
              <option value="ADJUSTMENT_OUT">Ajuste (-)</option>
              <option value="SALE">Venta</option>
              <option value="SALE_VOID">Anulación</option>
            </select>

            <input
              type="date"
              data-testid="movements-filter-date-from"
              value={filterDateFrom}
              onChange={(e) => {
                setHasFiltered(true);
                setFilterDateFrom(e.target.value);
              }}
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
              title="Desde fecha"
            />

            <input
              type="date"
              data-testid="movements-filter-date-to"
              value={filterDateTo}
              onChange={(e) => {
                setHasFiltered(true);
                setFilterDateTo(e.target.value);
              }}
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
              title="Hasta fecha"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table data-testid="movements-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Producto</th>
                <th className="py-3 px-4">Tipo / Referencia</th>
                <th className="py-3 px-4 text-right">Cantidad</th>
                <th className="py-3 px-4 text-right">Stock Resultante</th>
                <th className="py-3 px-4">Motivo</th>
                <th className="py-3 px-4">Responsable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingMovements ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    Cargando movimientos...
                  </td>
                </tr>
              ) : movements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 text-xs">
                    No hay movimientos registrados para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                movements.map((mov) => {
                  const typeMeta = formatMovementType(mov.type);
                  return (
                    <tr
                      key={mov.id}
                      data-testid={`movement-row-${mov.id}`}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {new Date(mov.createdAt).toLocaleString("es-ES")}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 text-xs">{mov.productName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{mov.productSku}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${typeMeta.badgeClass}`}
                        >
                          {typeMeta.label}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold ${
                          mov.quantity > 0 ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {mov.quantity > 0 ? `+${mov.quantity}` : mov.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {mov.resultingStock}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {mov.reason || "—"}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{mov.userName}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Entrada / Ajuste */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
              <h2 className="text-lg font-bold text-slate-900">
                {modalMode === "ENTRY" ? "Registrar Entrada de Mercancía" : "Registrar Ajuste de Inventario"}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {movementError && (
              <div
                data-testid="movement-error"
                className="mb-4 p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold rounded-xl flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{movementError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitMovement} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Producto *
                </label>
                <select
                  data-testid="movement-product-select"
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.sku} — {item.name} (Stock: {item.currentStock})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Tipo de Movimiento *
                  </label>
                  <select
                    data-testid="movement-type-select"
                    value={movementType}
                    onChange={(e) =>
                      setMovementType(e.target.value as "ENTRY" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT")
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="ENTRY">Entrada de mercancía (+)</option>
                    <option value="ADJUSTMENT_IN">Ajuste positivo (+)</option>
                    <option value="ADJUSTMENT_OUT">Ajuste negativo (-)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Cantidad (entero &gt; 0) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    data-testid="movement-qty-input"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {movementType === "ENTRY" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Costo Unitario ({company.currency}, opcional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    data-testid="movement-unit-cost-input"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="Ej. 6.50"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Motivo / Observación{" "}
                  {movementType !== "ENTRY" ? "(Obligatorio) *" : "(Opcional)"}
                </label>
                <input
                  type="text"
                  data-testid="movement-reason-input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    movementType === "ENTRY"
                      ? "Ej. Compra a proveedor #1042"
                      : "Ej. Conteo físico mensual o merma por empaque dañado"
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="movement-submit-btn"
                  disabled={submitting}
                  style={{ backgroundColor: company.primaryColor, color: brandText }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirmar Movimiento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
