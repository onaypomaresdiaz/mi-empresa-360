import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext } from "@/server/tenant";
import {
  AISettingsError,
  getUserAISettingsView,
  saveUserAISettings,
} from "@/server/ai/settings";
import { safeLogError } from "@/server/logger";

const saveAISettingsSchema = z.object({
  model: z.string().trim().max(100).optional(),
  apiKey: z.string().optional().nullable(),
  mode: z.enum(["SIMULATED", "REAL"]).optional(),
  costWarningAccepted: z.boolean().optional(),
});

async function resolveActiveCompanyPolicy() {
  const tenant = await getTenantContext();
  if (!tenant) return null;
  return {
    id: tenant.company.id,
    name: tenant.company.name,
    aiRealModeAllowed: tenant.company.aiRealModeAllowed,
  };
}

/**
 * GET /api/v1/account/ai — Consulta la configuración personal de IA del usuario autenticado.
 * Nunca devuelve la API Key en claro ni su versión cifrada (CA-18.1, CA-18.3, CA-18.8).
 */
export async function GET() {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const activeCompany = await resolveActiveCompanyPolicy();
    const settings = await getUserAISettingsView(session.user.id, activeCompany);

    return NextResponse.json(
      { settings },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    safeLogError("api.account.ai.get_error", { error });
    return NextResponse.json(
      { error: "Error interno al cargar la configuración de IA" },
      { status: 500 }
    );
  }
}

async function handleSave(req: NextRequest) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: "Cuerpo JSON inválido" }, { status: 400 });
    }

    const parsed = saveAISettingsSchema.safeParse(rawBody);
    if (!parsed.success) {
      safeLogError("api.account.ai.validation_error", {
        userId: session.user.id,
        payload: rawBody,
      });
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Datos de configuración inválidos" },
        { status: 400 }
      );
    }

    const activeCompany = await resolveActiveCompanyPolicy();

    // CA-18.8: El userId se toma exclusivamente de la sesión, ignorando cualquier userId enviado en el cuerpo
    const settings = await saveUserAISettings(session.user.id, activeCompany, {
      model: parsed.data.model,
      apiKey: parsed.data.apiKey,
      mode: parsed.data.mode,
      costWarningAccepted: parsed.data.costWarningAccepted,
    });

    return NextResponse.json(
      { success: true, settings },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    if (error instanceof AISettingsError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    safeLogError("api.account.ai.save_error", { error });
    return NextResponse.json(
      { error: "Error interno al guardar la configuración de IA" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  return handleSave(req);
}

export async function PATCH(req: NextRequest) {
  return handleSave(req);
}
