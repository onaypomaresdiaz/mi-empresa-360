"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  X,
  Package,
  Sparkles,
  Check,
  AlertCircle,
  CreditCard,
  Truck,
  ArrowLeft,
  Link2,
  Copy,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import type { PublicCatalogPayload, PublicCatalogProduct } from "@/server/public-catalog";
import { formatDeterministicMoney } from "@/lib/formatters";
import { copyTextReliable } from "@/lib/clipboard";

interface RecentPublicOrder {
  orderNumber: string;
  trackingUrl: string;
  publicTrackingUrl: string;
}

interface CartEntry {
  productId: string;
  sku: string;
  name: string;
  price: number;
  imageUrl: string | null;
  quantity: number;
}

function getContrastTextColor(hexColor: string): string {
  const clean = (hexColor || "").replace("#", "");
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
  return formatDeterministicMoney(amount, currency);
}

export function PublicCatalogClient({ catalog }: { catalog: PublicCatalogPayload }) {
  const { company, categories, products } = catalog;
  const storageKey = `mi_empresa_360_public_cart_${company.slug}`;
  const lastOrderStorageKey = `mi_empresa_360_last_order_${company.slug}`;

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lastOrder, setLastOrder] = useState<RecentPublicOrder | null>(null);
  const [copiedLastOrder, setCopiedLastOrder] = useState(false);

  // Estado del Checkout Público (HU-16 y HU-17)
  const [drawerStep, setDrawerStep] = useState<"cart" | "checkout">("cart");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [deliveryType, setDeliveryType] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [paymentMode, setPaymentMode] = useState<"ON_DELIVERY" | "ONLINE">("ON_DELIVERY");
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const primaryColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(company.primaryColor)
    ? company.primaryColor.toLowerCase()
    : "#2563eb";
  const primaryTextColor = getContrastTextColor(primaryColor);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  // Hidratar carrito persistente en localStorage aislado por slug (CA-15.7)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const validEntries: CartEntry[] = [];
          for (const item of parsed) {
            if (!item || typeof item.productId !== "string") continue;
            const liveProd = productById.get(item.productId);
            if (!liveProd || !liveProd.inStock) continue;
            const qty = Math.max(1, Math.min(99, parseInt(String(item.quantity), 10) || 1));
            validEntries.push({
              productId: liveProd.id,
              sku: liveProd.sku,
              name: liveProd.name,
              price: liveProd.price,
              imageUrl: liveProd.imageUrl,
              quantity: qty,
            });
          }
          setCart(validEntries);
        }
      }
    } catch {
      // Ignorar localStorage corrupto o bloqueado
    } finally {
      setCartHydrated(true);
    }
  }, [storageKey, productById]);

  // Hidratar último pedido confirmado desde localStorage tras el montaje (sin afectar SSR)
  useEffect(() => {
    try {
      const rawOrder = window.localStorage.getItem(lastOrderStorageKey);
      if (rawOrder) {
        const parsed = JSON.parse(rawOrder) as Partial<RecentPublicOrder>;
        if (
          parsed &&
          typeof parsed.orderNumber === "string" &&
          typeof parsed.trackingUrl === "string" &&
          typeof parsed.publicTrackingUrl === "string"
        ) {
          setLastOrder({
            orderNumber: parsed.orderNumber,
            trackingUrl: parsed.trackingUrl,
            publicTrackingUrl: parsed.publicTrackingUrl,
          });
        }
      }
    } catch {
      // Ignorar localStorage bloqueado o corrupto
    }
  }, [lastOrderStorageKey]);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // Ignorar errores de cuota
    }
  }, [cart, cartHydrated, storageKey]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== "ALL" && p.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, selectedCategory]);

  const cartQtyById = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cart) m.set(c.productId, c.quantity);
    return m;
  }, [cart]);

  const totalItemsCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );

  const totalAmount = useMemo(
    () =>
      Math.round(cart.reduce((acc, item) => acc + item.price * item.quantity, 0) * 100) / 100,
    [cart]
  );

  const handleAddToCart = (prod: PublicCatalogProduct) => {
    if (!prod.inStock) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === prod.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === prod.id ? { ...i, quantity: Math.min(99, i.quantity + 1) } : i
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          price: prod.price,
          imageUrl: prod.imageUrl,
          quantity: 1,
        },
      ];
    });
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: Math.min(99, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (cart.length === 0) {
      setCheckoutError("Tu carrito está vacío.");
      return;
    }
    if (!privacyAccepted) {
      setCheckoutError("Debes aceptar el aviso de privacidad para continuar.");
      return;
    }
    if (deliveryType === "DELIVERY" && deliveryAddress.trim().length < 5) {
      setCheckoutError("Ingresa tu dirección completa para entrega a domicilio.");
      return;
    }

    setSubmittingOrder(true);
    try {
      const res = await fetch(`/api/v1/public/catalog/${encodeURIComponent(company.slug)}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim() || null,
          deliveryType,
          deliveryAddress: deliveryType === "DELIVERY" ? deliveryAddress.trim() : null,
          notes: notes.trim() || null,
          privacyAccepted,
          paymentMode,
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo registrar el pedido");
      }

      const recentOrder: RecentPublicOrder = {
        orderNumber: String(data.order?.orderNumber || "PED"),
        trackingUrl: String(data.trackingUrl || ""),
        publicTrackingUrl: String(data.publicTrackingUrl || data.trackingUrl || ""),
      };

      // Persistir referencia del último pedido en el navegador del cliente para evitar pérdida
      // del enlace privado ante recargas de red móvil, Fast Refresh o navegación hacia atrás.
      if (recentOrder.trackingUrl) {
        setLastOrder(recentOrder);
        try {
          window.localStorage.setItem(lastOrderStorageKey, JSON.stringify(recentOrder));
        } catch {
          // Ignorar errores de cuota
        }
      }

      // Limpiar carrito local tras crear el pedido
      setCart([]);
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignorar
      }

      if (paymentMode === "ONLINE" && data.paymentSession?.checkoutUrl) {
        const url = String(data.paymentSession.checkoutUrl);
        window.location.assign(url);
        return;
      }

      window.location.assign(recentOrder.trackingUrl);
      return;
    } catch (err: unknown) {
      setCheckoutError(err instanceof Error ? err.message : "Error de conexión al enviar el pedido");
      setSubmittingOrder(false);
    }
  };

  const handleCopyLastOrderLink = async () => {
    if (!lastOrder) return;
    const ok = await copyTextReliable(lastOrder.publicTrackingUrl);
    if (ok) {
      setCopiedLastOrder(true);
      setTimeout(() => setCopiedLastOrder(false), 3000);
    }
  };

  const handleDismissLastOrder = () => {
    setLastOrder(null);
    try {
      window.localStorage.removeItem(lastOrderStorageKey);
    } catch {
      // Ignorar
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col overflow-x-hidden">
      {/* Cabecera corporativa pública (CA-15.3) */}
      <header
        data-testid="public-catalog-header"
        className="w-full shadow-xs"
        style={{ backgroundColor: primaryColor, color: primaryTextColor }}
      >
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex items-center gap-3 sm:gap-4">
          <div
            data-testid="public-catalog-logo"
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/95 shadow-xs flex items-center justify-center overflow-hidden shrink-0 p-1"
          >
            {company.logoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={company.logoUrl}
                alt={`Logotipo de ${company.name}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <span
                className="text-base sm:text-lg font-extrabold"
                style={{ color: primaryColor }}
              >
                {company.name.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight truncate">
              {company.name}
            </h1>
            <p className="text-xs sm:text-sm opacity-90 line-clamp-2">
              {company.catalogMessage || "Catálogo digital oficial de productos y servicios"}
            </p>
          </div>
        </div>
      </header>

      {/* Barra de búsqueda y chips de categorías */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-3 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              data-testid="public-search-input"
              autoComplete="off"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar productos o servicios..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {categories.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                data-testid="public-category-chip-all"
                onClick={() => setSelectedCategory("ALL")}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition border ${
                  selectedCategory === "ALL"
                    ? "border-transparent shadow-xs"
                    : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                }`}
                style={
                  selectedCategory === "ALL"
                    ? { backgroundColor: primaryColor, color: primaryTextColor }
                    : undefined
                }
              >
                Todos ({products.length})
              </button>
              {categories.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`public-category-chip-${cat.id}`}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition border ${
                      active
                        ? "border-transparent shadow-xs"
                        : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                    }`}
                    style={
                      active
                        ? { backgroundColor: primaryColor, color: primaryTextColor }
                        : undefined
                    }
                  >
                    {cat.name} ({cat.productCount})
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Grilla responsive de 2 columnas en móvil 360px (CA-15.5) */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24">
        {/* Banner persistente del último pedido con enlace privado de seguimiento */}
        {lastOrder && (
          <div
            data-testid="public-last-order-banner"
            className="mb-4 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl shadow-xs space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-900">
                    Pedido {lastOrder.orderNumber} confirmado
                  </p>
                  <p className="text-xs text-emerald-800">
                    Tu enlace privado de seguimiento sigue disponible para consultar su estado:
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissLastOrder}
                aria-label="Ocultar aviso de último pedido"
                className="p-1 rounded-lg text-emerald-700 hover:bg-emerald-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-emerald-200 overflow-hidden">
              <a
                href={lastOrder.trackingUrl}
                data-testid="public-last-order-url"
                className="flex items-start gap-1.5 font-mono text-xs text-blue-700 hover:underline break-all"
              >
                <Link2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{lastOrder.publicTrackingUrl}</span>
              </a>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-testid="public-last-order-copy-btn"
                onClick={() => void handleCopyLastOrderLink()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 transition"
              >
                {copiedLastOrder ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLastOrder ? "Enlace copiado" : "Copiar enlace"}
              </button>
              <a
                href={lastOrder.trackingUrl}
                data-testid="public-last-order-open-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Ver seguimiento
              </a>
            </div>
          </div>
        )}

        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
            <Package className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-800">
              No encontramos productos con ese criterio
            </p>
            <p className="text-xs text-slate-500">
              Prueba con otra palabra clave o selecciona la categoría «Todos».
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {filteredProducts.map((prod) => {
              const inCartQty = cartQtyById.get(prod.id) || 0;
              return (
                <article
                  key={prod.id}
                  data-testid={`public-product-card-${prod.sku}`}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs flex flex-col min-w-0"
                >
                  {/* Imagen cuadrada del producto */}
                  <div className="relative aspect-square bg-slate-100 flex items-center justify-center overflow-hidden">
                    {prod.imageUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        className={`w-full h-full object-cover ${!prod.inStock ? "opacity-50 grayscale" : ""}`}
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-300 p-4">
                        {prod.type === "SERVICE" ? (
                          <Sparkles className="w-8 h-8" />
                        ) : (
                          <Package className="w-8 h-8" />
                        )}
                      </div>
                    )}

                    {!prod.inStock && (
                      <span
                        data-testid={`public-product-out-of-stock-${prod.sku}`}
                        className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-rose-600 text-white shadow-xs"
                      >
                        Agotado
                      </span>
                    )}

                    {prod.type === "SERVICE" && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600/90 text-white">
                        Servicio
                      </span>
                    )}
                  </div>

                  {/* Información y botón de agregar */}
                  <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2 min-w-0">
                    <div className="space-y-1 min-w-0">
                      {prod.categoryName && (
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 truncate">
                          {prod.categoryName}
                        </p>
                      )}
                      <h2 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug line-clamp-2 break-words">
                        {prod.name}
                      </h2>
                      {prod.description && (
                        <p className="text-[11px] text-slate-500 line-clamp-2 hidden sm:block">
                          {prod.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-1 space-y-2">
                      <p className="text-sm sm:text-base font-extrabold font-mono text-slate-900">
                        {formatMoney(prod.price, company.currency)}
                      </p>

                      {prod.inStock ? (
                        <button
                          type="button"
                          data-testid={`public-product-add-${prod.sku}`}
                          onClick={() => handleAddToCart(prod)}
                          className="w-full py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition hover:opacity-95 active:scale-[0.98]"
                          style={{ backgroundColor: primaryColor, color: primaryTextColor }}
                        >
                          {inCartQty > 0 ? (
                            <>
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">Añadir ({inCartQty})</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">Agregar</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full py-2 px-2.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-400 cursor-not-allowed"
                        >
                          No disponible
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Pie discreto */}
      <footer className="py-4 px-4 text-center text-[11px] text-slate-400 border-t border-slate-200 bg-white">
        Catálogo digital de <strong className="text-slate-600">{company.name}</strong> · Impulsado por Mi Empresa 360
      </footer>

      {/* Botón flotante de carrito público (CA-15.7) */}
      <button
        type="button"
        data-testid="public-cart-fab"
        onClick={() => setDrawerOpen(true)}
        className="fixed bottom-5 right-4 sm:right-6 z-30 inline-flex items-center gap-2.5 px-4 py-3 rounded-full shadow-xl font-bold text-sm transition hover:scale-105 active:scale-95"
        style={{ backgroundColor: primaryColor, color: primaryTextColor }}
        aria-label="Abrir carrito de selección"
      >
        <ShoppingBag className="w-5 h-5" />
        <span>Carrito</span>
        <span
          data-testid="public-cart-count"
          className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-extrabold bg-white text-slate-900"
        >
          {totalItemsCount}
        </span>
      </button>

      {/* Drawer del carrito público y Checkout Online (HU-15, HU-16, HU-17) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {drawerStep === "checkout" && (
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutError(null);
                      setDrawerStep("cart");
                    }}
                    className="p-1 rounded-lg text-slate-600 hover:bg-slate-100"
                    aria-label="Volver al carrito"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <ShoppingBag className="w-5 h-5 text-slate-700" />
                <h2 className="text-base font-bold text-slate-900">
                  {drawerStep === "checkout"
                    ? "Finalizar Pedido"
                    : `Mi Selección (${totalItemsCount})`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setDrawerStep("cart");
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {drawerStep === "cart" ? (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {cart.length === 0 ? (
                    <div className="py-16 text-center space-y-2">
                      <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-sm font-semibold text-slate-700">Tu carrito está vacío</p>
                      <p className="text-xs text-slate-500">
                        Explora el catálogo y agrega productos o servicios para armar tu pedido.
                      </p>
                    </div>
                  ) : (
                    cart.map((item) => (
                      <div
                        key={item.productId}
                        data-testid={`public-cart-line-${item.sku}`}
                        className="p-3 border border-slate-200 rounded-xl flex items-center gap-3 bg-slate-50/50"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{item.name}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {formatMoney(item.price, company.currency)} c/u
                          </p>
                          <p className="text-xs font-mono font-bold text-slate-900 mt-0.5">
                            Subtotal: {formatMoney(item.price * item.quantity, company.currency)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            data-testid={`public-cart-dec-${item.sku}`}
                            onClick={() => handleUpdateQty(item.productId, -1)}
                            className="w-7 h-7 rounded-lg border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100"
                            aria-label={`Disminuir cantidad de ${item.name}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span
                            data-testid={`public-cart-qty-${item.sku}`}
                            className="w-6 text-center text-xs font-bold font-mono"
                          >
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            data-testid={`public-cart-inc-${item.sku}`}
                            onClick={() => handleUpdateQty(item.productId, 1)}
                            className="w-7 h-7 rounded-lg border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100"
                            aria-label={`Aumentar cantidad de ${item.name}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.productId)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                            aria-label={`Quitar ${item.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-2.5">
                    <div className="flex items-center justify-between text-base font-extrabold text-slate-900">
                      <span>Total estimado:</span>
                      <span data-testid="public-cart-total" className="font-mono">
                        {formatMoney(totalAmount, company.currency)}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="public-cart-checkout-btn"
                      onClick={() => {
                        setCheckoutError(null);
                        setDrawerStep("checkout");
                      }}
                      className="w-full py-3 rounded-xl text-sm font-bold shadow-xs transition hover:opacity-95"
                      style={{ backgroundColor: primaryColor, color: primaryTextColor }}
                    >
                      Continuar al Pedido
                    </button>
                    <button
                      type="button"
                      onClick={() => setCart([])}
                      className="w-full py-2 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition"
                    >
                      Vaciar selección
                    </button>
                  </div>
                )}
              </>
            ) : (
              <form
                onSubmit={handleSubmitOrder}
                className="flex-1 flex flex-col overflow-hidden"
              >
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {checkoutError && (
                    <div
                      data-testid="checkout-error"
                      className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-800"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                      <span>{checkoutError}</span>
                    </div>
                  )}

                  <div className="space-y-3">
                    <p className="text-xs font-bold uppercase text-slate-500">Datos del cliente</p>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nombre completo *
                      </label>
                      <input
                        type="text"
                        data-testid="checkout-name-input"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Ej: María Gómez"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Teléfono / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        data-testid="checkout-phone-input"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="Ej: +57 300 123 4567"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Correo electrónico (opcional)
                      </label>
                      <input
                        type="email"
                        data-testid="checkout-email-input"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="maria@correo.com"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <p className="text-xs font-bold uppercase text-slate-500">Modalidad de entrega</p>
                    <select
                      data-testid="checkout-delivery-select"
                      value={deliveryType}
                      onChange={(e) => setDeliveryType(e.target.value as "PICKUP" | "DELIVERY")}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="PICKUP">Recogida en tienda</option>
                      <option value="DELIVERY">Envío a domicilio</option>
                    </select>

                    {deliveryType === "DELIVERY" && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Dirección de entrega *
                        </label>
                        <input
                          type="text"
                          data-testid="checkout-address-input"
                          required
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Calle, número, apartamento, referencias..."
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Notas del pedido (opcional)
                      </label>
                      <textarea
                        data-testid="checkout-notes-input"
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ej: Molido fino para espresso, entregar por la tarde..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <p className="text-xs font-bold uppercase text-slate-500">Método de pago</p>
                    <div className="grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        data-testid="checkout-payment-on-delivery"
                        onClick={() => setPaymentMode("ON_DELIVERY")}
                        className={`p-3 rounded-xl border text-left flex items-center gap-3 transition ${
                          paymentMode === "ON_DELIVERY"
                            ? "border-blue-600 bg-blue-50/70"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <Truck className="w-5 h-5 text-slate-700 shrink-0" />
                        <span className="block">
                          <span className="block text-xs font-bold text-slate-900">Pago contra entrega</span>
                          <span className="block text-[11px] text-slate-500">
                            Paga al recoger en tienda o al recibir tu pedido.
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="checkout-payment-online"
                        onClick={() => setPaymentMode("ONLINE")}
                        className={`p-3 rounded-xl border text-left flex items-center gap-3 transition ${
                          paymentMode === "ONLINE"
                            ? "border-blue-600 bg-blue-50/70"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <CreditCard className="w-5 h-5 text-indigo-600 shrink-0" />
                        <span className="block">
                          <span className="block text-xs font-bold text-slate-900">
                            Pago online con tarjeta (modo pruebas)
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            Procesado con Stripe en modo pruebas o pasarela simulada sin cobros reales.
                          </span>
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Aviso de privacidad obligatorio (CA-16.1) */}
                  <label className="flex items-start gap-2.5 pt-2 border-t border-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="checkout-privacy-checkbox"
                      checked={privacyAccepted}
                      onChange={(e) => setPrivacyAccepted(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <span className="text-[11px] text-slate-600 leading-relaxed">
                      Acepto el aviso de privacidad y autorizo a <strong>{company.name}</strong> a
                      tratar mis datos de contacto exclusivamente para gestionar y entregar este
                      pedido.
                    </span>
                  </label>
                </div>

                <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="flex items-center justify-between text-sm font-extrabold text-slate-900">
                    <span>Total a pagar:</span>
                    <span className="font-mono">{formatMoney(totalAmount, company.currency)}</span>
                  </div>
                  <button
                    type="submit"
                    data-testid="checkout-submit-btn"
                    disabled={submittingOrder}
                    className="w-full py-3 rounded-xl text-sm font-bold shadow-xs transition hover:opacity-95 disabled:opacity-60"
                    style={{ backgroundColor: primaryColor, color: primaryTextColor }}
                  >
                    {submittingOrder
                      ? "Procesando pedido..."
                      : paymentMode === "ONLINE"
                      ? "Ir al Pago Online"
                      : "Confirmar Pedido"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
