import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext } from "@/server/tenant";
import {
  AISettingsError,
  isTestEnvironment,
  listAvailableGeminiModelsForUser,
} from "@/server/ai/settings";
import { safeLogError } from "@/server/logger";

const fetchModelsSchema = z.object({
  apiKey: z.string().optional().nullable(),
  testScenario: z.string().trim().max(40).optional(),
});

/**
 * POST /api/v1/account/ai/models — Consulta dinámicamente el catálogo oficial de modelos
 * de Google Gemini (`GET https://generativelanguage.googleapis.com/v1beta/models`, paginado)
 * usando la API Key personal del usuario autenticado.
 * En APP_ENV=test responde con un catálogo paginado simulado en memoria (0 llamadas externas).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    let rawBody: unknown = {};
    try {
      rawBody = await req.json();
    } catch {
      rawBody = {};
    }

    const parsed = fetchModelsSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Solicitud inválida para consultar modelos disponibles." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const tenant = await getTenantContext();
    const activeCompany = tenant
      ? {
          id: tenant.company.id,
          name: tenant.company.name,
          aiRealModeAllowed: tenant.company.aiRealModeAllowed,
        }
      : null;

    const result = await listAvailableGeminiModelsForUser(session.user.id, activeCompany, {
      apiKey: parsed.data.apiKey,
      testScenario: isTestEnvironment() ? parsed.data.testScenario : undefined,
    });

    return NextResponse.json(result, {
      status: result.ok ? 200 : result.httpStatus,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    if (error instanceof AISettingsError) {
      return NextResponse.json(
        { ok: false, error: error.message, code: error.code },
        { status: error.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    safeLogError("api.account.ai.models_error", { error });
    return NextResponse.json(
      { ok: false, error: "Error interno al consultar los modelos disponibles de Gemini." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
