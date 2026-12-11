import { NextRequest, NextResponse } from "next/server";
import { OnlineOrderStatus, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { getPendingOrdersCount } from "@/server/orders";

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "orders.view")) {
      return NextResponse.json(
        { error: "No dispone de permisos para consultar pedidos online" },
        { status: 403 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const status = (sp.get("status") || "").trim();
    const q = (sp.get("q") || "").trim();
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "20", 10) || 20));

    const where: Prisma.OnlineOrderWhereInput = {
      companyId: tenant.companyId,
    };

    if (
      status === "RECEIVED" ||
      status === "CONFIRMED" ||
      status === "READY" ||
      status === "COMPLETED" ||
      status === "CANCELLED"
    ) {
      where.status = status as OnlineOrderStatus;
    }

    if (q) {
      where.OR = [
        { orderNumber: { contains: q, mode: "insensitive" } },
        { customerName: { contains: q, mode: "insensitive" } },
        { customerPhone: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, orders, pendingCount] = await Promise.all([
      prisma.onlineOrder.count({ where }),
      prisma.onlineOrder.findMany({
        where,
        include: {
          convertedSale: { select: { id: true, saleNumber: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      getPendingOrdersCount(tenant.companyId),
    ]);

    return NextResponse.json({
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        trackingToken: o.trackingToken,
        status: o.status,
        deliveryType: o.deliveryType,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        customerEmail: o.customerEmail,
        paymentMode: o.paymentMode,
        paymentStatus: o.paymentStatus,
        total: Number(o.total),
        itemCount: o._count.items,
        convertedSaleId: o.convertedSaleId,
        convertedSaleNumber: o.convertedSale?.saleNumber ?? null,
        createdAt: o.createdAt.toISOString(),
      })),
      pendingCount,
      canManage: hasPermission(tenant.role, "orders.manage"),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    console.error("Error al listar pedidos online:", error);
    return NextResponse.json({ error: "Error interno al consultar pedidos" }, { status: 500 });
  }
}
