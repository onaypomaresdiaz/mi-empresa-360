import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { QuoteError, serializeQuote, updateQuoteOrTransition } from "@/server/quotes";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "quotes.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para consultar cotizaciones" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const quote = await prisma.quote.findFirst({
      where: { id, companyId: tenant.companyId },
      include: {
        customer: {
          select: { id: true, name: true, email: true, phone: true, taxId: true, address: true },
        },
        user: { select: { id: true, name: true } },
        convertedSale: { select: { id: true, saleNumber: true, status: true } },
        items: true,
      },
    });

    if (!quote) {
      return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 });
    }

    return NextResponse.json({ quote: serializeQuote(quote) });
  } catch (error) {
    console.error("Error al obtener detalle de cotización:", error);
    return NextResponse.json({ error: "Error interno al obtener cotización" }, { status: 500 });
  }
}

const patchItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.coerce.number().int().gt(0),
  discountType: z.enum(["PERCENT", "AMOUNT"]).default("PERCENT"),
  discountValue: z.coerce.number().min(0).default(0),
});

const patchQuoteSchema = z.object({
  status: z.enum(["SENT", "ACCEPTED", "REJECTED"]).optional(),
  customerId: z.string().trim().min(1).optional(),
  validUntil: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  items: z.array(patchItemSchema).min(1).optional(),
  globalDiscountType: z.enum(["PERCENT", "AMOUNT"]).optional(),
  globalDiscountValue: z.coerce.number().min(0).optional(),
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

    if (!hasPermission(tenant.role, "quotes.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para modificar cotizaciones" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    const parsed = patchQuoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const updated = await updateQuoteOrTransition({
      companyId: tenant.companyId,
      quoteId: id,
      userId: tenant.userId,
      role: tenant.role,
      maxSellerDiscount: tenant.company.maxSellerDiscount,
      defaultValidityDays: tenant.company.quoteValidityDays,
      ...parsed.data,
    });

    return NextResponse.json({ success: true, quote: updated });
  } catch (error: unknown) {
    if (error instanceof QuoteError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error al actualizar cotización:", error);
    return NextResponse.json({ error: "Error interno al actualizar cotización" }, { status: 500 });
  }
}
