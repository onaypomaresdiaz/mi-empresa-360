"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import {
  Store,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  UserPlus,
  Package,
  Wrench,
  AlertCircle,
  CheckCircle2,
  X,
  Loader2,
  ArrowLeft,
  Banknote,
  CreditCard,
  Landmark,
  Download,
  RotateCcw,
} from "lucide-react";
import {
  calculateCartTotals,
  roundMoney,
  validateDiscountLimits,
  type DiscountType,
  type CartCalculationResult,
} from "@/lib/sales-calculator";

interface PosProduct {
  id: string;
  sku: string;
  name: string;
  type: "PRODUCT" | "SERVICE";
  categoryId: string | null;
  categoryName: string | null;
  price: number;
  taxRate: number;
  trackStock: boolean;
  currentStock: number;
  imageUrl: string | null;
}

interface PosCategory {
  id: string;
  name: string;
}

interface PosCustomer {
  id: string;
  name: string;
  phone: string | null;
}

interface CartItemState {
  product: PosProduct;
  quantity: number;
  discountType: DiscountType;
  discountValue: number;
}

interface ConfirmedSaleSummary {
  id: string;
  saleNumber: string;
  total: number;
  customerName: string;
  payment: {
    method: "CASH" | "CARD" | "TRANSFER" | "STRIPE";
    amount: number;
    amountReceived: number | null;
    changeAmount: number;
  } | null;
}

interface PosClientProps {
  products: PosProduct[];
  categories: PosCategory[];
  initialCustomers: PosCustomer[];
  role: string;
  canOverrideDiscount: boolean;
  company: {
    id: string;
    name: string;
    currency: string;
    primaryColor: string;
    maxSellerDiscount: number;
  };
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pos-${crypto.randomUUID()}`;
  }
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

export function PosClient({
  products: initialProducts,
  categories,
  initialCustomers,
  canOverrideDiscount,
  company,
}: PosClientProps) {
  const brandText = getReadableTextColor(company.primaryColor || "#2563eb");
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Estado reactivo de productos (para reflejar stock actualizado tras cada venta)
  const [products, setProducts] = useState<PosProduct[]>(initialProducts);

  // Filtros de catálogo
  const [search, setSearch] = useState<string>("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");

  // Estado del carrito
  const [cart, setCart] = useState<CartItemState[]>([]);
  const [globalDiscountType, setGlobalDiscountType] = useState<DiscountType>("PERCENT");
  const [globalDiscountValue, setGlobalDiscountValue] = useState<string>("0");

  // Clientes y creación rápida (CA-09.6)
  const [customers, setCustomers] = useState<PosCustomer[]>(initialCustomers);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [isQuickCustomerOpen, setIsQuickCustomerOpen] = useState<boolean>(false);
  const [quickName, setQuickName] = useState<string>("");
  const [quickPhone, setQuickPhone] = useState<string>("");
  const [quickError, setQuickError] = useState<string | null>(null);
  const [savingQuickCustomer, setSavingQuickCustomer] = useState<boolean>(false);

  // Sincronización con backend `/api/v1/sales/preview`
  const [serverPreview, setServerPreview] = useState<CartCalculationResult | null>(null);
  const [serverDiscountError, setServerDiscountError] = useState<string | null>(null);
  const [stockWarning, setStockWarning] = useState<string | null>(null);
  const [syncingPreview, setSyncingPreview] = useState<boolean>(false);

  // Modal de Cobro y Confirmación de Venta (HU-10)
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD" | "TRANSFER">("CASH");
  const [amountReceivedInput, setAmountReceivedInput] = useState<string>("");
  const [paymentReference, setPaymentReference] = useState<string>("");
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [confirmStockError, setConfirmStockError] = useState<string | null>(null);
  const [confirmingSale, setConfirmingSale] = useState<boolean>(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [confirmedSale, setConfirmedSale] = useState<ConfirmedSaleSummary | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Atajo F2 enfoca la búsqueda de productos (CA-09.7)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Productos filtrados
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategoryId !== "ALL" && p.categoryId !== selectedCategoryId) {
        return false;
      }
      if (q && !p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, search, selectedCategoryId]);

  // Cálculo local instantáneo
  const parsedGlobalDiscount = Math.max(0, Number(globalDiscountValue) || 0);
  const localCalculation = useMemo(() => {
    return calculateCartTotals({
      lines: cart.map((item) => ({
        productId: item.product.id,
        sku: item.product.sku,
        name: item.product.name,
        unitPrice: item.product.price,
        taxRate: item.product.taxRate,
        quantity: item.quantity,
        discountType: item.discountType,
        discountValue: item.discountValue,
      })),
      globalDiscountType,
      globalDiscountValue: parsedGlobalDiscount,
    });
  }, [cart, globalDiscountType, parsedGlobalDiscount]);

  const localDiscountValidation = useMemo(() => {
    return validateDiscountLimits(
      localCalculation,
      canOverrideDiscount,
      company.maxSellerDiscount
    );
  }, [localCalculation, canOverrideDiscount, company.maxSellerDiscount]);

  // Validación contra el servidor `/api/v1/sales/preview`
  useEffect(() => {
    if (cart.length === 0) {
      setServerPreview(null);
      setServerDiscountError(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSyncingPreview(true);
      try {
        const res = await fetch("/api/v1/sales/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            items: cart.map((c) => ({
              productId: c.product.id,
              quantity: c.quantity,
              discountType: c.discountType,
              discountValue: c.discountValue,
            })),
            globalDiscountType,
            globalDiscountValue: parsedGlobalDiscount,
            customerId: selectedCustomerId || null,
          }),
        });

        const data = await res.json();
        if (data.preview) {
          setServerPreview(data.preview);
        }
        if (!res.ok) {
          if (data.discountError || res.status === 400) {
            setServerDiscountError(data.discountError || data.error || "Descuento no permitido");
          } else {
            setStockWarning(data.error || "No se pudo validar el carrito");
          }
        } else {
          setServerDiscountError(null);
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
      } finally {
        setSyncingPreview(false);
      }
    }, 100);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cart, globalDiscountType, parsedGlobalDiscount, selectedCustomerId]);

  const activeTotals = serverPreview ?? localCalculation;
  const activeDiscountError =
    serverDiscountError || (!localDiscountValidation.allowed ? localDiscountValidation.error : null);

  // Añadir producto al carrito respetando stock disponible
  const addToCart = (prod: PosProduct) => {
    setStockWarning(null);
    setConfirmStockError(null);
    const isOutOfStock = prod.type === "PRODUCT" && prod.trackStock && prod.currentStock <= 0;
    if (isOutOfStock) return;

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === prod.id);
      if (idx === -1) {
        return [
          ...prev,
          { product: prod, quantity: 1, discountType: "PERCENT", discountValue: 0 },
        ];
      }
      const existing = prev[idx];
      if (prod.type === "PRODUCT" && prod.trackStock && existing.quantity >= prod.currentStock) {
        setStockWarning(
          `Stock máximo alcanzado para "${prod.name}" (${prod.currentStock} disponibles).`
        );
        return prev;
      }
      return prev.map((item, i) =>
        i === idx ? { ...item, quantity: item.quantity + 1 } : item
      );
    });
  };

  const incrementLine = (sku: string) => {
    setStockWarning(null);
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.sku !== sku) return item;
        if (
          item.product.type === "PRODUCT" &&
          item.product.trackStock &&
          item.quantity >= item.product.currentStock
        ) {
          setStockWarning(
            `No puedes superar las ${item.product.currentStock} unidades disponibles de "${item.product.name}".`
          );
          return item;
        }
        return { ...item, quantity: item.quantity + 1 };
      })
    );
  };

  const decrementLine = (sku: string) => {
    setStockWarning(null);
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.sku === sku ? { ...item, quantity: item.quantity - 1 } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeLine = (sku: string) => {
    setStockWarning(null);
    setCart((prev) => prev.filter((item) => item.product.sku !== sku));
  };

  const updateLineDiscountValue = (sku: string, rawVal: string) => {
    const val = Math.max(0, Number(rawVal) || 0);
    setCart((prev) =>
      prev.map((item) =>
        item.product.sku === sku ? { ...item, discountValue: val } : item
      )
    );
  };

  const updateLineDiscountType = (sku: string, dType: DiscountType) => {
    setCart((prev) =>
      prev.map((item) =>
        item.product.sku === sku ? { ...item, discountType: dType } : item
      )
    );
  };

  // Creación rápida de cliente desde el POS
  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    if (quickName.trim().length < 2) {
      setQuickError("Ingrese al menos 2 caracteres para el nombre del cliente");
      return;
    }

    setSavingQuickCustomer(true);
    try {
      const res = await fetch("/api/v1/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: quickName.trim(),
          phone: quickPhone.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuickError(data.error || "No se pudo crear el cliente");
        return;
      }

      const newCust: PosCustomer = {
        id: data.customer.id,
        name: data.customer.name,
        phone: data.customer.phone,
      };
      setCustomers((prev) => [newCust, ...prev]);
      setSelectedCustomerId(newCust.id);
      setQuickName("");
      setQuickPhone("");
      setIsQuickCustomerOpen(false);
      setToastMessage(`Cliente "${newCust.name}" creado y asociado al carrito`);
      setTimeout(() => setToastMessage(null), 4000);
    } catch {
      setQuickError("Error de conexión al crear cliente");
    } finally {
      setSavingQuickCustomer(false);
    }
  };

  // Abrir modal de cobro (CA-10.1)
  const openPaymentModal = () => {
    setPaymentMethod("CASH");
    setAmountReceivedInput(activeTotals.total.toFixed(2));
    setPaymentReference("");
    setPaymentError(null);
    setConfirmStockError(null);
    setIdempotencyKey(generateIdempotencyKey());
    setIsPaymentModalOpen(true);
  };

  const parsedReceived = Number(amountReceivedInput);
  const isCashInsufficient =
    paymentMethod === "CASH" &&
    (amountReceivedInput.trim() === "" ||
      !Number.isFinite(parsedReceived) ||
      parsedReceived < activeTotals.total - 1e-6);

  const computedChange =
    paymentMethod === "CASH" && Number.isFinite(parsedReceived)
      ? roundMoney(Math.max(0, parsedReceived - activeTotals.total))
      : 0;

  // Confirmar venta transaccional (CA-10.2 a CA-10.6)
  const handleConfirmSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError(null);
    setConfirmStockError(null);

    if (paymentMethod === "CASH" && isCashInsufficient) {
      setPaymentError(
        `El importe recibido debe ser al menos ${formatMoney(activeTotals.total, company.currency)}.`
      );
      return;
    }

    setConfirmingSale(true);
    try {
      const res = await fetch("/api/v1/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey,
          customerId: selectedCustomerId || null,
          items: cart.map((c) => ({
            productId: c.product.id,
            quantity: c.quantity,
            discountType: c.discountType,
            discountValue: c.discountValue,
          })),
          globalDiscountType,
          globalDiscountValue: parsedGlobalDiscount,
          payment: {
            method: paymentMethod,
            amountReceived: paymentMethod === "CASH" ? parsedReceived : activeTotals.total,
            reference: paymentReference.trim() || null,
          },
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 409 || data.code === "INSUFFICIENT_STOCK") {
          setConfirmStockError(data.error || "Stock insuficiente para completar la venta");
        } else {
          setPaymentError(data.error || "No se pudo confirmar la venta");
        }
        return;
      }

      // Actualizar existencias locales de los productos vendidos
      if (data.updatedStocks && typeof data.updatedStocks === "object") {
        const stocksMap = data.updatedStocks as Record<string, number>;
        setProducts((prev) =>
          prev.map((p) =>
            p.id in stocksMap ? { ...p, currentStock: stocksMap[p.id] } : p
          )
        );
      }

      // Refrescar alertas de stock bajo en la barra lateral
      if (typeof data.lowStockCount === "number") {
        window.dispatchEvent(
          new CustomEvent("inventory:updated", {
            detail: { lowStockCount: data.lowStockCount },
          })
        );
      }

      setIsPaymentModalOpen(false);
      setConfirmedSale({
        id: data.sale.id,
        saleNumber: data.sale.saleNumber,
        total: data.sale.total,
        customerName: data.sale.customerName,
        payment: data.sale.payment,
      });
    } catch {
      setPaymentError("Error de conexión al confirmar la venta. Puede reintentar de forma segura.");
    } finally {
      setConfirmingSale(false);
    }
  };

  // Nueva venta: limpia carrito y reinicia flujo (CA-10.8)
  const handleNewSale = () => {
    setConfirmedSale(null);
    setCart([]);
    setGlobalDiscountType("PERCENT");
    setGlobalDiscountValue("0");
    setSelectedCustomerId("");
    setServerPreview(null);
    setServerDiscountError(null);
    setStockWarning(null);
    setConfirmStockError(null);
    setPaymentError(null);
    setIdempotencyKey(generateIdempotencyKey());
  };

  // Pantalla de Éxito post-venta (CA-10.2, CA-10.7, CA-10.8)
  if (confirmedSale) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div
          data-testid="pos-sale-success"
          className="bg-white border border-emerald-200 rounded-3xl p-8 shadow-sm text-center space-y-6"
        >
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div>
            <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
              Venta Confirmada Exitosamente
            </p>
            <h1
              data-testid="pos-sale-number"
              className="text-3xl font-extrabold font-mono text-slate-900 mt-1"
            >
              {confirmedSale.saleNumber}
            </h1>
            <p className="text-sm text-slate-600 mt-2">
              Inventario, ingreso financiero e historial comercial actualizados de forma atómica.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-sm space-y-2 text-left">
            <div className="flex justify-between">
              <span className="text-slate-500">Cliente:</span>
              <span className="font-semibold text-slate-900">{confirmedSale.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Total cobrado:</span>
              <span className="font-mono font-extrabold text-slate-900">
                {formatMoney(confirmedSale.total, company.currency)}
              </span>
            </div>
            {confirmedSale.payment && (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500">Método de pago:</span>
                  <span className="font-semibold text-slate-800">
                    {confirmedSale.payment.method === "CASH"
                      ? "Efectivo"
                      : confirmedSale.payment.method === "CARD"
                      ? "Tarjeta (terminal externa)"
                      : "Transferencia"}
                  </span>
                </div>
                {confirmedSale.payment.method === "CASH" &&
                  confirmedSale.payment.amountReceived !== null && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Importe recibido:</span>
                        <span className="font-mono text-slate-800">
                          {formatMoney(confirmedSale.payment.amountReceived, company.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Cambio entregado:</span>
                        <span className="font-mono font-bold text-emerald-700">
                          {formatMoney(confirmedSale.payment.changeAmount, company.currency)}
                        </span>
                      </div>
                    </>
                  )}
              </>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <a
              href={`/api/v1/sales/${confirmedSale.id}/ticket`}
              download={`ticket-${confirmedSale.saleNumber}.pdf`}
              data-testid="pos-ticket-download-btn"
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm hover:bg-slate-50 transition whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              Ticket PDF (80 mm)
            </a>

            <button
              type="button"
              data-testid="pos-new-sale-btn"
              onClick={handleNewSale}
              style={{ backgroundColor: company.primaryColor, color: brandText }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm hover:opacity-90 shadow-xs transition"
            >
              <RotateCcw className="w-4 h-4" />
              Nueva venta
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 min-w-0">
      {toastMessage && (
        <div
          data-testid="toast-success"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl font-medium text-sm"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Encabezado compacto del mostrador */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-9 h-9 rounded-xl flex items-center justify-center shadow-xs shrink-0"
            style={{ backgroundColor: company.primaryColor, color: brandText }}
          >
            <Store className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 truncate">
              Punto de Venta — {company.name}
            </h1>
            <p className="text-xs text-slate-500">
              Atajo{" "}
              <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[11px] font-mono">
                F2
              </kbd>{" "}
              para buscar · Precios con impuesto incluido ({company.currency})
            </p>
          </div>
        </div>

        <Link
          href="/app/dashboard"
          className="xl:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Panel
        </Link>
      </div>

      {/* Layout responsivo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Panel Izquierdo: Buscador, Chips y Tarjetas de Productos */}
        <section className="lg:col-span-7 space-y-4 min-w-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              data-testid="pos-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto o servicio por nombre o SKU (F2)..."
              className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-300 bg-white text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              data-testid="pos-category-chip-all"
              onClick={() => setSelectedCategoryId("ALL")}
              style={
                selectedCategoryId === "ALL"
                  ? { backgroundColor: company.primaryColor, color: brandText }
                  : undefined
              }
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition shrink-0 ${
                selectedCategoryId === "ALL"
                  ? "shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Todas ({products.length})
            </button>

            {categories.map((cat) => {
              const active = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`pos-category-chip-${cat.id}`}
                  onClick={() => setSelectedCategoryId(cat.id)}
                  style={
                    active
                      ? { backgroundColor: company.primaryColor, color: brandText }
                      : undefined
                  }
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition shrink-0 ${
                    active
                      ? "shadow-xs"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>

          {stockWarning && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-semibold text-amber-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
              <span className="flex-1">{stockWarning}</span>
              <button onClick={() => setStockWarning(null)} className="text-amber-600">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">
              <Package className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">
                No hay productos activos que coincidan con tu búsqueda.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredProducts.map((prod) => {
                const isService = prod.type === "SERVICE";
                const isOutOfStock = !isService && prod.trackStock && prod.currentStock <= 0;
                const inCartQty = cart.find((c) => c.product.id === prod.id)?.quantity || 0;

                return (
                  <button
                    key={prod.id}
                    type="button"
                    disabled={isOutOfStock}
                    data-testid={`pos-product-card-${prod.sku}`}
                    onClick={() => addToCart(prod)}
                    className={`group text-left bg-white border rounded-2xl p-3.5 transition flex flex-col justify-between min-h-[132px] relative ${
                      isOutOfStock
                        ? "opacity-55 cursor-not-allowed border-slate-200 bg-slate-50"
                        : "border-slate-200 hover:border-blue-400 hover:shadow-sm active:scale-[0.99]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                        {prod.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={prod.imageUrl}
                            alt={prod.name}
                            className="w-full h-full object-cover"
                          />
                        ) : isService ? (
                          <Wrench className="w-4 h-4 text-indigo-500" />
                        ) : (
                          <Package className="w-4 h-4 text-slate-400" />
                        )}
                      </div>

                      {inCartQty > 0 && (
                        <span
                          style={{ backgroundColor: company.primaryColor, color: brandText }}
                          className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                        >
                          ×{inCartQty}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 mb-2">
                      <p className="font-semibold text-slate-900 text-sm leading-snug line-clamp-2">
                        {prod.name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 truncate mt-0.5">
                        {prod.sku}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-2 border-t border-slate-100">
                      <span className="font-extrabold text-slate-900 text-sm">
                        {formatMoney(prod.price, company.currency)}
                      </span>
                      {isService ? (
                        <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                          Servicio
                        </span>
                      ) : isOutOfStock ? (
                        <span className="text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                          Agotado
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                          {prod.trackStock ? `${prod.currentStock} disp.` : "Disponible"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Panel Derecho / Inferior en tablet vertical: Carrito y Totales */}
        <aside
          data-testid="pos-cart"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl shadow-xs flex flex-col min-w-0 lg:sticky lg:top-20"
        >
          <div className="p-4 border-b border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <ShoppingCart className="w-4 h-4 text-blue-600" />
                Carrito de Venta
              </span>
              {syncingPreview && (
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Validando...
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                data-testid="pos-customer-select"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Consumidor final</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ""}
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-testid="pos-customer-quick-create"
                onClick={() => {
                  setQuickError(null);
                  setIsQuickCustomerOpen((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 shrink-0 transition"
                title="Crear cliente rápido"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nuevo</span>
              </button>
            </div>

            {isQuickCustomerOpen && (
              <form
                onSubmit={handleQuickCreateCustomer}
                className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Cliente Rápido</span>
                  <button
                    type="button"
                    onClick={() => setIsQuickCustomerOpen(false)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {quickError && <p className="text-xs text-rose-600 font-medium">{quickError}</p>}
                <input
                  type="text"
                  data-testid="pos-quick-customer-name"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Nombre del cliente *"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <input
                  type="text"
                  data-testid="pos-quick-customer-phone"
                  value={quickPhone}
                  onChange={(e) => setQuickPhone(e.target.value)}
                  placeholder="Teléfono (opcional)"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    data-testid="pos-quick-customer-save"
                    disabled={savingQuickCustomer}
                    style={{ backgroundColor: company.primaryColor, color: brandText }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    {savingQuickCustomer && <Loader2 className="w-3 h-3 animate-spin" />}
                    Guardar y asociar
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="p-4 max-h-[360px] overflow-y-auto divide-y divide-slate-100">
            {cart.length === 0 ? (
              <div data-testid="pos-cart-empty" className="py-10 text-center text-slate-400">
                <ShoppingCart className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p className="text-sm font-medium text-slate-600">El carrito está vacío</p>
                <p className="text-xs mt-1">Toca cualquier producto o servicio para añadirlo.</p>
              </div>
            ) : (
              cart.map((item) => {
                const calcLine = activeTotals.lines.find((l) => l.sku === item.product.sku);
                return (
                  <div
                    key={item.product.sku}
                    data-testid={`pos-cart-line-${item.product.sku}`}
                    className="py-3 first:pt-0 last:pb-0 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.product.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatMoney(item.product.price, company.currency)} c/u
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-slate-900">
                          {formatMoney(
                            calcLine ? calcLine.netTotal : item.product.price * item.quantity,
                            company.currency
                          )}
                        </p>
                        {calcLine && calcLine.lineDiscountAmount > 0 && (
                          <p className="text-[11px] text-emerald-700 font-medium">
                            −{formatMoney(calcLine.lineDiscountAmount, company.currency)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          data-testid={`pos-line-dec-${item.product.sku}`}
                          onClick={() => decrementLine(item.product.sku)}
                          className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700"
                          aria-label="Disminuir cantidad"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span
                          data-testid={`pos-line-qty-${item.product.sku}`}
                          className="w-8 text-center text-sm font-bold text-slate-900"
                        >
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          data-testid={`pos-line-inc-${item.product.sku}`}
                          onClick={() => incrementLine(item.product.sku)}
                          className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700"
                          aria-label="Aumentar cantidad"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`pos-line-remove-${item.product.sku}`}
                          onClick={() => removeLine(item.product.sku)}
                          className="w-8 h-8 ml-1 rounded-lg text-rose-500 hover:bg-rose-50 flex items-center justify-center"
                          aria-label="Eliminar línea"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="inline-flex items-center gap-1">
                        <span className="text-[11px] text-slate-500 font-medium">Desc:</span>
                        <select
                          aria-label="Tipo descuento línea"
                          value={item.discountType}
                          onChange={(e) =>
                            updateLineDiscountType(
                              item.product.sku,
                              e.target.value as DiscountType
                            )
                          }
                          className="px-1.5 py-1 rounded-lg border border-slate-300 text-xs bg-white"
                        >
                          <option value="PERCENT">%</option>
                          <option value="AMOUNT">$</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          data-testid={`pos-line-discount-${item.product.sku}`}
                          value={item.discountValue === 0 ? "" : String(item.discountValue)}
                          placeholder="0"
                          onChange={(e) =>
                            updateLineDiscountValue(item.product.sku, e.target.value)
                          }
                          className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-xs text-right font-mono"
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="p-4 border-t border-slate-200 bg-slate-50/70 rounded-b-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Descuento global
                {!canOverrideDiscount && (
                  <span className="ml-1 text-[11px] text-slate-500 font-normal">
                    (máx. {company.maxSellerDiscount}%)
                  </span>
                )}
              </label>
              <div className="inline-flex items-center gap-1.5">
                <select
                  aria-label="Tipo descuento global"
                  data-testid="pos-global-discount-type"
                  value={globalDiscountType}
                  onChange={(e) => setGlobalDiscountType(e.target.value as DiscountType)}
                  className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-semibold"
                >
                  <option value="PERCENT">%</option>
                  <option value="AMOUNT">$</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  data-testid="pos-global-discount-input"
                  value={globalDiscountValue}
                  onChange={(e) => setGlobalDiscountValue(e.target.value)}
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-right font-mono"
                />
              </div>
            </div>

            {activeDiscountError && (
              <div
                data-testid="pos-discount-error"
                className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{activeDiscountError}</span>
              </div>
            )}

            <div className="space-y-1.5 text-sm pt-1">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span data-testid="pos-subtotal" className="font-mono font-semibold">
                  {formatMoney(activeTotals.subtotal, company.currency)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Descuentos</span>
                <span data-testid="pos-discount-total" className="font-mono font-semibold">
                  -{formatMoney(activeTotals.discountTotal, company.currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500 text-xs">
                <span>Impuestos incluidos</span>
                <span data-testid="pos-tax-total" className="font-mono">
                  {formatMoney(activeTotals.taxTotal, company.currency)}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
                <span className="text-base font-extrabold text-slate-900">Total a pagar</span>
                <span
                  data-testid="pos-cart-total"
                  className="text-xl font-extrabold font-mono text-slate-900"
                >
                  {formatMoney(activeTotals.total, company.currency)}
                </span>
              </div>
            </div>

            <button
              type="button"
              data-testid="pos-checkout-btn"
              disabled={cart.length === 0 || Boolean(activeDiscountError)}
              onClick={openPaymentModal}
              style={{ backgroundColor: company.primaryColor, color: brandText }}
              className="w-full py-3 px-4 rounded-xl font-bold text-sm shadow-xs hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Cobrar ({formatMoney(activeTotals.total, company.currency)})
            </button>
          </div>
        </aside>
      </div>

      {/* Modal de Cobro Multimétodo (HU-10: CA-10.1 a CA-10.3) */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div
            data-testid="pos-payment-modal"
            className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 my-8 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Confirmar Cobro</h2>
                <p className="text-xs text-slate-500">
                  Total a cobrar:{" "}
                  <strong className="font-mono text-slate-900">
                    {formatMoney(activeTotals.total, company.currency)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                disabled={confirmingSale}
                onClick={() => setIsPaymentModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {confirmStockError && (
              <div
                data-testid="pos-stock-error"
                className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{confirmStockError}</span>
              </div>
            )}

            {paymentError && (
              <div
                data-testid="pos-payment-error"
                className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{paymentError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmSale} noValidate className="space-y-4">
              {/* Métodos de pago */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                  Método de pago
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    data-testid="pos-payment-method-cash"
                    onClick={() => {
                      setPaymentMethod("CASH");
                      setPaymentError(null);
                    }}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-semibold transition ${
                      paymentMethod === "CASH"
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Banknote className="w-5 h-5" />
                    Efectivo
                  </button>

                  <button
                    type="button"
                    data-testid="pos-payment-method-card"
                    onClick={() => {
                      setPaymentMethod("CARD");
                      setPaymentError(null);
                    }}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-semibold transition ${
                      paymentMethod === "CARD"
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <CreditCard className="w-5 h-5" />
                    Tarjeta
                  </button>

                  <button
                    type="button"
                    data-testid="pos-payment-method-transfer"
                    onClick={() => {
                      setPaymentMethod("TRANSFER");
                      setPaymentError(null);
                    }}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-semibold transition ${
                      paymentMethod === "TRANSFER"
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Landmark className="w-5 h-5" />
                    Transferencia
                  </button>
                </div>
              </div>

              {paymentMethod === "CASH" ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                      Importe recibido ({company.currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      data-testid="pos-amount-received-input"
                      value={amountReceivedInput}
                      onChange={(e) => {
                        setAmountReceivedInput(e.target.value);
                        setPaymentError(null);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 uppercase">
                      Cambio a devolver
                    </span>
                    <span
                      data-testid="pos-change-amount"
                      className="text-lg font-extrabold font-mono text-emerald-700"
                    >
                      {formatMoney(computedChange, company.currency)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    {paymentMethod === "CARD"
                      ? "Procesa el cobro en tu datáfono / terminal externa e ingresa opcionalmente el número de aprobación."
                      : "Verifica la recepción de la transferencia bancaria e ingresa opcionalmente la referencia."}
                  </p>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="Referencia / Nº de aprobación (opcional)"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={confirmingSale}
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="pos-confirm-sale-btn"
                  disabled={confirmingSale}
                  style={{ backgroundColor: company.primaryColor, color: brandText }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold hover:opacity-90 disabled:opacity-50 transition"
                >
                  {confirmingSale && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirmar Venta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
