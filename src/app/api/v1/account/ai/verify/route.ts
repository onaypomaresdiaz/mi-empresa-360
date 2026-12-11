import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext } from "@/server/tenant";
import {
  AISettingsError,
  isTestEnvironment,
  verifyUserAIConnection,
} from "@/server/ai/settings";
import { safeLogError } from "@/server/logger";

const verifySchema = z.object({
  confirmWarning: z.boolean().default(false),
  model: z.string().trim().max(100).optional(),
  testScenario: z.string().trim().max(40).optional(),
});

/**
 * POST /api/v1/account/ai/verify — Verifica la conexión real de la API Key y modelo del usuario autenticado (CA-18.6).
 * En APP_ENV=test responde siempre de forma simulada sin llamadas externas.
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

    const parsed = verifySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Debe confirmar la advertencia para verificar la conexión" },
        { status: 400 }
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

    const result = await verifyUserAIConnection(session.user.id, activeCompany, {
      confirmWarning: parsed.data.confirmWarning,
      model: parsed.data.model,
      testScenario: isTestEnvironment() ? parsed.data.testScenario : undefined,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    if (error instanceof AISettingsError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    safeLogError("api.account.ai.verify_error", { error });
    return NextResponse.json(
      { error: "Error interno al verificar la conexión con IA" },
      { status: 500 }
    );
  }
}
