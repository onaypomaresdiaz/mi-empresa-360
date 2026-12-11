"use client";

import { useState, useRef, useMemo } from "react";
import Link from "next/link";
import {
  Sparkles,
  KeyRound,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Lock,
  Save,
  X,
  Building2,
  Cpu,
  Search,
  ExternalLink,
  ListFilter,
  Check,
  WifiOff,
  Gauge,
  Ban,
} from "lucide-react";
import type { UserAISettingsView } from "@/server/ai/settings";
import type { DynamicGeminiModel, GeminiErrorCategory } from "@/server/ai/models";
import { formatDeterministicDateTime } from "@/lib/formatters";

interface AISettingsClientProps {
  initialSettings: UserAISettingsView;
  company: {
    name: string;
    primaryColor: string;
    canConfigureCompany: boolean;
  } | null;
}

function getContrastText(hexColor: string): string {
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

function formatTokenCount(tokens: number | null): string | null {
  if (!tokens || tokens <= 0) return null;
  if (tokens >= 1_000_000) {
    const m = Math.round((tokens / 1_000_000) * 10) / 10;
    return `${m}M`;
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}k`;
  }
  return String(tokens);
}

function getErrorCategoryBadge(status: string): {
  label: string;
  classes: string;
  cardClasses: string;
  icon: "key" | "model" | "quota" | "network" | "ok";
} {
  switch (status) {
    case "OK":
    case "SIMULATED_OK":
      return {
        label: status === "SIMULATED_OK" ? "Simulado" : "Disponible",
        classes: "bg-emerald-100 text-emerald-800 border-emerald-200",
        cardClasses: "bg-emerald-50 border-emerald-200 text-emerald-900",
        icon: "ok",
      };
    case "INVALID_KEY":
      return {
        label: "Error de credenciales",
        classes: "bg-rose-100 text-rose-800 border-rose-200",
        cardClasses: "bg-rose-50 border-rose-200 text-rose-900",
        icon: "key",
      };
    case "MODEL_UNAVAILABLE":
      return {
        label: "Modelo no disponible",
        classes: "bg-amber-100 text-amber-900 border-amber-300",
        cardClasses: "bg-amber-50 border-amber-200 text-amber-950",
        icon: "model",
      };
    case "NO_QUOTA":
      return {
        label: "Cuota agotada",
        classes: "bg-orange-100 text-orange-900 border-orange-300",
        cardClasses: "bg-orange-50 border-orange-200 text-orange-950",
        icon: "quota",
      };
    case "NETWORK_ERROR":
    default:
      return {
        label: "Error de conexión",
        classes: "bg-slate-200 text-slate-800 border-slate-300",
        cardClasses: "bg-slate-50 border-slate-300 text-slate-900",
        icon: "network",
      };
  }
}

export function AISettingsClient({ initialSettings, company }: AISettingsClientProps) {
  const [settings, setSettings] = useState<UserAISettingsView>(initialSettings);
  const [selectedModel, setSelectedModel] = useState<string>(initialSettings.model);
  // La clave jamás se precarga ni se persiste en el navegador (CA-18.3 / RNF-SEG-18)
  const [apiKeyInput, setApiKeyInput] = useState<string>("");
  const [replacingKey, setReplacingKey] = useState<boolean>(!initialSettings.hasApiKey);

  // Catálogo dinámico de modelos consultados desde /v1beta/models
  const [catalogModels, setCatalogModels] = useState<DynamicGeminiModel[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState<boolean>(false);
  const [catalogMeta, setCatalogMeta] = useState<{
    totalRawModels: number;
    pagesFetched: number;
    simulated: boolean;
    fetchedAt: string;
  } | null>(null);
  const [catalogError, setCatalogError] = useState<{
    category: GeminiErrorCategory;
    title: string;
    message: string;
  } | null>(null);
  const [modelSearch, setModelSearch] = useState<string>("");
  const [fetchingModels, setFetchingModels] = useState(false);

  const [saving, setSaving] = useState(false);
  const [togglingMode, setTogglingMode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verifyFeedback, setVerifyFeedback] = useState<{
    ok: boolean;
    simulated: boolean;
    status: string;
    errorTitle: string | null;
    message: string;
    verifiedModel: string;
  } | null>(
    initialSettings.lastVerifyStatus && initialSettings.lastVerifyMessage
      ? {
          ok:
            initialSettings.lastVerifyStatus === "OK" ||
            initialSettings.lastVerifyStatus === "SIMULATED_OK",
          simulated: initialSettings.lastVerifyStatus === "SIMULATED_OK",
          status: initialSettings.lastVerifyStatus,
          errorTitle: null,
          message: initialSettings.lastVerifyMessage,
          verifiedModel: initialSettings.model,
        }
      : null
  );

  // Diálogos de confirmación explícita (CA-18.5, CA-18.6, CA-18.7)
  const [showRealModeModal, setShowRealModeModal] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const keyInputRef = useRef<HTMLInputElement | null>(null);

  const primaryColor =
    company?.primaryColor && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(company.primaryColor)
      ? company.primaryColor.toLowerCase()
      : "#2563eb";
  const primaryTextColor = getContrastText(primaryColor);

  const canEnableRealMode =
    settings.hasApiKey && settings.model.length > 0 && settings.companyAllowsRealMode;
  const isRealModeActive = settings.mode === "REAL";
  const canQueryModels = settings.hasApiKey || apiKeyInput.trim().length >= 12;
  const hasUnsavedModelChange = selectedModel !== settings.model;

  const selectedModelMeta = useMemo(
    () => catalogModels.find((m) => m.id === selectedModel) ?? null,
    [catalogModels, selectedModel]
  );

  const filteredCatalogModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return catalogModels;
    return catalogModels.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
    );
  }, [catalogModels, modelSearch]);

  const savedModelMissingFromCatalog =
    catalogLoaded &&
    settings.model.length > 0 &&
    !catalogModels.some((m) => m.id === settings.model);

  const showSuccessToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleFetchAvailableModels = async () => {
    setError(null);
    setCatalogError(null);
    setFetchingModels(true);
    try {
      const payload: { apiKey?: string } = {};
      if (apiKeyInput.trim().length > 0) {
        payload.apiKey = apiKeyInput.trim();
      }

      const res = await fetch("/api/v1/account/ai/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setCatalogError({
          category: (data.errorCategory || "NETWORK_ERROR") as GeminiErrorCategory,
          title: data.title || "No se pudo consultar el catálogo de modelos",
          message:
            data.message ||
            data.error ||
            "Ocurrió un error al consultar los modelos disponibles de Gemini.",
        });
        return;
      }

      const models: DynamicGeminiModel[] = Array.isArray(data.models) ? data.models : [];
      setCatalogModels(models);
      setCatalogLoaded(true);
      setCatalogMeta({
        totalRawModels: Number(data.totalRawModels ?? models.length),
        pagesFetched: Number(data.pagesFetched ?? 1),
        simulated: Boolean(data.simulated),
        fetchedAt: String(data.fetchedAt || new Date().toISOString()),
      });
      // Jamás sustituimos automáticamente `selectedModel` si el usuario ya tenía uno elegido
      showSuccessToast(
        `Catálogo actualizado: ${models.length} modelos compatibles encontrados.`
      );
    } catch {
      setCatalogError({
        category: "NETWORK_ERROR",
        title: "Error de conexión con Gemini",
        message: "No se pudo contactar con el servidor para consultar los modelos disponibles.",
      });
    } finally {
      setFetchingModels(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload: { model?: string; apiKey?: string } = {};
      if (selectedModel.trim().length > 0) {
        payload.model = selectedModel.trim();
      }
      if (apiKeyInput.trim().length > 0) {
        payload.apiKey = apiKeyInput.trim();
      }

      const res = await fetch("/api/v1/account/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo guardar la configuración de IA.");
        return;
      }

      setSettings(data.settings);
      setSelectedModel(data.settings.model);
      // Limpiar inmediatamente la clave del estado en memoria (CA-18.3)
      setApiKeyInput("");
      setReplacingKey(!data.settings.hasApiKey);
      if (payload.apiKey || hasUnsavedModelChange) {
        setVerifyFeedback(null);
      }
      showSuccessToast(
        payload.apiKey
          ? "API Key cifrada con AES-256-GCM y configuración guardada correctamente."
          : "Modelo de IA guardado correctamente."
      );
    } catch {
      setError("Error de conexión al guardar la configuración de IA.");
    } finally {
      setSaving(false);
    }
  };

  const handleModeToggleClick = async () => {
    setError(null);
    if (!isRealModeActive) {
      if (!canEnableRealMode) return;
      // Mostrar advertencia obligatoria de consumo y envío de datos antes de activar modo real (CA-18.5)
      setShowRealModeModal(true);
      return;
    }

    // Volver a modo Simulado directamente
    setTogglingMode(true);
    try {
      const res = await fetch("/api/v1/account/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "SIMULATED" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo cambiar al modo simulado.");
        return;
      }
      setSettings(data.settings);
      showSuccessToast("Modo Simulado activado. No se realizarán llamadas externas.");
    } catch {
      setError("Error de conexión al cambiar el modo de IA.");
    } finally {
      setTogglingMode(false);
    }
  };

  const handleConfirmEnableRealMode = async () => {
    setError(null);
    setTogglingMode(true);
    try {
      const res = await fetch("/api/v1/account/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "REAL", costWarningAccepted: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo activar el modo real.");
        setShowRealModeModal(false);
        return;
      }
      setSettings(data.settings);
      setShowRealModeModal(false);
      showSuccessToast("Modo Real activado con tu clave personal de Gemini.");
    } catch {
      setError("Error de conexión al activar el modo real.");
    } finally {
      setTogglingMode(false);
    }
  };

  const handleConfirmVerify = async () => {
    setError(null);
    setVerifying(true);
    try {
      const res = await fetch("/api/v1/account/ai/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmWarning: true,
          model: selectedModel || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo verificar la conexión.");
        setShowVerifyModal(false);
        return;
      }
      if (data.settings) setSettings(data.settings);
      setVerifyFeedback({
        ok: Boolean(data.ok),
        simulated: Boolean(data.simulated),
        status: String(data.status || "OK"),
        errorTitle: data.errorTitle ? String(data.errorTitle) : null,
        message: String(data.message || "Verificación completada."),
        verifiedModel: String(data.verifiedModel || selectedModel || settings.model),
      });
      setShowVerifyModal(false);
    } catch {
      setError("Error de conexión al verificar la API Key.");
      setShowVerifyModal(false);
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirmDeleteKey = async () => {
    setError(null);
    setDeleting(true);
    try {
      const res = await fetch("/api/v1/account/ai/key", {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo eliminar la API Key.");
        return;
      }
      setSettings(data.settings);
      setApiKeyInput("");
      setReplacingKey(true);
      setVerifyFeedback(null);
      setCatalogModels([]);
      setCatalogLoaded(false);
      setCatalogMeta(null);
      setCatalogError(null);
      setShowDeleteModal(false);
      showSuccessToast("API Key eliminada. El asistente volvió automáticamente al modo Simulado.");
    } catch {
      setError("Error de conexión al eliminar la API Key.");
    } finally {
      setDeleting(false);
    }
  };

  const handleStartReplaceKey = () => {
    setReplacingKey(true);
    setApiKeyInput("");
    setTimeout(() => {
      keyInputRef.current?.focus();
    }, 50);
  };

  const verifyBadge = verifyFeedback ? getErrorCategoryBadge(verifyFeedback.status) : null;
  const catalogErrorBadge = catalogError ? getErrorCategoryBadge(catalogError.category) : null;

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

      {/* Cabecera con identidad visual de la empresa activa */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shadow-xs shrink-0"
              style={{ backgroundColor: primaryColor, color: primaryTextColor }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                Configuración Personal de IA
              </h1>
              <p className="text-sm text-slate-600">
                Gestiona tu API Key personal de Google Gemini, consulta el catálogo dinámico de
                modelos compatibles y controla el modo de operación.
              </p>
            </div>
          </div>
        </div>
        <Link
          href="/app/cuenta/perfil"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition self-start sm:self-center"
        >
          Volver a Mi Perfil
        </Link>
      </div>

      {/* Aviso explícito cuando el entorno de pruebas fuerza modo simulado (CA-18.6) */}
      {settings.isTestEnv && (
        <div
          data-testid="ai-settings-test-env-notice"
          className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-start gap-3 text-sm text-indigo-900"
        >
          <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Modo simulado forzado por el entorno de pruebas</p>
            <p className="text-xs text-indigo-800 mt-0.5">
              En <span className="font-mono">APP_ENV=test</span> tanto la consulta del catálogo de
              modelos como la verificación de conexión se simulan localmente sin llamadas externas
              ni consumo de cuota.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div
          data-testid="ai-settings-error"
          className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-sm text-rose-800"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Tarjeta de estado actual (CA-18.1, CA-18.2) */}
      <section
        data-testid="ai-settings-status-card"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <p className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" />
            Modo Actual
          </p>
          <p
            data-testid="ai-settings-mode-value"
            className="text-lg font-extrabold text-slate-900"
          >
            {isRealModeActive ? "Real" : "Simulado"}
          </p>
          <p className="text-xs text-slate-500">
            {isRealModeActive
              ? "Usa tu cuenta personal de Google Gemini cuando la empresa lo autorice."
              : "Operación local determinista sin llamadas externas ni consumo."}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <p className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5" />
            API Key Personal
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              data-testid="ai-settings-key-status"
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                settings.hasApiKey
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {settings.hasApiKey ? "Configurada" : "No configurada"}
            </span>
            {settings.hasApiKey && settings.keyLast4 && (
              <span
                data-testid="ai-settings-key-last4"
                className="font-mono text-xs font-bold text-slate-700 bg-white px-2 py-0.5 rounded-lg border border-slate-200"
              >
                ••••{settings.keyLast4}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {settings.hasApiKey
              ? `Cifrada con AES-256-GCM (${settings.keyVersion || "v1"})${
                  settings.keyUpdatedAt
                    ? ` · Actualizada ${formatDeterministicDateTime(settings.keyUpdatedAt)}`
                    : ""
                }`
              : "Tu clave se cifra exclusivamente en servidor y nunca se devuelve al navegador."}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <p className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" />
            Política de Empresa Activa
          </p>
          <p className="text-sm font-bold text-slate-900 truncate">
            {company?.name || settings.activeCompanyName || "Sin empresa activa"}
          </p>
          <p className="text-xs">
            {settings.companyAllowsRealMode ? (
              <span className="text-emerald-700 font-semibold">
                Modo real autorizado por la empresa
              </span>
            ) : (
              <span className="text-amber-700 font-semibold">
                Solo modo simulado permitido actualmente
              </span>
            )}
          </p>
          {company?.canConfigureCompany && !settings.companyAllowsRealMode && (
            <Link
              href="/app/configuracion/empresa"
              className="inline-block text-xs font-semibold text-blue-700 hover:underline pt-0.5"
            >
              Habilitar en Configuración de Empresa →
            </Link>
          )}
        </div>
      </section>

      {/* Advertencia permanente de consumo de cuota y envío de datos + enlace a Google AI Studio */}
      <section
        data-testid="ai-settings-cost-warning"
        className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-amber-950"
      >
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-2 text-xs sm:text-sm">
          <p className="font-bold">Aviso sobre consumo de recursos y envío de datos al proveedor</p>
          <p className="leading-relaxed text-amber-900">
            Mi Empresa 360 no utiliza claves globales ni cobra por el uso de IA. Al activar el{" "}
            <strong>modo real</strong> o verificar tu conexión en desarrollo, las solicitudes
            consumirán cuota de <strong>tu propia cuenta de Google Gemini</strong> y se enviarán al
            proveedor únicamente resúmenes operativos necesarios para responder tus consultas (sin
            credenciales ni datos personales de contacto). Puedes volver al modo Simulado o eliminar
            tu clave en cualquier momento.
          </p>
          <a
            href={settings.aiStudioUsageUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-settings-aistudio-limits-link"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-950 underline decoration-amber-600 hover:text-amber-700 transition"
          >
            Consultar límites de uso del proyecto en Google AI Studio
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {/* Formulario principal: API Key cifrada + Catálogo dinámico de modelos */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
        <form onSubmit={handleSaveConfig} className="space-y-6">
          {/* Paso 1: API Key personal */}
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label
                htmlFor="ai-key-input"
                className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                1. API Key Personal de Gemini
              </label>

              {settings.hasApiKey && (
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    data-testid="ai-settings-replace-key-btn"
                    onClick={handleStartReplaceKey}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition"
                  >
                    Sustituir clave
                  </button>
                  <button
                    type="button"
                    data-testid="ai-settings-delete-key-btn"
                    onClick={() => setShowDeleteModal(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar clave
                  </button>
                </div>
              )}
            </div>

            {!settings.hasApiKey || replacingKey ? (
              <div className="space-y-1.5">
                <input
                  ref={keyInputRef}
                  id="ai-key-input"
                  type="password"
                  data-testid="ai-settings-key-input"
                  autoComplete="new-password"
                  spellCheck={false}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    settings.hasApiKey
                      ? "Pega tu nueva API Key de Gemini para sustituir la actual..."
                      : "Pega tu API Key personal de Google AI Studio (AIza...)"
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-slate-500">
                  Por seguridad, este campo nunca se precarga ni guarda información en{" "}
                  <span className="font-mono">localStorage</span> o cookies. Se cifra en servidor
                  con AES-256-GCM.
                </p>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-3">
                <span>
                  Clave almacenada de forma cifrada terminada en{" "}
                  <strong className="font-mono text-slate-900">••••{settings.keyLast4}</strong>.
                  Pulsa <strong>Sustituir clave</strong> si deseas ingresar una nueva.
                </span>
              </div>
            )}
          </div>

          {/* Paso 2: Selección dinámica de modelo de Gemini */}
          <div className="pt-5 border-t border-slate-100 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                  <ListFilter className="w-3.5 h-3.5 text-slate-500" />
                  2. Catálogo Dinámico de Modelos de Google Gemini
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Consulta los modelos compatibles directamente desde la API oficial de Gemini con
                  tu clave personal.
                </p>
              </div>

              <button
                type="button"
                data-testid="ai-settings-fetch-models-btn"
                disabled={!canQueryModels || fetchingModels}
                onClick={() => void handleFetchAvailableModels()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed transition shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${fetchingModels ? "animate-spin" : ""}`} />
                {fetchingModels ? "Consultando catálogo..." : "Consultar modelos disponibles"}
              </button>
            </div>

            {/* Modelo actualmente seleccionado */}
            <div
              data-testid="ai-settings-selected-model"
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-bold uppercase text-slate-500">
                  Modelo seleccionado actualmente
                </p>
                {selectedModel ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-extrabold text-slate-900">
                      {selectedModelMeta?.displayName || selectedModel}
                    </span>
                    <span
                      data-testid="ai-settings-selected-model-id"
                      className="font-mono text-xs px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700"
                    >
                      {selectedModel}
                    </span>
                    {hasUnsavedModelChange && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                        Pendiente de guardar
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-sm font-semibold text-slate-600">
                    Ningún modelo seleccionado aún. Ingresa tu API Key y pulsa{" "}
                    <strong>Consultar modelos disponibles</strong>.
                  </p>
                )}
              </div>

              <a
                href={settings.aiStudioUsageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline shrink-0"
              >
                Límites en AI Studio
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {/* Aviso cuando el modelo guardado ya no figura en el catálogo devuelto (sin sustitución automática) */}
            {savedModelMissingFromCatalog && (
              <div
                data-testid="ai-settings-model-not-in-catalog-notice"
                className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Tu modelo guardado (
                  <strong className="font-mono">{settings.model}</strong>) no figura en el
                  catálogo compatible devuelto para esta API Key.{" "}
                  <strong>No se ha sustituido automáticamente</strong>; selecciona otro modelo del
                  listado y pulsa <strong>Guardar configuración</strong> si deseas cambiarlo.
                </span>
              </div>
            )}

            {/* Error diferenciado al consultar /v1beta/models */}
            {catalogError && catalogErrorBadge && (
              <div
                data-testid="ai-settings-models-error"
                data-error-category={catalogError.category}
                className={`p-4 rounded-xl border text-sm flex items-start gap-3 ${catalogErrorBadge.cardClasses}`}
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${catalogErrorBadge.classes}`}
                    >
                      {catalogErrorBadge.label}
                    </span>
                    <p className="font-bold text-sm">{catalogError.title}</p>
                  </div>
                  <p className="text-xs leading-relaxed">{catalogError.message}</p>
                  {(catalogError.category === "NO_QUOTA" ||
                    catalogError.category === "INVALID_KEY") && (
                    <a
                      href={settings.aiStudioUsageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold underline pt-0.5"
                    >
                      Revisar límites y proyecto en Google AI Studio
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Listado buscable y seleccionable de modelos dinámicos */}
            {catalogLoaded && (
              <div className="space-y-3 p-4 rounded-2xl border border-slate-200 bg-slate-50/70">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      data-testid="ai-settings-model-search"
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="Buscar por nombre comercial o identificador técnico (ej. flash, pro, 2.5)..."
                      className="w-full pl-9 pr-3.5 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  {catalogMeta && (
                    <span
                      data-testid="ai-settings-models-meta"
                      className="text-[11px] font-semibold text-slate-600 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 shrink-0"
                    >
                      {catalogModels.length} compatibles · {catalogMeta.totalRawModels} revisados (
                      {catalogMeta.pagesFetched}{" "}
                      {catalogMeta.pagesFetched === 1 ? "página" : "páginas"})
                      {catalogMeta.simulated ? " · Simulado" : ""}
                    </span>
                  )}
                </div>

                {filteredCatalogModels.length === 0 ? (
                  <div
                    data-testid="ai-settings-models-empty"
                    className="p-4 rounded-xl bg-white border border-slate-200 text-xs text-slate-600 text-center"
                  >
                    No hay modelos compatibles que coincidan con «{modelSearch}».
                  </div>
                ) : (
                  <div
                    data-testid="ai-settings-model-list"
                    role="listbox"
                    aria-label="Modelos disponibles de Google Gemini"
                    className="max-h-72 overflow-y-auto space-y-2 pr-1"
                  >
                    {filteredCatalogModels.map((m) => {
                      const isSelected = selectedModel === m.id;
                      const inTokens = formatTokenCount(m.inputTokenLimit);
                      const outTokens = formatTokenCount(m.outputTokenLimit);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          data-testid={`ai-settings-model-option-${m.id}`}
                          onClick={() => setSelectedModel(m.id)}
                          className={`w-full text-left p-3.5 rounded-xl border transition flex items-start justify-between gap-3 ${
                            isSelected
                              ? "bg-white shadow-xs ring-2"
                              : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                          }`}
                          style={
                            isSelected
                              ? { borderColor: primaryColor, boxShadow: `0 0 0 1px ${primaryColor}` }
                              : undefined
                          }
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900">
                                {m.displayName}
                              </span>
                              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                                {m.id}
                              </span>
                            </div>
                            {m.description && (
                              <p className="text-xs text-slate-600 line-clamp-2">
                                {m.description}
                              </p>
                            )}
                            <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-500 font-mono">
                              <span>{m.name}</span>
                              {inTokens && <span>Entrada: {inTokens}</span>}
                              {outTokens && <span>Salida: {outTokens}</span>}
                            </div>
                          </div>

                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
                              isSelected ? "border-transparent" : "border-slate-300 bg-white"
                            }`}
                            style={
                              isSelected
                                ? { backgroundColor: primaryColor, color: primaryTextColor }
                                : undefined
                            }
                          >
                            {isSelected && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  <strong>Importante:</strong> Que un modelo figure en el catálogo oficial indica
                  compatibilidad técnica con generación de texto, pero no garantiza acceso o cuota
                  activa en tu proyecto. Ejecuta <strong>Verificar conexión</strong> como
                  comprobación definitiva de disponibilidad.
                </p>
              </div>
            )}
          </div>

          {/* Acciones principales */}
          <div className="flex items-center justify-between flex-wrap gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              data-testid="ai-settings-verify-btn"
              disabled={!settings.hasApiKey || !selectedModel || verifying}
              onClick={() => setShowVerifyModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              <RefreshCw className={`w-4 h-4 ${verifying ? "animate-spin" : ""}`} />
              Verificar conexión
            </button>

            <button
              type="submit"
              data-testid="ai-settings-save-btn"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold shadow-xs hover:opacity-95 disabled:opacity-60 transition"
              style={{ backgroundColor: primaryColor, color: primaryTextColor }}
            >
              <Save className="w-4 h-4" />
              {saving ? "Guardando..." : "Guardar configuración"}
            </button>
          </div>
        </form>

        {/* Resultado diferenciado de verificación de conexión (CA-18.6) */}
        {verifyFeedback && verifyBadge && (
          <div
            data-testid="ai-settings-verify-result"
            data-verify-status={verifyFeedback.status}
            className={`p-4 rounded-xl border text-sm flex items-start gap-3 ${verifyBadge.cardClasses}`}
          >
            {verifyBadge.icon === "ok" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : verifyBadge.icon === "quota" ? (
              <Gauge className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
            ) : verifyBadge.icon === "network" ? (
              <WifiOff className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
            ) : verifyBadge.icon === "model" ? (
              <Ban className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  data-testid="ai-settings-verify-category"
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${verifyBadge.classes}`}
                >
                  {verifyBadge.label}
                </span>
                <p className="font-bold">
                  {verifyFeedback.simulated && verifyFeedback.ok
                    ? "Verificación simulada completada"
                    : verifyFeedback.ok
                    ? "Conexión verificada correctamente"
                    : verifyFeedback.errorTitle || "Verificación fallida"}
                </p>
              </div>
              <p className="text-xs leading-relaxed">{verifyFeedback.message}</p>
              {!verifyFeedback.ok &&
                (verifyFeedback.status === "NO_QUOTA" ||
                  verifyFeedback.status === "MODEL_UNAVAILABLE" ||
                  verifyFeedback.status === "INVALID_KEY") && (
                  <div className="flex items-center gap-3 flex-wrap pt-1">
                    <a
                      href={settings.aiStudioUsageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold underline"
                    >
                      Consultar límites en Google AI Studio
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <span className="text-[11px] opacity-80">
                      Tu modelo guardado no ha sido sustituido automáticamente.
                    </span>
                  </div>
                )}
            </div>
          </div>
        )}
      </section>

      {/* Interruptor de Modo Real vs Simulado (CA-18.1, CA-18.5) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">Modo de Funcionamiento Real</h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Por defecto el asistente opera en <strong>Modo Simulado</strong> sin llamadas
              externas. Activa el modo real únicamente cuando tengas tu clave personal, un modelo
              seleccionado y la empresa activa lo permita.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isRealModeActive}
            data-testid="ai-settings-mode-toggle"
            disabled={(!isRealModeActive && !canEnableRealMode) || togglingMode}
            onClick={() => void handleModeToggleClick()}
            className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-45 disabled:cursor-not-allowed ${
              isRealModeActive ? "bg-emerald-600" : "bg-slate-300"
            }`}
            style={{ width: "52px" }}
          >
            <span className="sr-only">Alternar modo real de IA</span>
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                isRealModeActive ? "translate-x-6" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        {!canEnableRealMode && settings.realModeDisabledReason && (
          <div
            data-testid="ai-settings-mode-disabled-reason"
            className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5"
          >
            <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span>{settings.realModeDisabledReason}</span>
          </div>
        )}
      </section>

      {/* Modal de advertencia al activar Modo Real (CA-18.5) */}
      {showRealModeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-amber-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-amber-950 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Confirmar activación de Modo Real
              </h3>
              <button
                type="button"
                onClick={() => setShowRealModeModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm text-slate-700">
              <p>
                Al activar el <strong>Modo Real</strong> con el modelo{" "}
                <span className="font-mono font-semibold">{settings.model}</span>:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs">
                <li>
                  Las consultas consumirán cuota o saldo de <strong>tu cuenta personal</strong> de
                  Google Gemini.
                </li>
                <li>
                  Se enviarán resúmenes de datos de la empresa activa al proveedor externo para
                  elaborar las respuestas.
                </li>
                <li>Puedes desactivar el modo real en cualquier momento con un clic.</li>
              </ul>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={togglingMode}
                  onClick={() => setShowRealModeModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  data-testid="ai-settings-mode-confirm-btn"
                  disabled={togglingMode}
                  onClick={() => void handleConfirmEnableRealMode()}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60"
                >
                  {togglingMode ? "Activando..." : "Entiendo y activar Modo Real"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación para Verificar conexión (CA-18.6) */}
      {showVerifyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-blue-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                Verificar conexión con Gemini
              </h3>
              <button
                type="button"
                onClick={() => setShowVerifyModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm text-slate-700">
              {settings.isTestEnv ? (
                <p>
                  <strong>Modo simulado forzado por el entorno de pruebas:</strong> la verificación
                  comprobará el cifrado y el modelo{" "}
                  <span className="font-mono font-semibold">{selectedModel}</span> localmente sin
                  enviar tráfico externo ni consumir cuota.
                </p>
              ) : (
                <p>
                  Se enviará una consulta mínima de prueba al modelo{" "}
                  <span className="font-mono font-semibold">{selectedModel}</span> usando tu API Key
                  personal como comprobación definitiva de acceso y cuota disponible en tu proyecto
                  de Google AI Studio.
                </p>
              )}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => setShowVerifyModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  data-testid="ai-settings-verify-confirm-btn"
                  disabled={verifying}
                  onClick={() => void handleConfirmVerify()}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60"
                >
                  {verifying ? "Verificando..." : "Confirmar y verificar"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación para Eliminar API Key (CA-18.7) */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-rose-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-rose-900 flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-600" />
                Eliminar API Key personal
              </h3>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm text-slate-700">
              <p>
                Esta acción eliminará permanentemente tu API Key cifrada del servidor y devolverá
                automáticamente tu configuración al <strong>Modo Simulado</strong>.
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setShowDeleteModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  data-testid="ai-settings-delete-confirm-btn"
                  disabled={deleting}
                  onClick={() => void handleConfirmDeleteKey()}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60"
                >
                  {deleting ? "Eliminando..." : "Confirmar eliminación"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
