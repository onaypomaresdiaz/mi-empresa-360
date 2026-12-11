import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma, QuoteStatus } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { createQuote, getEffectiveQuoteStatus, QuoteError } from "@/server/quotes";

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "quotes.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para gestionar cotizaciones" },
        { status: 403 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const status = (sp.get("status") || "").trim();
    const customerId = (sp.get("customerId") || "").trim();
    const q = (sp.get("q") || "").trim();
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "20", 10) || 20));

    const now = new Date();
    const where: Prisma.QuoteWhereInput = {
      companyId: tenant.companyId,
    };

    if (customerId) {
      where.customerId = customerId;
    }

    if (q) {
      where.OR = [
        { quoteNumber: { contains: q, mode: "insensitive" } },
        { customer: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    if (status === "EXPIRED") {
      where.status = { in: ["DRAFT", "SENT", "ACCEPTED"] };
      where.validUntil = { lt: now };
    } else if (status === "DRAFT" || status === "SENT" || status === "ACCEPTED") {
      where.status = status as QuoteStatus;
      where.validUntil = { gte: now };
    } else if (status === "REJECTED" || status === "CONVERTED") {
      where.status = status as QuoteStatus;
    }

    const [total, quotes] = await Promise.all([
      prisma.quote.count({ where }),
      prisma.quote.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, email: true } },
          user: { select: { id: true, name: true } },
          convertedSale: { select: { id: true, saleNumber: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return NextResponse.json({
      quotes: quotes.map((qt) => {
        const effectiveStatus = getEffectiveQuoteStatus(qt.status, qt.validUntil);
        return {
          id: qt.id,
          quoteNumber: qt.quoteNumber,
          status: effectiveStatus,
          rawStatus: qt.status,
          isExpired: effectiveStatus === "EXPIRED",
          validUntil: qt.validUntil.toISOString(),
          total: Number(qt.total),
          subtotal: Number(qt.subtotal),
          discountTotal: Number(qt.discountTotal),
          customerId: qt.customerId,
          customerName: qt.customer.name,
          sellerName: qt.user.name,
          itemCount: qt._count.items,
          convertedSaleId: qt.convertedSaleId,
          convertedSaleNumber: qt.convertedSale?.saleNumber ?? null,
          createdAt: qt.createdAt.toISOString(),
        };
      }),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    console.error("Error al listar cotizaciones:", error);
    return NextResponse.json({ error: "Error interno al listar cotizaciones" }, { status: 500 });
  }
}

const quoteItemSchema = z.object({
  productId: z.string().min(1, "Producto inválido"),
  quantity: z.coerce.number().int("La cantidad debe ser entera").gt(0, "La cantidad debe ser mayor a 0"),
  discountType: z.enum(["PERCENT", "AMOUNT"]).default("PERCENT"),
  discountValue: z.coerce.number().min(0, "El descuento no puede ser negativo").default(0),
});

const createQuoteSchema = z.object({
  customerId: z.string().trim().min(1, "Debe seleccionar un cliente"),
  validUntil: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  items: z.array(quoteItemSchema).min(1, "Debe agregar al menos un producto o servicio"),
  globalDiscountType: z.enum(["PERCENT", "AMOUNT"]).default("PERCENT"),
  globalDiscountValue: z.coerce.number().min(0).default(0),
});

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "quotes.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para crear cotizaciones" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = createQuoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.errors[0]?.message || "Datos de cotización inválidos",
          details: parsed.error.errors,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const quote = await createQuote({
      companyId: tenant.companyId,
      userId: tenant.userId,
      role: tenant.role,
      maxSellerDiscount: tenant.company.maxSellerDiscount,
      defaultValidityDays: tenant.company.quoteValidityDays,
      customerId: data.customerId,
      validUntil: data.validUntil,
      notes: data.notes,
      items: data.items,
      globalDiscountType: data.globalDiscountType,
      globalDiscountValue: data.globalDiscountValue,
    });

    return NextResponse.json({ success: true, quote }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof QuoteError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error al crear cotización:", error);
    return NextResponse.json({ error: "Error interno al crear cotización" }, { status: 500 });
  }
}
