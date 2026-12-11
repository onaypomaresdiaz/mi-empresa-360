import { NextRequest, NextResponse } from "next/server";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { computeOperatingResults, resolvePeriodRange } from "@/server/finance";

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "finance.view")) {
      return NextResponse.json(
        { error: "No dispone de permisos para consultar resultados financieros" },
        { status: 403 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const range = resolvePeriodRange(sp.get("period"), sp.get("dateFrom"), sp.get("dateTo"));
    const results = await computeOperatingResults(tenant.companyId, range);

    return NextResponse.json({
      period: range.period,
      start: range.start ? range.start.toISOString() : null,
      end: range.end ? range.end.toISOString() : null,
      results,
    });
  } catch (error) {
    console.error("Error al calcular resultado operativo:", error);
    return NextResponse.json({ error: "Error interno al calcular resultados" }, { status: 500 });
  }
}
