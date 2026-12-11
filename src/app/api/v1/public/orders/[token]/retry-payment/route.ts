import { NextRequest, NextResponse } from "next/server";
import { OrderError, retryOnlineOrderPayment } from "@/server/orders";

/**
 * Permite al cliente reintentar el pago electrónico de un pedido fallido o pendiente (CA-17.4).
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const result = await retryOnlineOrderPayment(token);
    return NextResponse.json({
      success: true,
      order: result.order,
      paymentSession: result.paymentSession,
    });
  } catch (error: unknown) {
    if (error instanceof OrderError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("Error al reintentar pago del pedido:", error);
    return NextResponse.json({ error: "Error interno al reintentar pago" }, { status: 500 });
  }
}
