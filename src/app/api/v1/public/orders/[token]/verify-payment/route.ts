import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { OrderError, verifyPublicOrderPayment } from "@/server/orders";

const verifySchema = z.object({
  sessionId: z.string().trim().optional().nullable(),
  simulatedOutcome: z.enum(["success", "failure"]).optional(),
});

/**
 * Verificación directa de sesión de pago cuando no llega webhook en desarrollo local (CA-17.6)
 * o al confirmar en la pasarela simulada interna (CA-17.2, CA-17.4).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    let rawBody: unknown = {};
    try {
      rawBody = await req.json();
    } catch {
      rawBody = {};
    }
    const parsed = verifySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
    }

    const result = await verifyPublicOrderPayment({
      trackingToken: token,
      sessionId: parsed.data.sessionId,
      simulatedOutcome: parsed.data.simulatedOutcome,
    });

    return NextResponse.json({
      success: true,
      verified: result.verified,
      order: result.order,
    });
  } catch (error: unknown) {
    if (error instanceof OrderError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("Error al verificar pago del pedido:", error);
    return NextResponse.json({ error: "Error interno al verificar pago" }, { status: 500 });
  }
}
