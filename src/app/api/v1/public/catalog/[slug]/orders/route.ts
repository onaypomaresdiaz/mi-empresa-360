import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createPublicOnlineOrder, OrderError } from "@/server/orders";
import { getAppBaseUrl } from "@/server/public-catalog";
import { checkSlidingWindowRateLimit, extractClientIp } from "@/server/rate-limit";

const createOrderSchema = z.object({
  customerName: z.string().trim().min(2, "Ingrese su nombre completo").max(120),
  customerPhone: z.string().trim().min(6, "Ingrese un número de teléfono válido").max(40),
  customerEmail: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      "Ingrese un correo electrónico válido"
    ),
  deliveryType: z.enum(["PICKUP", "DELIVERY"]).default("PICKUP"),
  deliveryAddress: z.string().trim().max(260).optional().nullable(),
  notes: z.string().trim().max(600).optional().nullable(),
  privacyAccepted: z.boolean().refine((v) => v === true, "Debe aceptar el aviso de privacidad"),
  paymentMode: z.enum(["ON_DELIVERY", "ONLINE"]).default("ON_DELIVERY"),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.coerce.number().int().min(1).max(99),
      })
    )
    .min(1, "Debe incluir al menos un producto en el pedido"),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    // CA-16.8: Limitación de tasa anti-abuso (máx. 5 pedidos por minuto por IP)
    const clientIp = extractClientIp(req.headers);
    const rl = checkSlidingWindowRateLimit({
      key: `public-checkout:${clientIp}`,
      maxRequests: 5,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error:
            "Has realizado demasiados intentos de pedido en poco tiempo. Por favor espera un minuto antes de volver a intentarlo.",
          code: "RATE_LIMIT_EXCEEDED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.errors[0]?.message || "Datos del pedido inválidos",
          details: parsed.error.errors,
        },
        { status: 400 }
      );
    }

    const result = await createPublicOnlineOrder({
      slug,
      ...parsed.data,
    });

    const trackingPath = `/c/${encodeURIComponent(result.order.company.slug)}/pedido/${encodeURIComponent(
      result.order.trackingToken
    )}`;

    return NextResponse.json(
      {
        success: true,
        orderId: result.orderId,
        order: result.order,
        trackingUrl: trackingPath,
        publicTrackingUrl: `${getAppBaseUrl()}${trackingPath}`,
        paymentSession: result.paymentSession,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof OrderError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error al crear pedido online:", error);
    return NextResponse.json(
      { error: "Error interno al procesar el pedido online" },
      { status: 500 }
    );
  }
}
