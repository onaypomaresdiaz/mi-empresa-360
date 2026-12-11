"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Bot,
  Send,
  Plus,
  Trash2,
  ShieldCheck,
  Sparkles,
  Wrench,
  AlertTriangle,
  MessageSquare,
  SlidersHorizontal,
  Loader2,
  Lock,
  Activity,
} from "lucide-react";
import type { SuggestedPrompt } from "@/server/ai/harness/service";
import { MAX_PROMPT_LENGTH } from "@/server/ai/harness/guardrails";
import { formatDeterministicDateTime } from "@/lib/formatters";

interface ConversationListItem {
  id: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

interface ToolChipData {
  name: string;
  label: string;
  durationMs: number;
  rowCount: number;
  status: string;
}

interface ChatMessageItem {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  mode?: string | null;
  model?: string | null;
  traceId?: string | null;
  isRefusal?: boolean;
  refusalReason?: string | null;
  toolsUsed?: ToolChipData[];
  createdAt: string;
}

interface AssistantClientProps {
  company: {
    id: string;
    name: string;
    currency: string;
    primaryColor: string;
  };
  userRole: string;
  initialMode: "SIMULATED" | "REAL";
  initialModel: string;
  isTestEnv: boolean;
  canViewAudit: boolean;
  allowedToolCount: number;
  suggestions: SuggestedPrompt[];
  initialConversations: ConversationListItem[];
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

/**
 * Renderizado seguro en React de negritas (**texto**), código inline (`code`) y saltos de línea
 * sin usar dangerouslySetInnerHTML.
 */
function FormattedMessageText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-sm leading-relaxed break-words">
      {lines.map((line, idx) => {
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        const segments = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <p key={idx}>
            {segments.map((seg, sIdx) => {
              if (seg.startsWith("**") && seg.endsWith("**")) {
                return (
                  <strong key={sIdx} className="font-bold text-slate-900">
                    {seg.slice(2, -2)}
                  </strong>
                );
              }
              if (seg.startsWith("`") && seg.endsWith("`")) {
                return (
                  <code
                    key={sIdx}
                    className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200"
                  >
                    {seg.slice(1, -1)}
                  </code>
                );
              }
              return <span key={sIdx}>{seg}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export function AssistantClient({
  company,
  userRole,
  initialMode,
  initialModel,
  isTestEnv,
  canViewAudit,
  allowedToolCount,
  suggestions,
  initialConversations,
}: AssistantClientProps) {
  const [mode, setMode] = useState<"SIMULATED" | "REAL">(initialMode);
  const [activeModel, setActiveModel] = useState<string>(initialModel);
  const [conversations, setConversations] =
    useState<ConversationListItem[]>(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState<string>("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [sending, setSending] = useState<boolean>(false);
  const [loadingConv, setLoadingConv] = useState<boolean>(false);
  const [switchingMode, setSwitchingMode] = useState<boolean>(false);
  const [lastSubmittedPrompt, setLastSubmittedPrompt] = useState<string | null>(null);
  const [rateLimitMessage, setRateLimitMessage] = useState<string | null>(null);
  const [providerError, setProviderError] = useState<{
    code: string;
    title: string;
    message: string;
    retryable: boolean;
    canSwitchToSimulated: boolean;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const primaryColor =
    company.primaryColor && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(company.primaryColor)
      ? company.primaryColor.toLowerCase()
      : "#2563eb";
  const primaryTextColor = getContrastText(primaryColor);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const refreshConversations = async () => {
    try {
      const res = await fetch("/api/v1/assistant/conversations");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.conversations)) {
        setConversations(data.conversations);
      }
    } catch {
      // Ignorar fallo transitorio de listado
    }
  };

  const handleSelectConversation = async (id: string) => {
    setErrorBanner(null);
    setLoadingConv(true);
    try {
      const res = await fetch(`/api/v1/assistant/conversations/${encodeURIComponent(id)}`);
      if (!res.ok) {
        setErrorBanner("No se pudo abrir la conversación seleccionada.");
        return;
      }
      const data = await res.json();
      setActiveConversationId(data.conversation.id);
      setMessages(
        (data.conversation.messages || []).map((m: ChatMessageItem) => ({
          ...m,
          role: m.role === "USER" ? "USER" : "ASSISTANT",
        }))
      );
    } catch {
      setErrorBanner("Error de conexión al cargar la conversación.");
    } finally {
      setLoadingConv(false);
    }
  };

  const handleNewConversation = () => {
    setActiveConversationId(null);
    setMessages([]);
    setErrorBanner(null);
    setInputError(null);
  };

  const handleDeleteConversation = async (id: string) => {
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/v1/assistant/conversations/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setErrorBanner("No se pudo eliminar la conversación.");
        return;
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch {
      setErrorBanner("Error de conexión al eliminar la conversación.");
    }
  };

  const handleSwitchToSimulated = async () => {
    setSwitchingMode(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/v1/account/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "SIMULATED" }),
      });
      if (!res.ok) {
        setErrorBanner("No se pudo cambiar al modo simulado.");
        return;
      }
      setMode("SIMULATED");
      setProviderError(null);
      setRateLimitMessage(null);
    } catch {
      setErrorBanner("Error de conexión al cambiar al modo simulado.");
    } finally {
      setSwitchingMode(false);
    }
  };

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    setErrorBanner(null);
    setProviderError(null);
    setRateLimitMessage(null);

    if (!trimmed) {
      setInputError("Escribe una pregunta para el asistente empresarial.");
      return;
    }
    if (trimmed.length > MAX_PROMPT_LENGTH) {
      setInputError(
        `El mensaje supera el límite de ${MAX_PROMPT_LENGTH} caracteres (actual: ${trimmed.length}).`
      );
      return;
    }

    setLastSubmittedPrompt(trimmed);
    setInputError(null);
    setSending(true);
    const optimisticId = `tmp-user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: optimisticId,
        role: "USER",
        content: trimmed,
        createdAt: new Date().toISOString(),
      },
    ]);
    setInput("");

    try {
      const res = await fetch("/api/v1/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          conversationId: activeConversationId,
        }),
      });
      const data = await res.json();

      if (res.status === 429) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        setRateLimitMessage(
          data.error || "Has alcanzado el límite de mensajes permitido. Intenta más tarde."
        );
        return;
      }

      if (!res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        if (data.code === "PROMPT_TOO_LONG") {
          setInputError(data.error || `Máximo ${MAX_PROMPT_LENGTH} caracteres.`);
        } else {
          setErrorBanner(data.error || "No se pudo procesar tu consulta.");
        }
        return;
      }

      if (data.turn?.conversationId) {
        setActiveConversationId(data.turn.conversationId);
      }
      if (data.turn?.mode) {
        setMode(data.turn.mode);
      }
      if (data.turn?.model) {
        setActiveModel(data.turn.model);
      }

      if (data.turn?.status === "ERROR") {
        setMessages((prev) => {
          const withoutTmp = prev.filter((m) => m.id !== optimisticId);
          return data.userMessage
            ? [
                ...withoutTmp,
                {
                  id: data.userMessage.id,
                  role: "USER",
                  content: data.userMessage.content,
                  createdAt: data.userMessage.createdAt,
                },
              ]
            : withoutTmp;
        });
        setProviderError({
          code: String(data.turn.errorCode || "NETWORK_ERROR"),
          title: String(data.turn.errorTitle || "Error al consultar al proveedor de IA"),
          message: String(
            data.turn.errorMessage ||
              "No fue posible obtener respuesta del proveedor. Puedes reintentar o cambiar al modo simulado."
          ),
          retryable: Boolean(data.turn.retryable),
          canSwitchToSimulated: Boolean(data.turn.canSwitchToSimulated || mode === "REAL"),
        });
        await refreshConversations();
        return;
      }

      setMessages((prev) => {
        const withoutTmp = prev.filter((m) => m.id !== optimisticId);
        const nextList: ChatMessageItem[] = [...withoutTmp];
        if (data.userMessage) {
          nextList.push({
            id: data.userMessage.id,
            role: "USER",
            content: data.userMessage.content,
            createdAt: data.userMessage.createdAt,
          });
        }
        if (data.assistantMessage) {
          nextList.push({
            id: data.assistantMessage.id,
            role: "ASSISTANT",
            content: data.assistantMessage.content,
            mode: data.assistantMessage.mode,
            model: data.assistantMessage.model,
            traceId: data.assistantMessage.traceId,
            isRefusal: Boolean(data.assistantMessage.isRefusal),
            refusalReason: data.assistantMessage.refusalReason ?? null,
            toolsUsed: Array.isArray(data.assistantMessage.toolsUsed)
              ? data.assistantMessage.toolsUsed
              : [],
            createdAt: data.assistantMessage.createdAt,
          });
        }
        return nextList;
      });

      await refreshConversations();
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setProviderError({
        code: "NETWORK_ERROR",
        title: "Error de conexión",
        message: "No se pudo comunicar con el asistente empresarial. Intenta nuevamente.",
        retryable: true,
        canSwitchToSimulated: mode === "REAL",
      });
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div data-testid="assistant-page" className="space-y-5">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-xs shrink-0"
            style={{ backgroundColor: primaryColor, color: primaryTextColor }}
          >
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                Asistente Empresarial IA
              </h1>
              <span
                data-testid="assistant-mode-badge"
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  mode === "REAL"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-indigo-50 text-indigo-700 border-indigo-200"
                }`}
              >
                <Sparkles className="w-3 h-3" />
                {mode === "REAL" ? `Modo Real (${activeModel || "Gemini"})` : "Modo Simulado"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Empresa activa: <strong>{company.name}</strong> · Rol: <strong>{userRole}</strong> ·{" "}
              {allowedToolCount} herramienta(s) de solo lectura habilitada(s)
              {isTestEnv ? " · Entorno de pruebas (simulado)" : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canViewAudit && (
            <Link
              href="/app/auditoria/ia"
              data-testid="assistant-audit-link"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition"
            >
              <Activity className="w-3.5 h-3.5 text-slate-500" />
              Auditoría IA
            </Link>
          )}
          <Link
            href="/app/cuenta/ia"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            Configurar IA
          </Link>
        </div>
      </div>

      {/* Aviso permanente de contrato de solo lectura (Pilar 4: Límites de autonomía) */}
      <div
        data-testid="assistant-readonly-notice"
        className="p-3.5 rounded-2xl bg-slate-900 text-slate-100 flex items-start gap-3 text-xs"
      >
        <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-white">Contrato estricto de solo lectura:</strong> este asistente
          consulta únicamente datos reales de <strong>{company.name}</strong> autorizados para tu
          rol, con un máximo de <strong>4 herramientas por turno</strong> y sin acceso a correos,
          teléfonos ni direcciones de clientes. No puede crear, modificar, cobrar ni eliminar
          registros.
        </p>
      </div>

      {/* Layout principal: historial lateral + conversación */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Columna izquierda: historial de conversaciones por usuario y empresa */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              Conversaciones ({company.name})
            </h2>
            <button
              type="button"
              data-testid="assistant-new-conversation-btn"
              onClick={handleNewConversation}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-xs hover:opacity-95 transition"
              style={{ backgroundColor: primaryColor, color: primaryTextColor }}
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva
            </button>
          </div>

          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              Aún no tienes conversaciones guardadas para esta empresa.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[460px] overflow-y-auto pr-1">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    data-testid={`assistant-conversation-item-${conv.id}`}
                    className={`group flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                      isActive
                        ? "bg-blue-50/70 border-blue-300"
                        : "bg-slate-50/60 border-slate-200 hover:bg-slate-100/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleSelectConversation(conv.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <p className="text-xs font-semibold text-slate-900 truncate">{conv.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {formatDeterministicDateTime(conv.updatedAt)} · {conv.messageCount} msg
                      </p>
                    </button>
                    <button
                      type="button"
                      data-testid="assistant-delete-conversation-btn"
                      aria-label={`Eliminar conversación ${conv.title}`}
                      onClick={() => void handleDeleteConversation(conv.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Columna derecha: ventana de chat */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl shadow-xs flex flex-col min-h-[540px] max-h-[680px]">
          {/* Zona de mensajes */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {loadingConv ? (
              <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Cargando conversación...
              </div>
            ) : messages.length === 0 ? (
              <div className="space-y-5 py-4">
                <div className="text-center space-y-1.5 max-w-lg mx-auto">
                  <div
                    className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center shadow-xs"
                    style={{ backgroundColor: primaryColor, color: primaryTextColor }}
                  >
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    ¿Qué deseas consultar sobre {company.name}?
                  </h2>
                  <p className="text-xs text-slate-600">
                    Selecciona una pregunta sugerida o escribe tu consulta. Todas las respuestas se
                    calculan con datos reales de tu empresa mediante herramientas de solo lectura.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      data-testid={`assistant-suggestion-${s.id}`}
                      disabled={sending}
                      onClick={() => void sendMessage(s.prompt)}
                      className="text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white hover:border-slate-300 hover:shadow-xs transition space-y-1 disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{s.label}</span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                          {s.pillar}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">{s.prompt}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  if (msg.role === "USER") {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div
                          data-testid="assistant-message-user"
                          className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-3 text-sm shadow-xs"
                          style={{ backgroundColor: primaryColor, color: primaryTextColor }}
                        >
                          <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div
                        data-testid="assistant-message-assistant"
                        className={`max-w-[92%] rounded-2xl rounded-tl-sm px-4 py-3.5 border space-y-2.5 ${
                          msg.isRefusal
                            ? "bg-amber-50 border-amber-200 text-amber-950"
                            : "bg-slate-50 border-slate-200 text-slate-800"
                        }`}
                      >
                        {msg.isRefusal && (
                          <div
                            data-testid="assistant-refusal"
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Solicitud bloqueada por política de seguridad
                          </div>
                        )}

                        <FormattedMessageText text={msg.content} />

                        {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-200/70">
                            {msg.toolsUsed.map((tool, tIdx) => (
                              <span
                                key={`${msg.id}-tool-${tIdx}`}
                                data-testid="assistant-tool-chip"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-mono font-semibold bg-white text-slate-700 border border-slate-200"
                              >
                                <Wrench className="w-3 h-3 text-slate-400" />
                                {tool.name} ({tool.durationMs}ms · {tool.rowCount} filas)
                              </span>
                            ))}
                          </div>
                        )}

                        {msg.traceId && (
                          <p className="text-[10px] font-mono text-slate-400">
                            traceId: {msg.traceId} · {msg.mode || mode}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}

                {sending && (
                  <div
                    data-testid="assistant-typing"
                    className="flex items-center gap-2 text-xs text-slate-500 px-3 py-2"
                  >
                    <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                    Consultando herramientas autorizadas de {company.name}...
                  </div>
                )}
                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {rateLimitMessage && (
            <div
              data-testid="assistant-rate-limit-message"
              className="mx-4 mb-2 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Límite de uso alcanzado (HTTP 429)</p>
                <p>{rateLimitMessage}</p>
              </div>
            </div>
          )}

          {providerError && (
            <div
              data-testid="assistant-error-message"
              data-error-code={providerError.code}
              className="mx-4 mb-2 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2.5"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-sm">{providerError.title}</p>
                  <p className="leading-relaxed">{providerError.message}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap pl-6">
                {lastSubmittedPrompt && (
                  <button
                    type="button"
                    data-testid="assistant-retry-btn"
                    disabled={sending}
                    onClick={() => void sendMessage(lastSubmittedPrompt)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-rose-800 border border-rose-300 hover:bg-rose-100 transition disabled:opacity-50"
                  >
                    Reintentar
                  </button>
                )}
                {providerError.canSwitchToSimulated && (
                  <button
                    type="button"
                    data-testid="assistant-switch-simulated-btn"
                    disabled={switchingMode}
                    onClick={() => void handleSwitchToSimulated()}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition disabled:opacity-50"
                  >
                    {switchingMode ? "Cambiando..." : "Cambiar a modo simulado"}
                  </button>
                )}
              </div>
            </div>
          )}

          {errorBanner && (
            <div className="mx-4 mb-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorBanner}</span>
            </div>
          )}

          {/* Barra de entrada */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 sm:p-4 border-t border-slate-200 bg-slate-50/70 rounded-b-2xl space-y-2"
          >
            {inputError && (
              <p
                data-testid="assistant-input-error"
                className="text-xs font-semibold text-rose-700 flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {inputError}
              </p>
            )}
            <div className="flex items-end gap-2">
              <textarea
                data-testid="assistant-input"
                rows={2}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (inputError && e.target.value.trim().length <= MAX_PROMPT_LENGTH) {
                    setInputError(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                placeholder={`Pregunta sobre ventas, stock bajo, pedidos o recomendaciones para ${company.name}...`}
                className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <button
                type="submit"
                data-testid="assistant-send-btn"
                disabled={sending}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold shadow-xs hover:opacity-95 disabled:opacity-50 transition h-[54px] shrink-0"
                style={{ backgroundColor: primaryColor, color: primaryTextColor }}
              >
                <Send className="w-4 h-4" />
                Enviar
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Enter para enviar · Shift+Enter para nueva línea</span>
              <span className={input.length > MAX_PROMPT_LENGTH ? "text-rose-600 font-bold" : ""}>
                {input.length} / {MAX_PROMPT_LENGTH}
              </span>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
