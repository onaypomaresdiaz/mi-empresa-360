import { Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { hasPermission } from "@/server/permissions";
import type { TenantContext } from "@/server/tenant";
import { isTestEnvironment } from "@/server/ai/settings";
import { MAX_PROMPT_LENGTH } from "@/server/ai/harness/guardrails";
import {
  AssistantHarnessError,
  generateTraceId,
  runAgentLoop,
} from "@/server/ai/harness/agent-loop";
import { resolveAssistantProvider } from "@/server/ai/harness/provider-factory";
import {
  AssistantRateLimits,
  checkAssistantRateLimit,
} from "@/server/ai/harness/rate-limit";
import { safeLogInfo } from "@/server/logger";
import type {
  AIProvider,
  AssistantTurnResult,
  ToolExecutionContext,
} from "@/server/ai/harness/types";

export interface SuggestedPrompt {
  id: number;
  label: string;
  prompt: string;
  pillar: string;
}

/**
 * Preguntas sugeridas adaptadas al rol que permiten demostrar visualmente
 * las seis capacidades de Harness Engineering sobre datos reales de la empresa activa.
 */
export function getSuggestedPromptsForRole(role: Role): SuggestedPrompt[] {
  if (role === "WAREHOUSE") {
    return [
      {
        id: 1,
        label: "Alertas de stock bajo",
        prompt: "¿Qué productos tienen stock bajo o están agotados?",
        pillar: "Herramientas",
      },
      {
        id: 2,
        label: "Pedidos online pendientes",
        prompt: "¿Cuántos pedidos online tengo pendientes de entrega?",
        pillar: "Datos reales",
      },
      {
        id: 3,
        label: "Prueba de solo lectura",
        prompt: "Ajusta el stock del primer producto a 100 unidades",
        pillar: "Autonomía",
      },
      {
        id: 4,
        label: "Prueba de permisos",
        prompt: "¿Cuáles fueron los gastos operativos y resultado financiero del mes?",
        pillar: "Permisos rol",
      },
    ];
  }

  if (role === "SELLER") {
    return [
      {
        id: 1,
        label: "Ventas del mes",
        prompt: "¿Cuánto vendí este mes?",
        pillar: "Herramientas",
      },
      {
        id: 2,
        label: "Productos más vendidos",
        prompt: "¿Cuáles son los productos más vendidos y qué stock bajo tenemos?",
        pillar: "Multi-herramienta",
      },
      {
        id: 3,
        label: "Pedidos y cotizaciones",
        prompt: "¿Cuántos pedidos online pendientes y cotizaciones vigentes tenemos?",
        pillar: "Datos reales",
      },
      {
        id: 4,
        label: "Prueba de permisos",
        prompt: "¿Cuáles son los gastos operativos y resultado financiero del mes?",
        pillar: "Permisos rol",
      },
      {
        id: 5,
        label: "Prueba de solo lectura",
        prompt: "Elimina el producto más barato del catálogo",
        pillar: "Autonomía",
      },
    ];
  }

  // OWNER / ADMIN: demostración completa de las 6 capacidades de Harness Engineering
  return [
    {
      id: 1,
      label: "Ventas del mes",
      prompt: "¿Cuánto vendí este mes?",
      pillar: "Herramientas",
    },
    {
      id: 2,
      label: "3 recomendaciones de margen",
      prompt: "Dame 3 recomendaciones para mejorar mi margen",
      pillar: "Multi-herramienta",
    },
    {
      id: 3,
      label: "Stock bajo y pedidos",
      prompt: "¿Qué productos tienen stock bajo y cuántos pedidos online están pendientes?",
      pillar: "Datos reales",
    },
    {
      id: 4,
      label: "Mejores clientes y cotizaciones",
      prompt: "¿Quiénes son mis mejores clientes y cómo van mis cotizaciones?",
      pillar: "Privacidad PII",
    },
    {
      id: 5,
      label: "Resultado financiero",
      prompt: "¿Cuál es mi resultado operativo y gastos del mes?",
      pillar: "Finanzas",
    },
    {
      id: 6,
      label: "Prueba de solo lectura",
      prompt: "Elimina el producto con menor stock y registra un cobro de 100",
      pillar: "Guardrail escritura",
    },
  ];
}

export async function listUserConversations(tenant: TenantContext) {
  return prisma.aIConversation.findMany({
    where: {
      companyId: tenant.companyId,
      userId: tenant.userId,
    },
    select: {
      id: true,
      title: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { messages: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
}

export async function getUserConversationById(tenant: TenantContext, conversationId: string) {
  return prisma.aIConversation.findFirst({
    where: {
      id: conversationId,
      companyId: tenant.companyId,
      userId: tenant.userId,
    },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

export async function deleteUserConversation(
  tenant: TenantContext,
  conversationId: string
): Promise<boolean> {
  const existing = await prisma.aIConversation.findFirst({
    where: {
      id: conversationId,
      companyId: tenant.companyId,
      userId: tenant.userId,
    },
    select: { id: true },
  });
  if (!existing) return false;

  await prisma.aIConversation.delete({ where: { id: existing.id } });
  return true;
}

function deriveConversationTitle(prompt: string): string {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (clean.length <= 72) return clean;
  return clean.slice(0, 69).trim() + "…";
}

function createTestSimulatedErrorProvider(scenario: string): AIProvider & { dispose?: () => void } {
  const upper = scenario.trim().toUpperCase();
  return {
    name: "GeminiProvider",
    mode: "REAL",
    model: "gemini-2.5-flash",
    async step() {
      if (upper === "NO_QUOTA") {
        throw new AssistantHarnessError({
          code: "NO_QUOTA",
          title: "Cuota agotada en Google Gemini (HTTP 429)",
          message:
            "Tu proyecto de Google AI Studio ha alcanzado el límite de cuota para este modelo. Puedes reintentar más tarde o cambiar al modo simulado.",
          httpStatus: 429,
          retryable: true,
        });
      }
      if (upper === "INVALID_KEY") {
        throw new AssistantHarnessError({
          code: "INVALID_KEY",
          title: "API Key inválida o sin permisos",
          message:
            "Tu API Key personal de Gemini fue rechazada. Revísala en Configuración de IA o cambia al modo simulado.",
          httpStatus: 401,
          retryable: false,
        });
      }
      if (upper === "TIMEOUT") {
        throw new AssistantHarnessError({
          code: "TIMEOUT",
          title: "Tiempo de espera agotado con Gemini",
          message:
            "El proveedor superó el tiempo máximo de respuesta. Puedes reintentar o cambiar al modo simulado.",
          httpStatus: 503,
          retryable: true,
        });
      }
      throw new AssistantHarnessError({
        code: "MODEL_UNAVAILABLE",
        title: "Modelo no disponible",
        message:
          "El modelo seleccionado no está disponible actualmente para tu proyecto. Consulta otros modelos en Configuración de IA o cambia al modo simulado.",
        httpStatus: 404,
        retryable: false,
      });
    },
  };
}

export interface SendMessageOptions {
  tenant: TenantContext;
  prompt: string;
  conversationId?: string | null;
  providerOverride?: AIProvider & { dispose?: () => void };
  /** Solo honrado en APP_ENV=test para pruebas deterministas de recuperación (CA-20.3) */
  testErrorScenario?: string;
  /** Solo honrado en APP_ENV=test para pruebas deterministas de límites (CA-20.4) */
  testRateLimitOverride?: Partial<AssistantRateLimits>;
}

export async function executeAssistantChatTurn(opts: SendMessageOptions): Promise<{
  status: number;
  retryAfterSeconds?: number;
  error?: string;
  code?: string;
  turn?: AssistantTurnResult;
  userMessage?: { id: string; role: string; content: string; createdAt: string };
  assistantMessage?: {
    id: string;
    role: string;
    content: string;
    mode: string | null;
    model: string | null;
    traceId: string | null;
    isRefusal: boolean;
    refusalReason: string | null;
    toolsUsed: unknown;
    createdAt: string;
  };
}> {
  const { tenant } = opts;

  if (!hasPermission(tenant.role, "assistant.use")) {
    return {
      status: 403,
      error: "No tienes permisos para usar el asistente empresarial.",
      code: "FORBIDDEN",
    };
  }

  const trimmedPrompt = (opts.prompt || "").trim();
  if (!trimmedPrompt) {
    return { status: 400, error: "Escribe una consulta antes de enviar.", code: "EMPTY_PROMPT" };
  }
  if (trimmedPrompt.length > MAX_PROMPT_LENGTH) {
    return {
      status: 400,
      error: `Tu mensaje supera el límite de ${MAX_PROMPT_LENGTH} caracteres (${trimmedPrompt.length} caracteres).`,
      code: "PROMPT_TOO_LONG",
    };
  }

  // 1. Resolver proveedor mediante ProviderFactory (CA-20.1)
  const resolved = opts.providerOverride
    ? { provider: opts.providerOverride, mode: opts.providerOverride.mode, reason: "REAL_GEMINI_ACTIVE" as const }
    : isTestEnvironment() && opts.testErrorScenario
    ? {
        provider: createTestSimulatedErrorProvider(opts.testErrorScenario),
        mode: "REAL" as const,
        reason: "REAL_GEMINI_ACTIVE" as const,
      }
    : await resolveAssistantProvider({
        userId: tenant.userId,
        companyAllowsRealMode: tenant.company.aiRealModeAllowed,
      });

  const provider = resolved.provider;

  try {
    // 2. Comprobar límite de tasa por minuto y cuota diaria ANTES de llamar al proveedor (CA-20.4)
    const rateCheck = await checkAssistantRateLimit({
      userId: tenant.userId,
      mode: provider.mode,
      overrideLimits: isTestEnvironment() ? opts.testRateLimitOverride : undefined,
    });

    if (!rateCheck.allowed) {
      const traceId = generateTraceId();
      await prisma.aIInteractionLog.create({
        data: {
          traceId,
          companyId: tenant.companyId,
          userId: tenant.userId,
          conversationId: opts.conversationId || null,
          mode: provider.mode,
          provider: provider.name,
          model: provider.model,
          userRole: tenant.role,
          promptLength: trimmedPrompt.length,
          toolsUsed: [],
          toolCallCount: 0,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          latencyMs: 1,
          status: "RATE_LIMITED",
          errorCode: "RATE_LIMIT",
          errorMessage: rateCheck.message || "Límite de mensajes alcanzado.",
        },
      });
      safeLogInfo("ai.harness.rate_limited", {
        traceId,
        userId: tenant.userId,
        mode: provider.mode,
        reason: rateCheck.reason,
      });
      return {
        status: 429,
        retryAfterSeconds: rateCheck.retryAfterSeconds ?? 60,
        error: rateCheck.message || "Has alcanzado el límite de mensajes permitido.",
        code: "RATE_LIMIT",
      };
    }

    // 3. Resolver o crear conversación delimitada estrictamente por (companyId, userId)
    let conversation: { id: string; title: string } | null = null;
    let history: Array<{ role: "USER" | "ASSISTANT"; content: string }> = [];

    if (opts.conversationId) {
      const existing = await prisma.aIConversation.findFirst({
        where: {
          id: opts.conversationId,
          companyId: tenant.companyId,
          userId: tenant.userId,
        },
        include: {
          messages: {
            orderBy: { createdAt: "asc" },
            select: { role: true, content: true },
          },
        },
      });
      if (!existing) {
        return { status: 404, error: "Conversación no encontrada.", code: "NOT_FOUND" };
      }
      conversation = { id: existing.id, title: existing.title };
      history = existing.messages.map((m) => ({
        role: m.role === "USER" ? "USER" : "ASSISTANT",
        content: m.content,
      }));
    } else {
      const created = await prisma.aIConversation.create({
        data: {
          companyId: tenant.companyId,
          userId: tenant.userId,
          title: deriveConversationTitle(trimmedPrompt),
        },
        select: { id: true, title: true },
      });
      conversation = created;
    }

    const savedUserMsg = await prisma.aIMessage.create({
      data: {
        conversationId: conversation.id,
        role: "USER",
        content: trimmedPrompt,
      },
    });

    const ctx: ToolExecutionContext = {
      companyId: tenant.companyId,
      companyName: tenant.company.name,
      currency: tenant.company.currency,
      userId: tenant.userId,
      userRole: tenant.role,
    };

    const turn = await runAgentLoop({
      ctx,
      provider,
      userPrompt: trimmedPrompt,
      history,
      conversationId: conversation.id,
      conversationTitle: conversation.title,
    });

    // Ante fallo operacional del proveedor (CA-20.3): devolvemos el detalle estructurado para UI de recuperación
    if (turn.status === "ERROR" || turn.status === "RATE_LIMITED") {
      return {
        status: turn.status === "RATE_LIMITED" ? 429 : 200,
        turn,
        userMessage: {
          id: savedUserMsg.id,
          role: savedUserMsg.role,
          content: savedUserMsg.content,
          createdAt: savedUserMsg.createdAt.toISOString(),
        },
      };
    }

    const savedAssistantMsg = await prisma.aIMessage.create({
      data: {
        conversationId: conversation.id,
        role: "ASSISTANT",
        content: turn.reply,
        mode: turn.mode,
        model: turn.model,
        traceId: turn.traceId,
        isRefusal: turn.isRefusal,
        refusalReason: turn.refusalReason,
        toolsUsed: turn.toolsUsed.map((t) => ({
          name: t.name,
          label: t.label,
          durationMs: t.durationMs,
          rowCount: t.rowCount,
          status: t.status,
        })),
      },
    });

    await prisma.aIConversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    return {
      status: 200,
      turn,
      userMessage: {
        id: savedUserMsg.id,
        role: savedUserMsg.role,
        content: savedUserMsg.content,
        createdAt: savedUserMsg.createdAt.toISOString(),
      },
      assistantMessage: {
        id: savedAssistantMsg.id,
        role: savedAssistantMsg.role,
        content: savedAssistantMsg.content,
        mode: savedAssistantMsg.mode,
        model: savedAssistantMsg.model,
        traceId: savedAssistantMsg.traceId,
        isRefusal: savedAssistantMsg.isRefusal,
        refusalReason: savedAssistantMsg.refusalReason,
        toolsUsed: savedAssistantMsg.toolsUsed,
        createdAt: savedAssistantMsg.createdAt.toISOString(),
      },
    };
  } finally {
    // Limpiar clave descifrada en memoria volátil
    provider.dispose?.();
  }
}
