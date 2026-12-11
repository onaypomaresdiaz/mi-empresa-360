import { NextResponse } from "next/server";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext } from "@/server/tenant";
import { deleteUserAIKey } from "@/server/ai/settings";
import { safeLogError } from "@/server/logger";

/**
 * DELETE /api/v1/account/ai/key — Elimina la API Key cifrada del usuario autenticado
 * y revierte automáticamente su modo de IA a SIMULATED (CA-18.7, CA-18.8).
 */
export async function DELETE() {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const tenant = await getTenantContext();
    const activeCompany = tenant
      ? {
          id: tenant.company.id,
          name: tenant.company.name,
          aiRealModeAllowed: tenant.company.aiRealModeAllowed,
        }
      : null;

    const settings = await deleteUserAIKey(session.user.id, activeCompany);

    return NextResponse.json(
      { success: true, settings },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    safeLogError("api.account.ai.delete_key_error", { error });
    return NextResponse.json(
      { error: "Error interno al eliminar la API Key" },
      { status: 500 }
    );
  }
}
