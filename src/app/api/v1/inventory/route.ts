import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { getLowStockCount } from "@/server/inventory";

export async function GET() {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "inventory.view")) {
      return NextResponse.json({ error: "Sin permisos para consultar el inventario" }, { status: 403 });
    }

    const [products, lowStockCount] = await Promise.all([
      prisma.product.findMany({
        where: {
          companyId: tenant.companyId,
          isActive: true,
          type: "PRODUCT",
          trackStock: true,
        },
        include: {
          category: { select: { id: true, name: true } },
        },
        orderBy: [{ currentStock: "asc" }, { name: "asc" }],
      }),
      getLowStockCount(tenant.companyId),
    ]);

    const items = products.map((p) => {
      const base: Record<string, unknown> = {
        id: p.id,
        name: p.name,
        sku: p.sku,
        categoryName: p.category?.name ?? null,
        price: Number(p.price),
        currentStock: p.currentStock,
        minStock: p.minStock,
        isLowStock: p.currentStock <= p.minStock,
        imageUrl: p.imageUrl,
      };
      if (tenant.role !== "SELLER") {
        base.cost = Number(p.cost);
      }
      return base;
    });

    return NextResponse.json({
      items,
      lowStockCount,
      canManage: hasPermission(tenant.role, "inventory.manage"),
      role: tenant.role,
    });
  } catch (error) {
    console.error("Error al obtener inventario:", error);
    return NextResponse.json({ error: "Error interno al consultar el inventario" }, { status: 500 });
  }
}
