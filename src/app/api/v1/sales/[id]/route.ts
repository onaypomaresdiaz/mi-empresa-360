import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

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
        { error: "No dispone de permisos para consultar ventas" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const sale = await prisma.sale.findFirst({
      where: {
        id,
        companyId: tenant.companyId,
        // CA-11.2: Vendedor solo accede a sus propias ventas; ajenas -> 404
        ...(tenant.role === "SELLER" ? { userId: tenant.userId } : {}),
      },
      include: {
        customer: { select: { id: true, name: true, email: true, phone: true } },
        user: { select: { id: true, name: true, email: true } },
        items: true,
        payments: true,
      },
    });

    if (!sale) {
      return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
    }

    const firstPayment = sale.payments[0] || null;
    return NextResponse.json({
      sale: {
        id: sale.id,
        saleNumber: sale.saleNumber,
        channel: sale.channel,
        status: sale.status,
        subtotal: Number(sale.subtotal),
        discountTotal: Number(sale.discountTotal),
        taxBaseTotal: Number(sale.taxBaseTotal),
        taxTotal: Number(sale.taxTotal),
        total: Number(sale.total),
        customerId: sale.customerId,
        customerName: sale.customer?.name ?? "Consumidor final",
        sellerId: sale.userId,
        sellerName: sale.user.name,
        voidReason: sale.voidReason,
        voidedAt: sale.voidedAt ? sale.voidedAt.toISOString() : null,
        createdAt: sale.createdAt.toISOString(),
        payment: firstPayment
          ? {
              method: firstPayment.method,
              amount: Number(firstPayment.amount),
              amountReceived:
                firstPayment.amountReceived !== null ? Number(firstPayment.amountReceived) : null,
              changeAmount: Number(firstPayment.changeAmount),
              reference: firstPayment.reference,
            }
          : null,
        items: sale.items.map((item) => ({
          id: item.id,
          productId: item.productId,
          productName: item.productName,
          productSku: item.productSku,
          productType: item.productType,
          quantity: item.quantity,
          unitPrice: Number(item.unitPrice),
          taxRate: item.taxRate,
          discountAmount: Number(item.discountAmount),
          grossTotal: Number(item.grossTotal),
          netTotal: Number(item.netTotal),
          taxBase: Number(item.taxBase),
          taxAmount: Number(item.taxAmount),
        })),
      },
      canVoid: hasPermission(tenant.role, "sales.void"),
    });
  } catch (error) {
    console.error("Error al obtener detalle de venta:", error);
    return NextResponse.json({ error: "Error interno al obtener venta" }, { status: 500 });
  }
}
