import { NextResponse } from "next/server";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { getLowStockCount } from "@/server/inventory";

export async function GET() {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "inventory.view")) {
      return NextResponse.json({ error: "Sin permisos para consultar alertas" }, { status: 403 });
    }

    const lowStockCount = await getLowStockCount(tenant.companyId);
    return NextResponse.json({ lowStockCount });
  } catch (error) {
    console.error("Error al consultar alertas de stock bajo:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
