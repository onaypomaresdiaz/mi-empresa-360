import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { buildPublicCatalogUrl, getAppBaseUrl } from "@/server/public-catalog";

export type PaymentGatewayMode = "SIMULATED" | "STRIPE_TEST";

const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

/**
 * Convierte un importe decimal a la unidad mínima de la moneda para Stripe (CA-17.1).
 * Ej.: USD 12.50 -> 1250; CLP 5000 -> 5000.
 */
export function toMinorCurrencyUnits(amount: number, currency: string): number {
  const upper = (currency || "USD").toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(upper)) {
    return Math.round(amount);
  }
  return Math.round(amount * 100);
}

/**
 * Determina el modo de pasarela activo (CA-17.2, CA-17.8):
 * - Rechaza tajantemente claves de producción `sk_live_`.
 * - En `APP_ENV=test` o sin clave real `sk_test_...`, activa automáticamente `SIMULATED` (0 llamadas externas).
 */
export function getActivePaymentMode(): PaymentGatewayMode {
  const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
  if (secretKey.startsWith("sk_live_")) {
    throw new Error(
      "SEGURIDAD CRÍTICA: Se detectó una clave de producción 'sk_live_'. Mi Empresa 360 opera exclusivamente en modo pruebas o simulado."
    );
  }

  const appEnv = (process.env.APP_ENV || "development").trim().toLowerCase();
  if (appEnv === "test") {
    return "SIMULATED";
  }

  const isPlaceholder =
    !secretKey ||
    !secretKey.startsWith("sk_test_") ||
    /placeholder|dummy|fixture|ejemplo|test_key/i.test(secretKey);

  return isPlaceholder ? "SIMULATED" : "STRIPE_TEST";
}

export interface CreatePaymentSessionInput {
  orderId: string;
  orderNumber: string;
  trackingToken: string;
  companyId: string;
  companyName: string;
  companySlug: string;
  currency: string;
  customerEmail?: string | null;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
  }>;
  totalAmount: number;
}

export interface PaymentSessionResult {
  provider: PaymentGatewayMode;
  sessionId: string;
  checkoutUrl: string;
  amountMinorUnits: number;
  currency: string;
}

/**
 * Crea una sesión de pago electrónico (Stripe Checkout modo pruebas o pasarela simulada interna).
 */
export async function createCheckoutPaymentSession(
  input: CreatePaymentSessionInput
): Promise<PaymentSessionResult> {
  const mode = getActivePaymentMode();
  const currency = (input.currency || "USD").toLowerCase();
  const amountMinorUnits = toMinorCurrencyUnits(input.totalAmount, input.currency);
  const baseUrl = getAppBaseUrl();
  const catalogBase = buildPublicCatalogUrl(input.companySlug);

  if (mode === "SIMULATED") {
    const sessionId = `cs_sim_${randomBytes(12).toString("hex")}`;
    const checkoutUrl = `${baseUrl}/c/${encodeURIComponent(input.companySlug)}/pago-simulado/${encodeURIComponent(
      input.trackingToken
    )}?session_id=${encodeURIComponent(sessionId)}`;

    return {
      provider: "SIMULATED",
      sessionId,
      checkoutUrl,
      amountMinorUnits,
      currency,
    };
  }

  // Modo STRIPE_TEST (únicamente en desarrollo con clave sk_test_ real configurada)
  const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set(
    "success_url",
    `${catalogBase}/pedido/${encodeURIComponent(input.trackingToken)}?session_id={CHECKOUT_SESSION_ID}&payment=success`
  );
  params.set(
    "cancel_url",
    `${catalogBase}/pedido/${encodeURIComponent(input.trackingToken)}?payment=cancelled`
  );
  params.set("client_reference_id", input.orderId);
  params.set("metadata[orderId]", input.orderId);
  params.set("metadata[companyId]", input.companyId);
  params.set("metadata[orderNumber]", input.orderNumber);
  if (input.customerEmail) {
    params.set("customer_email", input.customerEmail);
  }

  input.items.forEach((item, idx) => {
    params.set(`line_items[${idx}][price_data][currency]`, currency);
    params.set(
      `line_items[${idx}][price_data][unit_amount]`,
      String(toMinorCurrencyUnits(item.unitPrice, input.currency))
    );
    params.set(`line_items[${idx}][price_data][product_data][name]`, item.name);
    params.set(`line_items[${idx}][quantity]`, String(item.quantity));
  });

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  const json = await res.json();
  if (!res.ok || !json?.id || !json?.url) {
    throw new Error(
      json?.error?.message || "No fue posible iniciar la sesión de Stripe Checkout (modo pruebas)"
    );
  }

  return {
    provider: "STRIPE_TEST",
    sessionId: String(json.id),
    checkoutUrl: String(json.url),
    amountMinorUnits,
    currency,
  };
}

/**
 * Consulta directa del estado de una sesión en Stripe (CA-17.6: recuperación ante ausencia de webhook en local).
 */
export async function retrieveStripeCheckoutSession(sessionId: string): Promise<{
  paid: boolean;
  paymentReference: string | null;
  status: string;
}> {
  const mode = getActivePaymentMode();
  if (mode !== "STRIPE_TEST") {
    return { paid: false, paymentReference: null, status: "simulated" };
  }

  const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
    }
  );

  if (!res.ok) {
    return { paid: false, paymentReference: null, status: "error" };
  }

  const json = await res.json();
  const paid = json?.payment_status === "paid";
  const paymentReference =
    typeof json?.payment_intent === "string"
      ? json.payment_intent
      : typeof json?.id === "string"
      ? json.id
      : null;

  return {
    paid,
    paymentReference,
    status: String(json?.status || "open"),
  };
}

/**
 * Genera una firma compatible con `Stripe-Signature` (`t=<ts>,v1=<hmac_sha256>`) usando STRIPE_WEBHOOK_SECRET.
 */
export function buildStripeSignatureHeader(
  rawBody: string,
  secret: string,
  timestampSeconds = Math.floor(Date.now() / 1000)
): string {
  const signedPayload = `${timestampSeconds}.${rawBody}`;
  const sig = createHmac("sha256", secret).update(signedPayload, "utf8").digest("hex");
  return `t=${timestampSeconds},v1=${sig}`;
}

/**
 * Verifica criptográficamente la cabecera `Stripe-Signature` (HMAC-SHA256 + timingSafeEqual, tolerancia 5 min) (CA-17.5).
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  toleranceSeconds = 300
): { valid: boolean; reason?: string } {
  if (!secret || !signatureHeader) {
    return { valid: false, reason: "Cabecera de firma o secreto de webhook ausente" };
  }

  const parts = signatureHeader.split(",").map((p) => p.trim());
  let timestampStr = "";
  const v1Signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split("=");
    if (k === "t" && v) timestampStr = v;
    if (k === "v1" && v) v1Signatures.push(v);
  }

  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || v1Signatures.length === 0) {
    return { valid: false, reason: "Formato de firma Stripe-Signature inválido" };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return { valid: false, reason: "Firma de webhook expirada fuera de ventana de tolerancia" };
  }

  const expectedHex = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  for (const candidate of v1Signatures) {
    const candBuf = Buffer.from(candidate, "utf8");
    if (candBuf.length === expectedBuf.length && timingSafeEqual(candBuf, expectedBuf)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "Firma criptográfica de webhook no coincide" };
}
