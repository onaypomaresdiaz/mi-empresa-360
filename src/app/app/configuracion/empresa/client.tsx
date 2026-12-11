"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Palette,
  Save,
  Upload,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Globe,
  Copy,
  Check,
  Download,
  ExternalLink,
  QrCode,
} from "lucide-react";
import { Role } from "@prisma/client";

interface CompanyData {
  id: string;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
  taxRate: number;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  ticketFooter: string;
  maxSellerDiscount: number;
  quoteValidityDays: number;
  aiRealModeAllowed: boolean;
  isCatalogActive: boolean;
  catalogMessage: string | null;
}

interface ClientProps {
  company: CompanyData;
  role: Role;
  appUrl: string;
}

// Cálculo de Luminancia Relativa y Contraste WCAG 2.1
function getLuminance(hex: string): number {
  try {
    const clean = hex.replace("#", "");
    const fullHex =
      clean.length === 3
        ? clean
            .split("")
            .map((c) => c + c)
            .join("")
        : clean;
    const r = parseInt(fullHex.substring(0, 2), 16) / 255;
    const g = parseInt(fullHex.substring(2, 4), 16) / 255;
    const b = parseInt(fullHex.substring(4, 6), 16) / 255;

    const [R, G, B] = [r, g, b].map((v) => {
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });

    return R * 0.2126 + G * 0.7152 + B * 0.0722;
  } catch {
    return 0.5;
  }
}

function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = getLuminance(hex1);
  const l2 = getLuminance(hex2);
  const max = Math.max(l1, l2);
  const min = Math.min(l1, l2);
  return (max + 0.05) / (min + 0.05);
}

export function CompanySettingsClient({ company, role, appUrl }: ClientProps) {
  const router = useRouter();

  // Estados del formulario
  const [name, setName] = useState(company.name);
  const [currency, setCurrency] = useState(company.currency);
  const [timezone, setTimezone] = useState(company.timezone);
  const [taxRate, setTaxRate] = useState(Math.round(company.taxRate * 100)); // En porcentaje (ej. 16)
  const [maxSellerDiscount, setMaxSellerDiscount] = useState(company.maxSellerDiscount);
  const [quoteValidityDays, setQuoteValidityDays] = useState(company.quoteValidityDays);
  const [ticketFooter, setTicketFooter] = useState(company.ticketFooter);
  const [primaryColor, setPrimaryColor] = useState(company.primaryColor || "#2563eb");
  const [secondaryColor, setSecondaryColor] = useState(company.secondaryColor || "#1e293b");
  const [logoUrl, setLogoUrl] = useState<string | null>(company.logoUrl);
  const [aiRealModeAllowed, setAiRealModeAllowed] = useState(company.aiRealModeAllowed);

  // Estados del Catálogo Digital Público (HU-15)
  const [isCatalogActive, setIsCatalogActive] = useState(company.isCatalogActive);
  const [slug, setSlug] = useState(company.slug);
  const [savedSlug, setSavedSlug] = useState(company.slug);
  const [catalogMessage, setCatalogMessage] = useState(company.catalogMessage || "");
  const [slugError, setSlugError] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrVersion, setQrVersion] = useState(1);

  // Estados de retroalimentación
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState("");
  const [saving, setSaving] = useState(false);
  const [toastSuccess, setToastSuccess] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const isOwner = role === "OWNER";

  // Verificación de contraste con texto blanco
  const contrastWithWhite = getContrastRatio(primaryColor, "#ffffff");
  const hasLowContrast = contrastWithWhite < 4.5;
  const buttonTextColor = hasLowContrast ? "#000000" : "#ffffff";

  // Manejo de carga de logotipo
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLogoError("");
    setToastSuccess("");
    setLogoUploading(true);

    const formData = new FormData();
    formData.append("logo", file);

    try {
      const res = await fetch("/api/v1/companies/current/logo", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setLogoError(data.error || "No fue posible subir el archivo");
      } else {
        setLogoUrl(data.logoUrl);
        setToastSuccess("Logotipo actualizado correctamente");
        router.refresh();
      }
    } catch {
      setLogoError("Error de conexión al cargar la imagen");
    } finally {
      setLogoUploading(false);
      e.target.value = "";
    }
  };

  // Guardar configuración general
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSlugError("");
    setToastSuccess("");
    setSaving(true);

    try {
      const res = await fetch("/api/v1/companies/current", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          currency,
          timezone,
          taxRate: taxRate / 100, // Convertir a decimal (0.16)
          maxSellerDiscount: Number(maxSellerDiscount),
          quoteValidityDays: Number(quoteValidityDays),
          ticketFooter: ticketFooter.trim(),
          primaryColor,
          secondaryColor,
          isCatalogActive,
          slug: slug.toLowerCase().trim(),
          catalogMessage: catalogMessage.trim() || null,
          ...(isOwner ? { aiRealModeAllowed } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.field === "slug") {
          setSlugError(data.error || "Enlace público inválido o ya en uso");
        } else {
          setErrorMessage(data.error || "No fue posible guardar los cambios");
        }
      } else {
        const nextSlug = data.company?.slug || slug.toLowerCase().trim();
        setSlug(nextSlug);
        setSavedSlug(nextSlug);
        setQrVersion((v) => v + 1);
        setToastSuccess("Configuración de empresa guardada exitosamente");
        router.refresh();
      }
    } catch {
      setErrorMessage("Error de conexión al guardar la configuración");
    } finally {
      setSaving(false);
    }
  };

  const normalizedBaseUrl = appUrl.replace(/\/+$/, "");
  const publicCatalogUrl = `${normalizedBaseUrl}/c/${savedSlug}`;

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(publicCatalogUrl);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="border-b border-slate-200 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Configuración de la Empresa
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Personaliza la identidad visual, parámetros operativos y políticas para <span className="font-semibold text-slate-800">{company.name}</span>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold uppercase tracking-wider border border-slate-200">
            Rol: {role}
          </span>
        </div>
      </div>

      {/* Alerta de Éxito */}
      {toastSuccess && (
        <div
          data-testid="toast-success"
          className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-3 animate-fade-in"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span className="font-medium">{toastSuccess}</span>
        </div>
      )}

      {/* Alerta de Error */}
      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-3 animate-fade-in">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} data-testid="settings-company-form" className="space-y-8">
        {/* SECCIÓN 1: Identidad Visual y Logotipo */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
            <Palette className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">Identidad Visual y Colores de Marca</h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Columna izquierda: Logotipo y Colores */}
            <div className="space-y-6">
              {/* Carga de Logotipo */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">
                  Logotipo Corporativo
                </label>
                <div className="flex items-center gap-4">
                  <div
                    data-testid="settings-logo-preview"
                    className="w-20 h-20 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0"
                  >
                    {logoUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={logoUrl}
                        alt="Vista previa de logo"
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <span className="text-xs text-slate-400 font-medium text-center px-1">
                        Sin logo
                      </span>
                    )}
                  </div>

                  <div className="flex-1 space-y-1">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer shadow-xs transition">
                      <Upload className="w-4 h-4 text-slate-500" />
                      <span>{logoUploading ? "Subiendo..." : "Subir nuevo logo"}</span>
                      <input
                        type="file"
                        data-testid="settings-logo-upload"
                        accept=".jpg,.jpeg,.png,.webp"
                        onChange={handleLogoUpload}
                        disabled={logoUploading}
                        className="hidden"
                      />
                    </label>
                    <p className="text-xs text-slate-400">
                      Formatos permitidos: JPG, PNG o WebP. Tamaño máximo: 2 MB.
                    </p>
                  </div>
                </div>

                {logoError && (
                  <p
                    data-testid="settings-logo-error"
                    className="mt-2 text-xs text-rose-600 font-medium flex items-center gap-1.5"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{logoError}</span>
                  </p>
                )}
              </div>

              {/* Colores Primario y Secundario */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Color Primario
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="w-10 h-10 rounded-lg border border-slate-300 cursor-pointer p-0.5 shrink-0"
                    />
                    <input
                      type="text"
                      data-testid="settings-primary-color-input"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono uppercase text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Color Secundario
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="w-10 h-10 rounded-lg border border-slate-300 cursor-pointer p-0.5 shrink-0"
                    />
                    <input
                      type="text"
                      data-testid="settings-secondary-color-input"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono uppercase text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
                    />
                  </div>
                </div>
              </div>

              {/* Advertencia de Contraste WCAG (CA-04.4) */}
              {hasLowContrast && (
                <div
                  data-testid="settings-contrast-warning"
                  className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5 leading-relaxed"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Advertencia de contraste: </span>
                    El color primario ({primaryColor}) tiene una relación de contraste con texto blanco de {contrastWithWhite.toFixed(2)}:1, inferior al mínimo recomendado de 4.5:1 (WCAG AA). Los textos interactivos se ajustarán automáticamente a negro para garantizar legibilidad.
                  </div>
                </div>
              )}
            </div>

            {/* Columna derecha: Vista Previa en Vivo (CA-04.4, data-testid="settings-brand-preview") */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">
                Vista Previa de Marca en Vivo
              </label>
              <div
                data-testid="settings-brand-preview"
                className="border border-slate-200 rounded-xl p-5 bg-slate-50 space-y-4"
              >
                {/* Cabecera simulada */}
                <div className="bg-white border border-slate-200 rounded-lg p-3 flex items-center justify-between shadow-xs">
                  <div className="flex items-center gap-2">
                    {logoUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={logoUrl} alt="Logo" className="w-6 h-6 object-contain rounded" />
                    ) : (
                      <div
                        className="w-6 h-6 rounded flex items-center justify-center text-xs font-bold"
                        style={{ backgroundColor: primaryColor, color: buttonTextColor }}
                      >
                        360
                      </div>
                    )}
                    <span className="text-xs font-bold text-slate-800 truncate max-w-[120px]">
                      {name || "Tu Negocio"}
                    </span>
                  </div>
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                    style={{ backgroundColor: `${secondaryColor}15`, color: secondaryColor }}
                  >
                    Abierto
                  </span>
                </div>

                {/* Botón interactivo con color primario */}
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 font-medium">Botón de acción:</span>
                  <button
                    type="button"
                    style={{ backgroundColor: primaryColor, color: buttonTextColor }}
                    className="w-full py-2 px-3 rounded-lg text-xs font-bold shadow-xs transition"
                  >
                    Confirmar Venta en Caja
                  </button>
                </div>

                {/* Tarjeta de producto de catálogo */}
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-xs font-bold text-slate-800">Producto Destacado</p>
                      <p className="text-[10px] text-slate-400">Categoría Oficial</p>
                    </div>
                    <span
                      className="text-xs font-black"
                      style={{ color: primaryColor }}
                    >
                      $ 24.50 {currency}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <span
                      className="text-[10px] px-2 py-0.5 rounded font-medium"
                      style={{ backgroundColor: `${primaryColor}20`, color: primaryColor }}
                    >
                      En Stock
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECCIÓN 2: Parámetros Generales y Operativos */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
            <Building2 className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">Parámetros Generales y Operativos</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Nombre de la empresa */}
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Nombre de la Empresa
              </label>
              <input
                type="text"
                data-testid="settings-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
              />
            </div>

            {/* Moneda */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Moneda Base
              </label>
              <select
                data-testid="settings-currency-select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
              >
                <option value="USD">USD ($ - Dólar Estadounidense)</option>
                <option value="EUR">EUR (€ - Euro)</option>
                <option value="COP">COP ($ - Peso Colombiano)</option>
                <option value="MXN">MXN ($ - Peso Mexicano)</option>
                <option value="PEN">PEN (S/ - Sol Peruano)</option>
                <option value="CLP">CLP ($ - Peso Chileno)</option>
                <option value="ARS">ARS ($ - Peso Argentino)</option>
              </select>
            </div>

            {/* Zona Horaria */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Zona Horaria
              </label>
              <select
                data-testid="settings-timezone-select"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
              >
                <option value="America/Bogota">América/Bogotá (UTC-5)</option>
                <option value="America/Lima">América/Lima (UTC-5)</option>
                <option value="America/Mexico_City">América/Ciudad de México (UTC-6)</option>
                <option value="America/Santiago">América/Santiago (UTC-3)</option>
                <option value="America/Argentina/Buenos_Aires">América/Buenos Aires (UTC-3)</option>
                <option value="Europe/Madrid">Europa/Madrid (UTC+1)</option>
                <option value="America/New_York">América/Nueva York (UTC-5)</option>
              </select>
            </div>

            {/* Impuesto por defecto */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Impuesto / IVA por Defecto (%)
              </label>
              <div className="relative">
                <input
                  type="number"
                  data-testid="settings-tax-input"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value))}
                  min="0"
                  max="100"
                  step="0.1"
                  required
                  className="w-full pl-3.5 pr-8 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
                />
                <span className="absolute right-3 top-2.5 text-slate-400 text-sm">%</span>
              </div>
            </div>

            {/* Descuento máximo del vendedor */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Descuento Máximo Vendedor (%)
              </label>
              <div className="relative">
                <input
                  type="number"
                  data-testid="settings-max-discount-input"
                  value={maxSellerDiscount}
                  onChange={(e) => setMaxSellerDiscount(Number(e.target.value))}
                  min="0"
                  max="100"
                  required
                  className="w-full pl-3.5 pr-8 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
                />
                <span className="absolute right-3 top-2.5 text-slate-400 text-sm">%</span>
              </div>
            </div>

            {/* Vigencia de Cotizaciones */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Vigencia de Cotizaciones (Días)
              </label>
              <div className="relative">
                <input
                  type="number"
                  data-testid="settings-quote-validity-input"
                  value={quoteValidityDays}
                  onChange={(e) => setQuoteValidityDays(Number(e.target.value))}
                  min="1"
                  max="365"
                  required
                  className="w-full pl-3.5 pr-12 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
                />
                <span className="absolute right-3 top-2.5 text-slate-400 text-sm">días</span>
              </div>
            </div>

            {/* Pie de Ticket de Venta */}
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Pie de Ticket / Mensaje de Agradecimiento
              </label>
              <input
                type="text"
                data-testid="settings-ticket-footer-input"
                value={ticketFooter}
                onChange={(e) => setTicketFooter(e.target.value)}
                placeholder="¡Gracias por su compra! Vuelva pronto."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
              />
            </div>
          </div>
        </div>

        {/* SECCIÓN 3: Políticas de Inteligencia Artificial (RNF-SEG-14 / CA-04.6) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
            <Sparkles className="w-5 h-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">Políticas de Inteligencia Artificial</h2>
          </div>

          <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900">
                Permitir el modo real de IA en esta empresa
              </p>
              <p className="text-xs text-slate-500 max-w-xl leading-relaxed">
                Autoriza a los miembros de la empresa a utilizar sus propias claves de Google Gemini para consultas en modo real. Si se desactiva, todas las consultas al Asistente IA operarán en modo simulado estricto sin costo.
              </p>
              {!isOwner && (
                <p className="text-xs font-semibold text-amber-700 pt-1">
                  Nota: Solo el Propietario tiene permisos para alternar esta política empresarial.
                </p>
              )}
            </div>

            <div className="shrink-0 pt-1">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="settings-ai-policy-toggle"
                  checked={aiRealModeAllowed}
                  onChange={(e) => isOwner && setAiRealModeAllowed(e.target.checked)}
                  disabled={!isOwner}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:after:w-5 after:w-5 after:transition-all peer-checked:bg-indigo-600 peer-disabled:opacity-50 peer-disabled:cursor-not-allowed"></div>
              </label>
            </div>
          </div>
        </div>

        {/* SECCIÓN 4: Catálogo Digital Público y Código QR (HU-15) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 flex-wrap">
            <div className="flex items-center gap-2.5">
              <Globe className="w-5 h-5 text-emerald-600" />
              <div>
                <h2 className="text-lg font-bold text-slate-900">Catálogo Digital Público y Código QR</h2>
                <p className="text-xs text-slate-500">
                  Comparte tu vitrina comercial móvil sin registro para tus clientes con enlace único y código QR descargable.
                </p>
              </div>
            </div>

            <label className="inline-flex items-center gap-3 cursor-pointer">
              <span className="text-xs font-bold uppercase text-slate-600">
                {isCatalogActive ? "Catálogo Activo" : "Catálogo Desactivado"}
              </span>
              <span className="relative inline-flex items-center">
                <input
                  type="checkbox"
                  data-testid="catalog-settings-enabled-toggle"
                  checked={isCatalogActive}
                  onChange={(e) => setIsCatalogActive(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 space-y-4">
              {/* Slug único */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Identificador de Enlace Público (Slug)
                </label>
                <div className="flex items-center">
                  <span className="px-3 py-2.5 bg-slate-100 border border-r-0 border-slate-300 rounded-l-xl text-xs font-mono text-slate-500 shrink-0">
                    /c/
                  </span>
                  <input
                    type="text"
                    data-testid="catalog-slug-input"
                    value={slug}
                    onChange={(e) => {
                      setSlug(e.target.value.toLowerCase());
                      setSlugError("");
                    }}
                    placeholder="mi-negocio-360"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-r-xl text-sm font-mono text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
                  />
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Usa solo letras minúsculas, números y guiones medios. Debe ser único en la plataforma.
                </p>
                {slugError && (
                  <p
                    data-testid="catalog-slug-error"
                    className="mt-2 text-xs text-rose-600 font-semibold flex items-center gap-1.5"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{slugError}</span>
                  </p>
                )}
              </div>

              {/* Mensaje de bienvenida del catálogo */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Mensaje de Bienvenida del Catálogo (Opcional)
                </label>
                <input
                  type="text"
                  value={catalogMessage}
                  onChange={(e) => setCatalogMessage(e.target.value)}
                  maxLength={300}
                  placeholder="Ej: Café recién tostado cada semana · Envíos locales en 24h"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 transition"
                />
              </div>

              {/* Enlace compartible + acciones */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <p className="text-xs font-bold uppercase text-slate-500">Enlace Público Activo</p>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <code
                    data-testid="catalog-public-url"
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-800 break-all"
                  >
                    {publicCatalogUrl}
                  </code>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="catalog-copy-link-btn"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar enlace
                        </>
                      )}
                    </button>
                    <a
                      href={`/c/${savedSlug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="catalog-view-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Ver Catálogo
                    </a>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  <strong>Acceso desde móvil en red local:</strong> para escanear el QR desde un teléfono conectado a la misma Wi-Fi, configura <code className="font-mono bg-slate-200/70 px-1 rounded">APP_URL=http://TU_IP_LOCAL:3000</code> en <code className="font-mono bg-slate-200/70 px-1 rounded">.env</code> y reinicia el servidor.
                </p>
              </div>
            </div>

            {/* Columna derecha: Código QR PNG generado localmente */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 flex flex-col items-center text-center space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-600">
                <QrCode className="w-4 h-4 text-slate-500" />
                Código QR Oficial
              </div>
              <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/v1/companies/current/catalog-qr?v=${qrVersion}&slug=${encodeURIComponent(savedSlug)}`}
                  alt={`Código QR del catálogo ${company.name}`}
                  data-testid="catalog-qr-image"
                  className="w-40 h-40 object-contain"
                />
              </div>
              <a
                href={`/api/v1/companies/current/catalog-qr?download=1&v=${qrVersion}`}
                data-testid="catalog-qr-download-btn"
                download={`qr-catalogo-${savedSlug}.png`}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 transition"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar QR (PNG)
              </a>
            </div>
          </div>
        </div>

        {/* Botón de Guardar */}
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            data-testid="settings-save-btn"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-md shadow-blue-500/20 disabled:opacity-50 transition"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Guardando cambios..." : "Guardar Cambios"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
