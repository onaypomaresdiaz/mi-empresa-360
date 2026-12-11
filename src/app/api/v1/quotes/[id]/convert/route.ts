import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { convertQuoteToSale, QuoteError } from "@/server/quotes";
import { getLowStockCount } from "@/server/inventory";

const convertQuoteSchema = z.object({
  paymentMethod: z.enum(["CASH", "CARD", "TRANSFER"]).default("CASH"),
  amountReceived: z.coerce.number().min(0).optional().nullable(),
  reference: z.string().trim().max(120).optional().nullable(),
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

    if (!hasPermission(tenant.role, "quotes.manage") || !hasPermission(tenant.role, "sales.create")) {
      return NextResponse.json(
        { error: "No dispone de permisos para convertir cotizaciones en venta" },
        { status: 403 }
      );
    }

    const { id } = await params;
    let rawBody: unknown = {};
    try {
      rawBody = await req.json();
    } catch {
      rawBody = {};
    }

    const parsed = convertQuoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Datos de pago inválidos" },
        { status: 400 }
      );
    }

    const outcome = await convertQuoteToSale({
      companyId: tenant.companyId,
      quoteId: id,
      userId: tenant.userId,
      role: tenant.role,
      maxSellerDiscount: tenant.company.maxSellerDiscount,
      payment: {
        method: parsed.data.paymentMethod,
        amountReceived: parsed.data.amountReceived ?? null,
        reference: parsed.data.reference ?? null,
      },
    });

    const lowStockCount = await getLowStockCount(tenant.companyId);

    return NextResponse.json(
      {
        success: true,
        sale: outcome.sale,
        quote: outcome.quote,
        lowStockCount,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof QuoteError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error al convertir cotización en venta:", error);
    return NextResponse.json(
      { error: "Error interno al convertir la cotización en venta" },
      { status: 500 }
    );
  }
}
