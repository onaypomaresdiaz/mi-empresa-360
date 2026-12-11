"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Package,
  Plus,
  Search,
  Tag,
  Edit3,
  Power,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Wrench,
  Globe,
  EyeOff,
  Check,
  Trash2,
} from "lucide-react";
import type { SerializedProduct } from "@/server/catalog";

interface CategoryItem {
  id: string;
  name: string;
  isActive: boolean;
  productCount: number;
}

interface ProductsClientProps {
  initialProducts: SerializedProduct[];
  initialTotal: number;
  initialCategories: CategoryItem[];
  role: string;
  company: {
    id: string;
    name: string;
    currency: string;
    taxRate: number;
    primaryColor: string;
    secondaryColor: string;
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

export function ProductsClient({
  initialProducts,
  initialTotal,
  initialCategories,
  role,
  company,
}: ProductsClientProps) {
  const canManage = role === "OWNER" || role === "ADMIN";
  const canSeeCost = role !== "SELLER";
  const brandText = getReadableTextColor(company.primaryColor || "#2563eb");

  // Listado y paginación
  const [products, setProducts] = useState<SerializedProduct[]>(initialProducts);
  const [categories, setCategories] = useState<CategoryItem[]>(initialCategories);
  const [total, setTotal] = useState<number>(initialTotal);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(Math.max(1, Math.ceil(initialTotal / 20)));
  const [loadingList, setLoadingList] = useState<boolean>(false);

  // Filtros
  const [search, setSearch] = useState<string>("");
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("active");
  const [filterPublished, setFilterPublished] = useState<string>("ALL");

  // Feedback global
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modal de Producto
  const [isProductModalOpen, setIsProductModalOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<SerializedProduct | null>(null);
  const [formType, setFormType] = useState<"PRODUCT" | "SERVICE">("PRODUCT");
  const [formName, setFormName] = useState<string>("");
  const [formSku, setFormSku] = useState<string>("");
  const [formCategoryId, setFormCategoryId] = useState<string>("");
  const [formDescription, setFormDescription] = useState<string>("");
  const [formPrice, setFormPrice] = useState<string>("");
  const [formCost, setFormCost] = useState<string>("0");
  const [formTaxPercent, setFormTaxPercent] = useState<string>(String(Math.round(company.taxRate * 100)));
  const [formTrackStock, setFormTrackStock] = useState<boolean>(true);
  const [formMinStock, setFormMinStock] = useState<string>("5");
  const [formImageUrl, setFormImageUrl] = useState<string | null>(null);
  const [formIsPublished, setFormIsPublished] = useState<boolean>(true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [imageError, setImageError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState<boolean>(false);
  const [savingProduct, setSavingProduct] = useState<boolean>(false);

  // Modal de Categorías
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState<boolean>(false);
  const [newCategoryName, setNewCategoryName] = useState<string>("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState<boolean>(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState<string>("");

  const showSuccess = (msg: string) => {
    setSuccessMessage(msg);
    setErrorMessage(null);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  const showError = (msg: string) => {
    setErrorMessage(msg);
    setSuccessMessage(null);
  };

  const fetchProducts = useCallback(
    async (opts?: {
      page?: number;
      search?: string;
      type?: string;
      categoryId?: string;
      status?: string;
      published?: string;
    }) => {
      setLoadingList(true);
      try {
        const params = new URLSearchParams();
        const qSearch = opts?.search ?? search;
        const qType = opts?.type ?? filterType;
        const qCat = opts?.categoryId ?? filterCategory;
        const qStatus = opts?.status ?? filterStatus;
        const qPub = opts?.published ?? filterPublished;
        const qPage = opts?.page ?? page;

        if (qSearch.trim()) params.set("search", qSearch.trim());
        if (qType !== "ALL") params.set("type", qType);
        if (qCat !== "ALL") params.set("categoryId", qCat);
        params.set("status", qStatus);
        if (qPub !== "ALL") params.set("published", qPub);
        params.set("page", String(qPage));
        params.set("pageSize", "20");

        const res = await fetch(`/api/v1/products?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al consultar productos");

        setProducts(data.products || []);
        setTotal(data.pagination?.total ?? 0);
        setTotalPages(data.pagination?.totalPages ?? 1);
      } catch (err: unknown) {
        showError(err instanceof Error ? err.message : "No se pudieron cargar los productos");
      } finally {
        setLoadingList(false);
      }
    },
    [search, filterType, filterCategory, filterStatus, filterPublished, page]
  );

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/categories");
      const data = await res.json();
      if (res.ok && Array.isArray(data.categories)) {
        setCategories(data.categories);
      }
    } catch {
      // Silencioso en recarga secundaria
    }
  }, []);

  // Recargar listado al cambiar filtros o búsqueda (con pequeño debounce para búsqueda)
  const [hasInteracted, setHasInteracted] = useState(false);
  useEffect(() => {
    if (!hasInteracted) return;
    const timer = setTimeout(() => {
      fetchProducts({ page });
    }, 180);
    return () => clearTimeout(timer);
  }, [search, filterType, filterCategory, filterStatus, filterPublished, page, hasInteracted, fetchProducts]);

  // Abrir modal para crear producto nuevo
  const openNewProductModal = () => {
    setEditingProduct(null);
    setFormType("PRODUCT");
    setFormName("");
    setFormSku("");
    setFormCategoryId("");
    setFormDescription("");
    setFormPrice("");
    setFormCost("0");
    setFormTaxPercent(String(Math.round(company.taxRate * 100)));
    setFormTrackStock(true);
    setFormMinStock("5");
    setFormImageUrl(null);
    setFormIsPublished(true);
    setFieldErrors({});
    setImageError(null);
    setIsProductModalOpen(true);
  };

  // Abrir modal para editar producto existente
  const openEditProductModal = (prod: SerializedProduct) => {
    setEditingProduct(prod);
    setFormType(prod.type);
    setFormName(prod.name);
    setFormSku(prod.sku);
    setFormCategoryId(prod.categoryId || "");
    setFormDescription(prod.description || "");
    setFormPrice(String(prod.price));
    setFormCost(prod.cost !== undefined ? String(prod.cost) : "0");
    setFormTaxPercent(String(Math.round(prod.taxRate * 100)));
    setFormTrackStock(prod.trackStock);
    setFormMinStock(String(prod.minStock));
    setFormImageUrl(prod.imageUrl);
    setFormIsPublished(prod.isPublished);
    setFieldErrors({});
    setImageError(null);
    setIsProductModalOpen(true);
  };

  // Subir imagen de producto
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImageError(null);
    setUploadingImage(true);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const res = await fetch("/api/v1/products/image", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setImageError(data.error || "Imagen no válida");
        return;
      }

      setFormImageUrl(data.imageUrl);
    } catch {
      setImageError("Error de conexión al cargar la imagen");
    } finally {
      setUploadingImage(false);
    }
  };

  // Guardar producto o servicio
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    // Pre-validación en cliente para feedback inmediato por campo (CA-06.4)
    const errors: Record<string, string> = {};
    if (formName.trim().length < 2) {
      errors.name = "El nombre es obligatorio (mínimo 2 caracteres)";
    }
    if (!formSku.trim()) {
      errors.sku = "El SKU es obligatorio";
    }
    const parsedPrice = Number(formPrice);
    if (formPrice === "" || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      errors.price = "El precio final debe ser un número positivo mayor a 0";
    }
    const parsedCost = Number(formCost);
    if (formCost === "" || Number.isNaN(parsedCost) || parsedCost < 0) {
      errors.cost = "El costo no puede ser negativo";
    }
    const parsedTax = Number(formTaxPercent);
    if (Number.isNaN(parsedTax) || parsedTax < 0 || parsedTax > 100) {
      errors.taxRate = "El impuesto debe estar entre 0% y 100%";
    }
    const parsedMinStock = Number(formMinStock);
    if (
      formType === "PRODUCT" &&
      formTrackStock &&
      (Number.isNaN(parsedMinStock) || parsedMinStock < 0 || !Number.isInteger(parsedMinStock))
    ) {
      errors.minStock = "El stock mínimo debe ser un número entero igual o mayor a 0";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        type: formType,
        name: formName.trim(),
        sku: formSku.trim(),
        categoryId: formCategoryId || null,
        description: formDescription.trim() || null,
        price: parsedPrice,
        cost: parsedCost,
        taxRate: parsedTax / 100,
        trackStock: formType === "SERVICE" ? false : formTrackStock,
        minStock: formType === "SERVICE" || !formTrackStock ? 0 : parsedMinStock,
        imageUrl: formImageUrl,
        isPublished: formIsPublished,
      };

      const url = editingProduct ? `/api/v1/products/${editingProduct.id}` : "/api/v1/products";
      const method = editingProduct ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.fieldErrors) {
          setFieldErrors(data.fieldErrors);
        } else {
          setFieldErrors({ general: data.error || "No se pudo guardar el elemento" });
        }
        return;
      }

      setIsProductModalOpen(false);
      showSuccess(
        editingProduct
          ? `"${data.product.name}" actualizado exitosamente`
          : `"${data.product.name}" creado exitosamente`
      );
      await fetchProducts({ page: 1 });
      setPage(1);
    } catch {
      setFieldErrors({ general: "Error de conexión al guardar" });
    } finally {
      setSavingProduct(false);
    }
  };

  // Desactivar / Reactivar producto (CA-06.6)
  const handleToggleProductStatus = async (prod: SerializedProduct) => {
    try {
      if (prod.isActive) {
        const res = await fetch(`/api/v1/products/${prod.id}`, {
          method: "DELETE",
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "No se pudo desactivar el producto");
        showSuccess(`"${prod.name}" desactivado del catálogo activo`);
      } else {
        const res = await fetch(`/api/v1/products/${prod.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: true }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "No se pudo reactivar el producto");
        showSuccess(`"${prod.name}" reactivado en el catálogo`);
      }
      await fetchProducts();
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Error al actualizar estado");
    }
  };

  // Gestión de categorías (CA-06.9)
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCategoryError(null);
    if (newCategoryName.trim().length < 2) {
      setCategoryError("Ingrese al menos 2 caracteres para el nombre");
      return;
    }

    setSavingCategory(true);
    try {
      const res = await fetch("/api/v1/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newCategoryName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCategoryError(data.error || "Error al crear categoría");
        return;
      }

      setNewCategoryName("");
      await fetchCategories();
      showSuccess(`Categoría "${data.category.name}" guardada`);
    } catch {
      setCategoryError("Error de conexión al crear categoría");
    } finally {
      setSavingCategory(false);
    }
  };

  const handleRenameCategory = async (catId: string) => {
    if (editingCategoryName.trim().length < 2) {
      setCategoryError("El nombre debe tener al menos 2 caracteres");
      return;
    }
    setCategoryError(null);
    try {
      const res = await fetch(`/api/v1/categories/${catId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editingCategoryName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCategoryError(data.error || "Error al renombrar categoría");
        return;
      }
      setEditingCategoryId(null);
      await fetchCategories();
      await fetchProducts();
      showSuccess("Categoría actualizada");
    } catch {
      setCategoryError("Error de conexión al renombrar categoría");
    }
  };

  const handleDeactivateCategory = async (catId: string) => {
    setCategoryError(null);
    try {
      const res = await fetch(`/api/v1/categories/${catId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setCategoryError(data.error || "Error al desactivar categoría");
        return;
      }
      if (filterCategory === catId) {
        setFilterCategory("ALL");
      }
      await fetchCategories();
      showSuccess("Categoría desactivada");
    } catch {
      setCategoryError("Error de conexión al desactivar categoría");
    }
  };

  return (
    <div className="space-y-6">
      {/* Notificaciones Toast */}
      {successMessage && (
        <div
          data-testid="toast-success"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl font-medium text-sm"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          data-testid="toast-error"
          className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm font-medium"
        >
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span className="flex-1">{errorMessage}</span>
          <button onClick={() => setErrorMessage(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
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
              <Package className="w-5 h-5" />
            </span>
            Catálogo de Productos y Servicios
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Administra los ítems comerciales de <span className="font-semibold text-slate-800">{company.name}</span> ({company.currency}).
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="categories-manage-btn"
              onClick={() => {
                setCategoryError(null);
                setEditingCategoryId(null);
                setIsCategoriesModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-700 rounded-xl text-sm font-semibold hover:bg-slate-50 shadow-xs transition"
            >
              <Tag className="w-4 h-4 text-slate-500" />
              Categorías ({categories.length})
            </button>

            <button
              type="button"
              data-testid="products-new-btn"
              onClick={openNewProductModal}
              style={{ backgroundColor: company.primaryColor, color: brandText }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              Nuevo Producto / Servicio
            </button>
          </div>
        )}
      </div>

      {/* Barra de búsqueda y filtros */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            data-testid="products-search-input"
            value={search}
            onChange={(e) => {
              setHasInteracted(true);
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre o SKU..."
            className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>

        <select
          data-testid="products-filter-type"
          value={filterType}
          onChange={(e) => {
            setHasInteracted(true);
            setFilterType(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="ALL">Todos los tipos</option>
          <option value="PRODUCT">Productos</option>
          <option value="SERVICE">Servicios</option>
        </select>

        <select
          data-testid="products-filter-category"
          value={filterCategory}
          onChange={(e) => {
            setHasInteracted(true);
            setFilterCategory(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="ALL">Todas las categorías</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            data-testid="products-filter-status"
            value={filterStatus}
            onChange={(e) => {
              setHasInteracted(true);
              setFilterStatus(e.target.value);
              setPage(1);
            }}
            className="flex-1 px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
            <option value="all">Todos</option>
          </select>

          <select
            data-testid="products-filter-published"
            value={filterPublished}
            onChange={(e) => {
              setHasInteracted(true);
              setFilterPublished(e.target.value);
              setPage(1);
            }}
            className="flex-1 px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Catálogo: Todos</option>
            <option value="true">Publicados</option>
            <option value="false">Ocultos</option>
          </select>
        </div>
      </div>

      {/* Tabla del Catálogo */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            {loadingList ? "Actualizando..." : `${total} ${total === 1 ? "ítem encontrado" : "ítems encontrados"}`}
          </span>
          {!canSeeCost && (
            <span className="text-xs text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
              Vista comercial (costos protegidos)
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table data-testid="products-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Producto / Servicio</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4 text-right">Precio Final</th>
                {canSeeCost && <th className="py-3 px-4 text-right">Costo</th>}
                <th className="py-3 px-4 text-center">Existencias</th>
                <th className="py-3 px-4 text-center">Catálogo</th>
                {canManage && <th className="py-3 px-4 text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={canSeeCost ? (canManage ? 9 : 8) : canManage ? 8 : 7} className="py-12 text-center text-slate-500">
                    <Package className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="font-medium text-slate-700">No hay productos o servicios registrados con los filtros actuales.</p>
                    {canManage && (
                      <button
                        type="button"
                        onClick={openNewProductModal}
                        className="mt-3 text-xs font-semibold text-blue-600 hover:underline"
                      >
                        + Crear el primer producto o servicio
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                products.map((prod) => (
                  <tr
                    key={prod.id}
                    data-testid={`product-row-${prod.sku}`}
                    className={`hover:bg-slate-50/70 transition ${!prod.isActive ? "opacity-60 bg-slate-50/40" : ""}`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                          {prod.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={prod.imageUrl}
                              alt={prod.name}
                              className="w-full h-full object-cover"
                            />
                          ) : prod.type === "SERVICE" ? (
                            <Wrench className="w-4 h-4 text-indigo-500" />
                          ) : (
                            <Package className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate max-w-[220px]">
                            {prod.name}
                          </div>
                          {prod.description && (
                            <div className="text-xs text-slate-500 truncate max-w-[220px]">
                              {prod.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 font-semibold whitespace-nowrap">
                      {prod.sku}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          prod.type === "SERVICE"
                            ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                            : "bg-blue-50 text-blue-700 border border-blue-200"
                        }`}
                      >
                        {prod.type === "SERVICE" ? "Servicio" : "Producto"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {prod.categoryName || <span className="text-slate-400">Sin categoría</span>}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900">
                      {formatMoney(prod.price, company.currency)}
                    </td>
                    {canSeeCost && (
                      <td
                        data-testid="product-cost-cell"
                        className="py-3 px-4 text-right text-slate-600 font-medium"
                      >
                        {formatMoney(prod.cost ?? 0, company.currency)}
                      </td>
                    )}
                    <td className="py-3 px-4 text-center">
                      {prod.type === "SERVICE" || !prod.trackStock ? (
                        <span className="text-xs text-slate-400 italic">Sin control</span>
                      ) : (
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            prod.currentStock <= prod.minStock
                              ? "bg-amber-100 text-amber-800 border border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {prod.currentStock} u.
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {prod.isPublished ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                          <Globe className="w-3 h-3" />
                          Público
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                          <EyeOff className="w-3 h-3" />
                          Interno
                        </span>
                      )}
                    </td>
                    {canManage && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditProductModal(prod)}
                            data-testid={`product-edit-btn-${prod.sku}`}
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-600 transition"
                            title="Editar"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            data-testid="product-deactivate-btn"
                            onClick={() => handleToggleProductStatus(prod)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                              prod.isActive
                                ? "text-rose-600 hover:bg-rose-50 border border-rose-200"
                                : "text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {prod.isActive ? "Desactivar" : "Activar"}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación en servidor */}
        {totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Página {page} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="products-pagination-prev"
                disabled={page <= 1}
                onClick={() => {
                  setHasInteracted(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                Anterior
              </button>
              <button
                type="button"
                data-testid="products-pagination-next"
                disabled={page >= totalPages}
                onClick={() => {
                  setHasInteracted(true);
                  setPage((p) => Math.min(totalPages, p + 1));
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Creación / Edición de Producto o Servicio */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 border border-slate-200 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
              <h2 className="text-lg font-bold text-slate-900">
                {editingProduct ? "Editar Producto / Servicio" : "Nuevo Producto / Servicio"}
              </h2>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {fieldErrors.general && (
              <div
                data-testid="product-form-error"
                className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium rounded-xl flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{fieldErrors.general}</span>
              </div>
            )}

            <form onSubmit={handleSaveProduct} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Tipo
                  </label>
                  <select
                    data-testid="product-type-select"
                    value={formType}
                    onChange={(e) => {
                      const val = e.target.value as "PRODUCT" | "SERVICE";
                      setFormType(val);
                      if (val === "SERVICE") {
                        setFormTrackStock(false);
                        setFormMinStock("0");
                      } else {
                        setFormTrackStock(true);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="PRODUCT">Producto</option>
                    <option value="SERVICE">Servicio</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Nombre *
                  </label>
                  <input
                    type="text"
                    data-testid="product-name-input"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ej. Café Molido Origen 250g"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {fieldErrors.name && (
                    <p data-testid="product-field-error-name" className="text-xs text-rose-600 mt-1 font-medium">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    SKU (Código Único) *
                  </label>
                  <input
                    type="text"
                    data-testid="product-sku-input"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="Ej. CAF-ORI-250"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {fieldErrors.sku && (
                    <p data-testid="product-field-error-sku" className="text-xs text-rose-600 mt-1 font-medium">
                      {fieldErrors.sku}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Categoría
                  </label>
                  <select
                    data-testid="product-category-select"
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Sin categoría</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Descripción
                </label>
                <textarea
                  rows={2}
                  data-testid="product-description-input"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Descripción breve para el equipo y catálogo público..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Precio Final ({company.currency}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    data-testid="product-price-input"
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {fieldErrors.price && (
                    <p data-testid="product-field-error-price" className="text-xs text-rose-600 mt-1 font-medium">
                      {fieldErrors.price}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Costo Unitario ({company.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    data-testid="product-cost-input"
                    value={formCost}
                    onChange={(e) => setFormCost(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {fieldErrors.cost && (
                    <p data-testid="product-field-error-cost" className="text-xs text-rose-600 mt-1 font-medium">
                      {fieldErrors.cost}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Impuesto Incluido (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    data-testid="product-tax-input"
                    value={formTaxPercent}
                    onChange={(e) => setFormTaxPercent(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {fieldErrors.taxRate && (
                    <p data-testid="product-field-error-taxRate" className="text-xs text-rose-600 mt-1 font-medium">
                      {fieldErrors.taxRate}
                    </p>
                  )}
                </div>
              </div>

              {/* Control de Stock (solo para PRODUCT) */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                {formType === "SERVICE" ? (
                  <p className="text-xs text-slate-600">
                    Los ítems de tipo <strong>Servicio</strong> no llevan control de inventario ni aparecen en las tablas de existencias.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="product-track-stock-toggle"
                        checked={formTrackStock}
                        onChange={(e) => setFormTrackStock(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-sm font-semibold text-slate-800">
                        Controlar existencias en inventario
                      </span>
                    </label>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                        Stock Mínimo de Alerta
                      </label>
                      <input
                        type="number"
                        min={0}
                        disabled={!formTrackStock}
                        data-testid="product-min-stock-input"
                        value={formMinStock}
                        onChange={(e) => setFormMinStock(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm disabled:opacity-50 bg-white"
                      />
                      {fieldErrors.minStock && (
                        <p data-testid="product-field-error-minStock" className="text-xs text-rose-600 mt-1 font-medium">
                          {fieldErrors.minStock}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Imagen y Publicación */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Imagen (JPG, PNG, WebP · Máx. 2 MB)
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                      {formImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={formImageUrl}
                          alt="Vista previa"
                          data-testid="product-image-preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        data-testid="product-image-upload"
                        onChange={handleImageUpload}
                        disabled={uploadingImage}
                        className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
                      />
                      {uploadingImage && (
                        <p className="text-xs text-blue-600 mt-1 flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" /> Subiendo imagen...
                        </p>
                      )}
                      {imageError && (
                        <p data-testid="product-image-error" className="text-xs text-rose-600 mt-1 font-medium">
                          {imageError}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-4">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="product-publish-toggle"
                      checked={formIsPublished}
                      onChange={(e) => setFormIsPublished(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm font-semibold text-slate-800">
                      Visible en el catálogo digital público
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="product-save-btn"
                  disabled={savingProduct || uploadingImage}
                  style={{ backgroundColor: company.primaryColor, color: brandText }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition"
                >
                  {savingProduct && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingProduct ? "Guardar Cambios" : "Guardar Producto"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Gestión de Categorías (CA-06.9) */}
      {isCategoriesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Tag className="w-5 h-5 text-blue-600" />
                Categorías del Catálogo
              </h2>
              <button
                type="button"
                onClick={() => setIsCategoriesModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {categoryError && (
              <div className="mb-3 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium rounded-xl">
                {categoryError}
              </div>
            )}

            <form onSubmit={handleCreateCategory} className="flex gap-2 mb-5">
              <input
                type="text"
                data-testid="category-name-input"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Nueva categoría (ej. Café en Grano)"
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                data-testid="category-save-btn"
                disabled={savingCategory}
                style={{ backgroundColor: company.primaryColor, color: brandText }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {savingCategory ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Guardar
              </button>
            </form>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {categories.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  Aún no hay categorías creadas en esta empresa.
                </p>
              ) : (
                categories.map((cat) => (
                  <div
                    key={cat.id}
                    data-testid={`category-row-${cat.id}`}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
                  >
                    {editingCategoryId === cat.id ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          type="text"
                          data-testid={`category-rename-input-${cat.id}`}
                          value={editingCategoryName}
                          onChange={(e) => setEditingCategoryName(e.target.value)}
                          className="flex-1 px-2.5 py-1 rounded-lg border border-blue-400 text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameCategory(cat.id)}
                          className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                          title="Confirmar"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCategoryId(null)}
                          className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                          title="Cancelar"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <span className="font-semibold text-slate-800">{cat.name}</span>
                          <span className="ml-2 text-xs text-slate-400">({cat.productCount})</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCategoryId(cat.id);
                              setEditingCategoryName(cat.name);
                            }}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg"
                            title="Renombrar"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-testid={`category-deactivate-btn-${cat.id}`}
                            onClick={() => handleDeactivateCategory(cat.id)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                            title="Desactivar categoría"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
