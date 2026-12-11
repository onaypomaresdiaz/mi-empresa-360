import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PaymentMethod, Prisma, SaleChannel, SaleStatus } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { createTransactionalSale, SaleError } from "@/server/sales";
import { getLowStockCount } from "@/server/inventory";

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // CA-11.2: Almacén no tiene permiso sales.view -> 403
    if (!hasPermission(tenant.role, "sales.view")) {
      return NextResponse.json(
        { error: "No dispone de permisos para consultar el historial de ventas" },
        { status: 403 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const date = (sp.get("date") || "").trim(); // YYYY-MM-DD (un día)
    const dateFrom = (sp.get("dateFrom") || "").trim();
    const dateTo = (sp.get("dateTo") || "").trim();
    const sellerId = (sp.get("sellerId") || "").trim();
    const status = (sp.get("status") || "").trim();
    const channel = (sp.get("channel") || "").trim();
    const method = (sp.get("method") || "").trim();
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "20", 10) || 20));

    const where: Prisma.SaleWhereInput = {
      companyId: tenant.companyId,
    };

    // CA-11.2: Vendedor solo puede ver sus propias ventas
    if (tenant.role === "SELLER") {
      where.userId = tenant.userId;
    } else if (sellerId && sellerId !== "ALL") {
      where.userId = sellerId;
    }

    if (status === "CONFIRMED" || status === "VOIDED") {
      where.status = status as SaleStatus;
    }

    if (channel === "POS" || channel === "QUOTE" || channel === "ONLINE") {
      where.channel = channel as SaleChannel;
    }

    if (method === "CASH" || method === "CARD" || method === "TRANSFER" || method === "STRIPE") {
      where.payments = {
        some: { method: method as PaymentMethod },
      };
    }

    if (date) {
      const start = new Date(`${date}T00:00:00.000`);
      const end = new Date(`${date}T23:59:59.999`);
      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
        where.createdAt = { gte: start, lte: end };
      }
    } else if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) {
        const start = new Date(dateFrom.length === 10 ? `${dateFrom}T00:00:00.000` : dateFrom);
        if (!Number.isNaN(start.getTime())) where.createdAt.gte = start;
      }
      if (dateTo) {
        const end = new Date(dateTo.length === 10 ? `${dateTo}T23:59:59.999` : dateTo);
        if (!Number.isNaN(end.getTime())) where.createdAt.lte = end;
      }
    }

    const [total, sales] = await Promise.all([
      prisma.sale.count({ where }),
      prisma.sale.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true } },
          user: { select: { id: true, name: true } },
          payments: { take: 1 },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return NextResponse.json({
      sales: sales.map((s) => ({
        id: s.id,
        saleNumber: s.saleNumber,
        channel: s.channel,
        status: s.status,
        total: Number(s.total),
        subtotal: Number(s.subtotal),
        discountTotal: Number(s.discountTotal),
        taxTotal: Number(s.taxTotal),
        customerId: s.customerId,
        customerName: s.customer?.name ?? "Consumidor final",
        sellerId: s.userId,
        sellerName: s.user.name,
        paymentMethod: s.payments[0]?.method ?? "CASH",
        itemCount: s._count.items,
        voidReason: s.voidReason,
        voidedAt: s.voidedAt ? s.voidedAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      canVoid: hasPermission(tenant.role, "sales.void"),
    });
  } catch (error) {
    console.error("Error al listar ventas:", error);
    return NextResponse.json({ error: "Error interno al consultar ventas" }, { status: 500 });
  }
}

const createSaleItemSchema = z.object({
  productId: z.string().min(1, "Producto inválido"),
  quantity: z.coerce.number().int("La cantidad debe ser entera").gt(0, "La cantidad debe ser mayor a 0"),
  discountType: z.enum(["PERCENT", "AMOUNT"]).default("PERCENT"),
  discountValue: z.coerce.number().min(0, "El descuento no puede ser negativo").default(0),
});

const createSaleSchema = z.object({
  idempotencyKey: z.string().trim().min(6, "Clave de idempotencia inválida").max(128),
  customerId: z.string().trim().optional().nullable(),
  items: z.array(createSaleItemSchema).min(1, "Debe incluir al menos un ítem en la venta"),
  globalDiscountType: z.enum(["PERCENT", "AMOUNT"]).default("PERCENT"),
  globalDiscountValue: z.coerce.number().min(0, "El descuento global no puede ser negativo").default(0),
  payment: z.object({
    method: z.enum(["CASH", "CARD", "TRANSFER"]),
    amountReceived: z.coerce.number().min(0).optional().nullable(),
    reference: z.string().trim().max(120).optional().nullable(),
  }),
});

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "sales.create")) {
      return NextResponse.json(
        { error: "No dispone de permisos para registrar ventas" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = createSaleSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        {
          error: result.error.errors[0]?.message || "Datos de venta inválidos",
          details: result.error.errors,
        },
        { status: 400 }
      );
    }

    const data = result.data;
    const outcome = await createTransactionalSale({
      companyId: tenant.companyId,
      userId: tenant.userId,
      role: tenant.role,
      maxSellerDiscount: tenant.company.maxSellerDiscount,
      idempotencyKey: data.idempotencyKey,
      channel: "POS",
      customerId: data.customerId || null,
      items: data.items,
      globalDiscountType: data.globalDiscountType,
      globalDiscountValue: data.globalDiscountValue,
      payment: {
        method: data.payment.method,
        amountReceived: data.payment.amountReceived ?? null,
        reference: data.payment.reference ?? null,
      },
    });

    const lowStockCount = await getLowStockCount(tenant.companyId);

    return NextResponse.json(
      {
        success: true,
        sale: outcome.sale,
        idempotentReplay: outcome.idempotentReplay,
        updatedStocks: outcome.updatedStocks,
        lowStockCount,
      },
      { status: outcome.idempotentReplay ? 200 : 201 }
    );
  } catch (error: unknown) {
    if (error instanceof SaleError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error al confirmar venta transaccional:", error);
    return NextResponse.json(
      { error: "Error interno al procesar la venta" },
      { status: 500 }
    );
  }
}
