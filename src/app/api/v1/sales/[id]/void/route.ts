import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { voidTransactionalSale, SaleError } from "@/server/sales";
import { getLowStockCount } from "@/server/inventory";

const voidSaleSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "El motivo de anulación es obligatorio (mínimo 3 caracteres)")
    .max(300, "El motivo no puede superar 300 caracteres"),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // CA-11.4: Solo OWNER y ADMIN tienen permiso sales.void (SELLER/WAREHOUSE -> 403)
    if (!hasPermission(tenant.role, "sales.void")) {
      return NextResponse.json(
        { error: "No dispone de permisos para anular ventas" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    const result = voidSaleSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.errors[0]?.message || "Motivo de anulación inválido" },
        { status: 400 }
      );
    }

    const voidedSale = await voidTransactionalSale({
      companyId: tenant.companyId,
      saleId: id,
      userId: tenant.userId,
      reason: result.data.reason,
    });

    const lowStockCount = await getLowStockCount(tenant.companyId);

    return NextResponse.json({
      success: true,
      sale: voidedSale,
      lowStockCount,
    });
  } catch (error: unknown) {
    if (error instanceof SaleError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error al anular venta:", error);
    return NextResponse.json({ error: "Error interno al anular la venta" }, { status: 500 });
  }
}
