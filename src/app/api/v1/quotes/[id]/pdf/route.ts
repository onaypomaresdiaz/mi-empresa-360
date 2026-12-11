import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { getEffectiveQuoteStatus } from "@/server/quotes";
import { renderQuotePdf } from "@/server/pdf/quote";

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
        { error: "No dispone de permisos para descargar cotizaciones" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const quote = await prisma.quote.findFirst({
      where: { id, companyId: tenant.companyId },
      include: {
        customer: {
          select: { name: true, email: true, phone: true, taxId: true, address: true },
        },
        user: { select: { name: true } },
        items: true,
      },
    });

    if (!quote) {
      return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 });
    }

    const effectiveStatus = getEffectiveQuoteStatus(quote.status, quote.validUntil);

    const pdfBuffer = await renderQuotePdf({
      company: {
        name: tenant.company.name,
        slug: tenant.company.slug,
        currency: tenant.company.currency,
        primaryColor: tenant.company.primaryColor,
        secondaryColor: tenant.company.secondaryColor,
        logoUrl: tenant.company.logoUrl,
        ticketFooter: tenant.company.ticketFooter,
      },
      quote: {
        quoteNumber: quote.quoteNumber,
        status: effectiveStatus,
        createdAt: quote.createdAt,
        validUntil: quote.validUntil,
        sellerName: quote.user.name,
        notes: quote.notes,
        subtotal: Number(quote.subtotal),
        discountTotal: Number(quote.discountTotal),
        taxBaseTotal: Number(quote.taxBaseTotal),
        taxTotal: Number(quote.taxTotal),
        total: Number(quote.total),
        customer: quote.customer,
        items: quote.items.map((item) => ({
          productName: item.productName,
          productSku: item.productSku,
          quantity: item.quantity,
          unitPrice: Number(item.unitPrice),
          discountAmount: Number(item.discountAmount),
          netTotal: Number(item.netTotal),
        })),
      },
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="cotizacion-${quote.quoteNumber}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error al generar PDF de cotización:", error);
    return NextResponse.json({ error: "Error interno al generar el PDF de cotización" }, { status: 500 });
  }
}
