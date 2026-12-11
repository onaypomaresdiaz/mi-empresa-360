import { NextRequest, NextResponse } from "next/server";
import { getTenantContext } from "@/server/tenant";
import { getDashboardMetrics } from "@/server/dashboard";

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    const period = req.nextUrl.searchParams.get("period") || "30d";
    const data = await getDashboardMetrics({
      companyId: tenant.companyId,
      userId: tenant.userId,
      role: tenant.role,
      period,
    });

    return NextResponse.json(data, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error al consultar dashboard empresarial:", error);
    return NextResponse.json(
      { error: "Error interno al cargar el dashboard empresarial" },
      { status: 500 }
    );
  }
}
