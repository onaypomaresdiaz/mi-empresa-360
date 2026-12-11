import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { renderSaleTicketPdf } from "@/server/pdf/ticket";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "sales.view")) {
      return NextResponse.json(
        { error: "No dispone de permisos para descargar tickets de venta" },
        { status: 403 }
      );
    }

    const { id } = await params;

    // Aislamiento multiempresa estricto + CA-11.2 (vendedor solo accede a sus propios tickets)
    const sale = await prisma.sale.findFirst({
      where: {
        id,
        companyId: tenant.companyId,
        ...(tenant.role === "SELLER" ? { userId: tenant.userId } : {}),
      },
      include: {
        customer: { select: { name: true } },
        user: { select: { name: true } },
        items: true,
        payments: true,
      },
    });

    if (!sale) {
      return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
    }

    const payment = sale.payments[0];
    const pdfBuffer = await renderSaleTicketPdf({
      company: {
        name: tenant.company.name,
        slug: tenant.company.slug,
        currency: tenant.company.currency,
        primaryColor: tenant.company.primaryColor,
        logoUrl: tenant.company.logoUrl,
        ticketFooter: tenant.company.ticketFooter,
      },
      sale: {
        saleNumber: sale.saleNumber,
        createdAt: sale.createdAt,
        sellerName: sale.user.name,
        customerName: sale.customer?.name ?? "Consumidor final",
        subtotal: Number(sale.subtotal),
        discountTotal: Number(sale.discountTotal),
        taxBaseTotal: Number(sale.taxBaseTotal),
        taxTotal: Number(sale.taxTotal),
        total: Number(sale.total),
        paymentMethod: payment?.method ?? "CASH",
        amountReceived:
          payment?.amountReceived !== null && payment?.amountReceived !== undefined
            ? Number(payment.amountReceived)
            : null,
        changeAmount: payment ? Number(payment.changeAmount) : 0,
        items: sale.items.map((item) => ({
          productName: item.productName,
          productSku: item.productSku,
          quantity: item.quantity,
          unitPrice: Number(item.unitPrice),
          discountAmount: Number(item.discountAmount),
          netTotal: Number(item.netTotal),
        })),
      },
    });

    const safeFilename = `ticket-${sale.saleNumber.replace(/[^a-zA-Z0-9-_]/g, "")}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error al generar ticket PDF:", error);
    return NextResponse.json(
      { error: "Error interno al generar el ticket PDF" },
      { status: 500 }
    );
  }
}
