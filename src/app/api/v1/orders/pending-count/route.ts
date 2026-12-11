import { NextResponse } from "next/server";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { getPendingOrdersCount } from "@/server/orders";

export async function GET() {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "No autorizado" }, { status: 404 });
    }
    if (!hasPermission(tenant.role, "orders.view")) {
      return NextResponse.json({ pendingOrdersCount: 0 });
    }
    const pendingOrdersCount = await getPendingOrdersCount(tenant.companyId);
    return NextResponse.json(
      { pendingOrdersCount },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Error al contar pedidos pendientes:", error);
    return NextResponse.json({ pendingOrdersCount: 0 }, { status: 500 });
  }
}
