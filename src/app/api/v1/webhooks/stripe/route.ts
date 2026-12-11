import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import {
  getActivePaymentMode,
  verifyStripeWebhookSignature,
} from "@/server/payments/gateway";
import {
  markOrderPaidIdempotent,
  markOrderPaymentFailedIdempotent,
} from "@/server/orders";

/**
 * Receptor de webhooks de Stripe (modo pruebas) / eventos firmados HMAC-SHA256 (CA-17.3, CA-17.5).
 * - Valida firma criptográfica Stripe-Signature con STRIPE_WEBHOOK_SECRET.
 * - Procesamiento estrictamente idempotente mediante tabla PaymentWebhookEvent (eventId @unique).
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("stripe-signature");
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || "").trim();

    const sigCheck = verifyStripeWebhookSignature(rawBody, signatureHeader, webhookSecret);
    if (!sigCheck.valid) {
      return NextResponse.json(
        { error: sigCheck.reason || "Firma de webhook inválida" },
        { status: 400 }
      );
    }

    let event: {
      id?: string;
      type?: string;
      data?: {
        object?: {
          id?: string;
          payment_intent?: string;
          client_reference_id?: string;
          metadata?: Record<string, string>;
        };
      };
    };

    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Payload JSON inválido" }, { status: 400 });
    }

    const eventId = event.id;
    const eventType = event.type;
    const obj = event.data?.object;

    if (!eventId || !eventType || !obj) {
      return NextResponse.json({ error: "Estructura de evento incompleta" }, { status: 400 });
    }

    // Localizar pedido por metadata.orderId, client_reference_id o paymentSessionId
    let orderId = obj.metadata?.orderId || obj.client_reference_id || null;
    if (!orderId && obj.id) {
      const bySession = await prisma.onlineOrder.findFirst({
        where: { paymentSessionId: obj.id },
        select: { id: true },
      });
      orderId = bySession?.id ?? null;
    }

    if (!orderId) {
      return NextResponse.json({ received: true, ignored: true }, { status: 200 });
    }

    const provider = getActivePaymentMode();

    if (eventType === "checkout.session.completed") {
      const paymentReference =
        typeof obj.payment_intent === "string" && obj.payment_intent
          ? obj.payment_intent
          : obj.id || eventId;

      const outcome = await markOrderPaidIdempotent({
        orderId,
        provider,
        paymentReference,
        eventId,
        eventType,
        payload: event as unknown as Prisma.InputJsonValue,
      });

      return NextResponse.json({
        received: true,
        duplicate: outcome.duplicate,
        paymentStatus: outcome.order?.paymentStatus ?? null,
      });
    }

    if (eventType === "checkout.session.expired" || eventType === "payment_intent.payment_failed") {
      const outcome = await markOrderPaymentFailedIdempotent({
        orderId,
        provider,
        eventId,
        eventType,
        payload: event as unknown as Prisma.InputJsonValue,
      });

      return NextResponse.json({
        received: true,
        duplicate: outcome.duplicate,
        paymentStatus: outcome.order?.paymentStatus ?? null,
      });
    }

    return NextResponse.json({ received: true, unhandledType: eventType });
  } catch (error) {
    console.error("Error procesando webhook de Stripe:", error);
    return NextResponse.json({ error: "Error interno procesando webhook" }, { status: 500 });
  }
}
