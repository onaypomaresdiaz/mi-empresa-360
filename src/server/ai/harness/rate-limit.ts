import { prisma } from "@/server/db";
import type { AssistantMode } from "@/server/ai/harness/types";

export interface AssistantRateLimits {
  perMinute: number;
  perDay: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  reason?: "MINUTE_LIMIT" | "DAILY_LIMIT";
  message?: string;
  retryAfterSeconds?: number;
  usedLastMinute: number;
  usedToday: number;
  limits: AssistantRateLimits;
}

function parsePositiveInt(val: string | undefined, fallback: number): number {
  if (!val) return fallback;
  const n = parseInt(val, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Devuelve los límites de velocidad (mensajes/minuto) y cuota diaria (mensajes/día)
 * por usuario según el modo de operación (CA-20.4).
 * Mecanismo común a ambos modos; el modo real aplica límites más estrictos para proteger la cuota del usuario.
 */
export function getAssistantRateLimits(
  mode: AssistantMode,
  env: NodeJS.ProcessEnv = process.env
): AssistantRateLimits {
  if (mode === "REAL") {
    return {
      perMinute: parsePositiveInt(env.AI_REAL_RPM_LIMIT, 10),
      perDay: parsePositiveInt(env.AI_REAL_DAILY_LIMIT, 100),
    };
  }
  return {
    perMinute: parsePositiveInt(env.AI_SIMULATED_RPM_LIMIT, 20),
    perDay: parsePositiveInt(env.AI_SIMULATED_DAILY_LIMIT, 200),
  };
}

/**
 * Comprueba los límites por minuto y cuota diaria del usuario en base de datos
 * antes de invocar al proveedor de IA (CA-20.4).
 */
export async function checkAssistantRateLimit(opts: {
  userId: string;
  mode: AssistantMode;
  overrideLimits?: Partial<AssistantRateLimits>;
}): Promise<RateLimitCheckResult> {
  const baseLimits = getAssistantRateLimits(opts.mode);
  const limits: AssistantRateLimits = {
    perMinute: opts.overrideLimits?.perMinute ?? baseLimits.perMinute,
    perDay: opts.overrideLimits?.perDay ?? baseLimits.perDay,
  };

  const now = new Date();
  const oneMinuteAgo = new Date(now.getTime() - 60_000);
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  const [usedLastMinute, usedToday] = await Promise.all([
    prisma.aIInteractionLog.count({
      where: {
        userId: opts.userId,
        status: { in: ["SUCCESS", "REFUSED", "ERROR"] },
        createdAt: { gte: oneMinuteAgo },
      },
    }),
    prisma.aIInteractionLog.count({
      where: {
        userId: opts.userId,
        status: { in: ["SUCCESS", "REFUSED", "ERROR"] },
        createdAt: { gte: startOfDay },
      },
    }),
  ]);

  if (usedLastMinute >= limits.perMinute) {
    return {
      allowed: false,
      reason: "MINUTE_LIMIT",
      message: `Has alcanzado el límite de ${limits.perMinute} mensajes por minuto en modo ${
        opts.mode === "REAL" ? "Real" : "Simulado"
      }. Espera unos segundos antes de enviar otra consulta.`,
      retryAfterSeconds: 60,
      usedLastMinute,
      usedToday,
      limits,
    };
  }

  if (usedToday >= limits.perDay) {
    return {
      allowed: false,
      reason: "DAILY_LIMIT",
      message: `Has alcanzado tu cuota diaria de ${limits.perDay} mensajes en modo ${
        opts.mode === "REAL" ? "Real" : "Simulado"
      }. Vuelve mañana o cambia al modo simulado para continuar probando.`,
      retryAfterSeconds: 3600,
      usedLastMinute,
      usedToday,
      limits,
    };
  }

  return {
    allowed: true,
    usedLastMinute,
    usedToday,
    limits,
  };
}
