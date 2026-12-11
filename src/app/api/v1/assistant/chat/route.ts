import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { isTestEnvironment } from "@/server/ai/settings";
import { executeAssistantChatTurn } from "@/server/ai/harness/service";
import { safeLogError } from "@/server/logger";

const chatPayloadSchema = z.object({
  message: z.string(),
  conversationId: z.string().trim().min(1).max(64).optional().nullable(),
  testErrorScenario: z.string().trim().max(40).optional(),
  testRateLimitPerMinute: z.number().int().min(1).max(1000).optional(),
  testRateLimitPerDay: z.number().int().min(1).max(10000).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (!hasPermission(tenant.role, "assistant.use")) {
      return NextResponse.json({ error: "Sin permisos para el asistente" }, { status: 403 });
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: "Cuerpo JSON inválido" }, { status: 400 });
    }

    const parsed = chatPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Solicitud inválida para el asistente empresarial." },
        { status: 400 }
      );
    }

    const testEnv = isTestEnvironment();
    const headerScenario = testEnv ? req.headers.get("x-ai-test-error-scenario") || undefined : undefined;
    const headerRpm = testEnv ? req.headers.get("x-ai-test-rpm-limit") : null;
    const headerDaily = testEnv ? req.headers.get("x-ai-test-daily-limit") : null;

    const testRateLimitOverride =
      testEnv &&
      (parsed.data.testRateLimitPerMinute ||
        parsed.data.testRateLimitPerDay ||
        headerRpm ||
        headerDaily)
        ? {
            perMinute:
              parsed.data.testRateLimitPerMinute ??
              (headerRpm ? parseInt(headerRpm, 10) : undefined),
            perDay:
              parsed.data.testRateLimitPerDay ??
              (headerDaily ? parseInt(headerDaily, 10) : undefined),
          }
        : undefined;

    const result = await executeAssistantChatTurn({
      tenant,
      prompt: parsed.data.message,
      conversationId: parsed.data.conversationId ?? null,
      testErrorScenario: testEnv ? parsed.data.testErrorScenario ?? headerScenario : undefined,
      testRateLimitOverride,
    });

    const headers: Record<string, string> = { "Cache-Control": "no-store" };
    if (result.retryAfterSeconds) {
      headers["Retry-After"] = String(result.retryAfterSeconds);
    }

    if (result.error) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status, headers }
      );
    }

    return NextResponse.json(
      {
        turn: result.turn,
        userMessage: result.userMessage,
        assistantMessage: result.assistantMessage,
      },
      { status: result.status, headers }
    );
  } catch (error) {
    safeLogError("api.assistant.chat_error", { error });
    return NextResponse.json(
      { error: "Error interno al procesar la consulta del asistente." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
