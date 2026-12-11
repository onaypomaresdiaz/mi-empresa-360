import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import {
  getPendingOrdersCount,
  OrderError,
  serializeOrder,
  transitionOnlineOrderStatus,
} from "@/server/orders";
import { getLowStockCount } from "@/server/inventory";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "orders.view")) {
      return NextResponse.json({ error: "Sin permiso para consultar pedidos" }, { status: 403 });
    }

    const { id } = await params;

    const order = await prisma.onlineOrder.findFirst({
      where: { id, companyId: tenant.companyId },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            slug: true,
            currency: true,
            logoUrl: true,
            primaryColor: true,
            secondaryColor: true,
          },
        },
        customer: { select: { id: true, name: true, email: true, phone: true, source: true } },
        convertedSale: { select: { id: true, saleNumber: true, status: true } },
        items: true,
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Pedido online no encontrado" }, { status: 404 });
    }

    return NextResponse.json({
      order: serializeOrder(order),
      canManage: hasPermission(tenant.role, "orders.manage"),
    });
  } catch (error) {
    console.error("Error al consultar detalle de pedido:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

const patchOrderSchema = z.object({
  status: z.enum(["CONFIRMED", "READY", "COMPLETED", "CANCELLED"]),
  cancelReason: z.string().trim().max(300).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // CA-16.9: Almacén es solo lectura -> 403 en mutaciones
    if (!hasPermission(tenant.role, "orders.manage")) {
      return NextResponse.json(
        { error: "Su rol solo tiene acceso de lectura a pedidos online y no puede cambiar su estado" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    const parsed = patchOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const outcome = await transitionOnlineOrderStatus({
      companyId: tenant.companyId,
      orderId: id,
      userId: tenant.userId,
      role: tenant.role,
      maxSellerDiscount: tenant.company.maxSellerDiscount,
      nextStatus: parsed.data.status,
      cancelReason: parsed.data.cancelReason,
    });

    const [pendingOrdersCount, lowStockCount] = await Promise.all([
      getPendingOrdersCount(tenant.companyId),
      getLowStockCount(tenant.companyId),
    ]);

    return NextResponse.json({
      success: true,
      order: outcome.order,
      sale: outcome.sale,
      pendingOrdersCount,
      lowStockCount,
    });
  } catch (error: unknown) {
    if (error instanceof OrderError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error al actualizar estado de pedido:", error);
    return NextResponse.json({ error: "Error interno al actualizar pedido" }, { status: 500 });
  }
}
