import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { serializePublicOrder } from "@/server/orders";
import { getAppBaseUrl } from "@/server/public-catalog";

/**
 * Consulta pública de estado de pedido exclusivamente por token privado (CA-16.7).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    if (!token || token.length < 16) {
      return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
    }

    const expectedSlug = req.nextUrl.searchParams.get("slug")?.toLowerCase().trim() || null;

    const order = await prisma.onlineOrder.findUnique({
      where: { trackingToken: token },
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

    if (!order || (expectedSlug && order.company.slug !== expectedSlug)) {
      return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
    }

    const trackingPath = `/c/${encodeURIComponent(order.company.slug)}/pedido/${encodeURIComponent(
      order.trackingToken
    )}`;

    return NextResponse.json(
      {
        order: serializePublicOrder(order),
        trackingUrl: trackingPath,
        publicTrackingUrl: `${getAppBaseUrl()}${trackingPath}`,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Error al consultar seguimiento de pedido:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
