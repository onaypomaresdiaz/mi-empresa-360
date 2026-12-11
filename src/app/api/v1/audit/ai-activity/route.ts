import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { redactString, safeLogError } from "@/server/logger";

/**
 * GET /api/v1/audit/ai-activity — Consulta la actividad de interacciones de IA de la empresa activa (CA-20.6).
 * Restringido exclusivamente a Propietario y Administrador (`audit.view`).
 * Jamás expone credenciales ni API Keys.
 */
export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (!hasPermission(tenant.role, "audit.view")) {
      return NextResponse.json(
        { error: "Acceso restringido a Propietarios y Administradores." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const searchParams = req.nextUrl.searchParams;
    const modeFilter = searchParams.get("mode")?.trim().toUpperCase() || "";
    const statusFilter = searchParams.get("status")?.trim().toUpperCase() || "";
    const limitParam = parseInt(searchParams.get("limit") || "50", 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;

    const where = {
      companyId: tenant.companyId,
      ...(modeFilter === "SIMULATED" || modeFilter === "REAL" ? { mode: modeFilter } : {}),
      ...(statusFilter === "SUCCESS" ||
      statusFilter === "REFUSED" ||
      statusFilter === "RATE_LIMITED" ||
      statusFilter === "ERROR"
        ? { status: statusFilter }
        : {}),
    };

    const [logs, totalCount, aggregate] = await Promise.all([
      prisma.aIInteractionLog.findMany({
        where,
        include: {
          user: {
            select: { name: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.aIInteractionLog.count({ where: { companyId: tenant.companyId } }),
      prisma.aIInteractionLog.aggregate({
        where: { companyId: tenant.companyId },
        _avg: { latencyMs: true },
        _sum: { totalTokens: true },
      }),
    ]);

    const items = logs.map((l) => ({
      traceId: l.traceId,
      userName: l.user?.name || "Usuario",
      userRole: l.userRole,
      mode: l.mode,
      provider: l.provider,
      model: l.model,
      toolsUsed: Array.isArray(l.toolsUsed) ? l.toolsUsed : [],
      toolCallCount: l.toolCallCount,
      promptTokens: l.promptTokens,
      completionTokens: l.completionTokens,
      totalTokens: l.totalTokens,
      latencyMs: l.latencyMs,
      status: l.status,
      errorCode: l.errorCode,
      errorMessage: l.errorMessage ? redactString(l.errorMessage) : null,
      createdAt: l.createdAt.toISOString(),
    }));

    return NextResponse.json(
      {
        summary: {
          totalInteractions: totalCount,
          avgLatencyMs: Math.round(aggregate._avg.latencyMs ?? 0),
          totalTokens: aggregate._sum.totalTokens ?? 0,
        },
        items,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    safeLogError("api.audit.ai_activity_error", { error });
    return NextResponse.json(
      { error: "Error interno al cargar la auditoría de actividad de IA." },
      { status: 500 }
    );
  }
}
