import { test, expect, Page } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";
import { execSync } from "node:child_process";
import {
  buildStripeSignatureHeader,
  getActivePaymentMode,
  toMinorCurrencyUnits,
} from "../src/server/payments/gateway";

const TEST_WEBHOOK_SECRET =
  process.env.STRIPE_WEBHOOK_SECRET || "whsec_fixture_secret_para_pruebas";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function createPaymentTenant(opts: {
  ts: number;
  suffix: string;
  companyName: string;
  currency?: string;
  price?: number;
}) {
  const pass = `Pass123!Pay${opts.suffix}`;
  const slug = `tienda-pay-${opts.suffix.toLowerCase()}-${opts.ts}`;
  const company = await prisma.company.create({
    data: {
      name: opts.companyName,
      slug,
      currency: opts.currency ?? "USD",
      primaryColor: "#1d4ed8",
      secondaryColor: "#0f172a",
      isCatalogActive: true,
      catalogMessage: "Tienda online de pruebas HU-17",
    },
  });

  const normalizedEmail = `owner_p_${opts.suffix.toLowerCase()}_${opts.ts}@test360.com`;
  await prisma.user.create({
    data: {
      name: `Owner Pay ${opts.suffix}`,
      email: normalizedEmail,
      accounts: {
        create: {
          accountId: normalizedEmail,
          providerId: "credentials",
          password: hashPassword(pass),
        },
      },
      memberships: {
        create: {
          companyId: company.id,
          role: "OWNER",
          status: "ACTIVE",
        },
      },
    },
  });

  const product = await prisma.product.create({
    data: {
      companyId: company.id,
      sku: `PAY-${opts.suffix}-${opts.ts}`,
      name: `Pack Café Premium ${opts.suffix}`,
      type: "PRODUCT",
      price: opts.price ?? 12.5,
      cost: 5.0,
      taxRate: 10.0,
      trackStock: true,
      currentStock: 15,
      minStock: 2,
      isActive: true,
      isPublished: true,
    },
  });

  return { company, email: normalizedEmail, pass, slug, product };
}

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/ingresar");
  await page.getByTestId("login-email-input").fill(email);
  await page.getByTestId("login-password-input").fill(password);
  await page.getByTestId("login-submit-btn").click();
  await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });
}

test.describe("HU-17: Pago electrónico con Stripe (modo pruebas)", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  test("TC-HU17-01: Creación de sesión de pago con importes calculados en servidor en unidad mínima de moneda", async ({
    request,
  }) => {
    const ts = Date.now();
    // 1. Moneda con 2 decimales (USD: 12.50 * 2 = 25.00 -> 2500 centavos)
    const usdTenant = await createPaymentTenant({
      ts,
      suffix: "01u",
      companyName: "Tienda USD 01",
      currency: "USD",
      price: 12.5,
    });

    const usdRes = await request.post(`/api/v1/public/catalog/${usdTenant.slug}/orders`, {
      headers: { "x-forwarded-for": "10.17.1.1" },
      data: {
        customerName: "Cliente USD",
        customerPhone: "+57 300 170 0101",
        customerEmail: `usd_${ts}@test.com`,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ONLINE",
        total: 0.01,
        amountMinorUnits: 1,
        items: [{ productId: usdTenant.product.id, quantity: 2, unitPrice: 0.01 }],
      },
    });
    expect(usdRes.status()).toBe(201);
    const usdJson = await usdRes.json();
    expect(usdJson.order.total).toBe(25);
    expect(usdJson.paymentSession.provider).toBe("SIMULATED");
    expect(usdJson.paymentSession.currency).toBe("usd");
    expect(usdJson.paymentSession.amountMinorUnits).toBe(2500);
    expect(usdJson.paymentSession.checkoutUrl).toContain("/pago-simulado/");

    // 2. Moneda sin decimales (CLP: 5000 * 2 = 10000 -> 10000 unidades mínimas)
    expect(toMinorCurrencyUnits(5000 * 2, "CLP")).toBe(10000);
    expect(toMinorCurrencyUnits(19.99, "EUR")).toBe(1999);
  });

  test("TC-HU17-02: Operación de pasarela simulada en entorno de pruebas con cero llamadas externas", async ({
    page,
  }) => {
    const ts = Date.now();
    const { slug, product } = await createPaymentTenant({
      ts,
      suffix: "02",
      companyName: "Tienda Simulada 02",
      price: 18.0,
    });

    const externalRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (
        (url.startsWith("http://") || url.startsWith("https://")) &&
        !url.startsWith("http://localhost:") &&
        !url.startsWith("http://127.0.0.1:")
      ) {
        externalRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/c/${slug}`);
    await expect(page.getByTestId(`public-product-card-${product.sku}`)).toBeVisible({
      timeout: 20000,
    });

    await page.getByTestId(`public-product-add-${product.sku}`).click();
    await page.getByTestId("public-cart-fab").click();
    await page.getByTestId("public-cart-checkout-btn").click();

    await page.getByTestId("checkout-name-input").fill("Diego Pago Online");
    await page.getByTestId("checkout-phone-input").fill("+57 300 170 0202");
    await page.getByTestId("checkout-email-input").fill(`diego_${ts}@test.com`);
    await page.getByTestId("checkout-delivery-select").selectOption("PICKUP");
    await page.getByTestId("checkout-payment-online").click();
    await page.getByTestId("checkout-privacy-checkbox").check({ force: true });
    await page.getByTestId("checkout-submit-btn").click();

    // Redirección a la pasarela simulada local
    await expect(page).toHaveURL(new RegExp(`/c/${slug}/pago-simulado/`), { timeout: 30000 });
    await expect(page.getByTestId("payment-simulated-page")).toBeVisible();
    await expect(page.getByTestId("payment-mode-badge")).toContainText("Simulado");

    // Simular pago exitoso
    await page.getByTestId("payment-simulate-success-btn").click();

    // Retorno al seguimiento del pedido con estado PAID y enlace privado visible/copiable
    await expect(page).toHaveURL(new RegExp(`/c/${slug}/pedido/`), { timeout: 30000 });
    await expect(page.getByTestId("order-confirmation")).toBeVisible();
    await expect(page.getByTestId("order-payment-status")).toContainText("Pagado");
    await expect(page.getByTestId("payment-mode-badge")).toBeVisible();
    await expect(page.getByTestId("order-tracking-link-card")).toBeVisible();
    await expect(page.getByTestId("order-tracking-url")).toContainText(`/c/${slug}/pedido/`);
    await expect(page.getByTestId("order-open-tracking-link-btn")).toBeVisible();
    await page.getByTestId("order-copy-tracking-link-btn").click();
    await expect(page.getByTestId("order-copy-tracking-feedback")).toBeVisible();

    // Verificar estrictamente 0 llamadas externas a api.stripe.com u otros hosts
    expect(externalRequests).toEqual([]);
  });

  test("TC-HU17-03: Procesamiento de webhook checkout.session.completed y actualización a PAID", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { email, pass, slug, product } = await createPaymentTenant({
      ts,
      suffix: "03",
      companyName: "Tienda Webhook 03",
      price: 20.0,
    });

    const createRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.17.3.1" },
      data: {
        customerName: "Valeria Webhook",
        customerPhone: "+57 300 170 0303",
        customerEmail: `valeria_${ts}@test.com`,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ONLINE",
        items: [{ productId: product.id, quantity: 2 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId, order, paymentSession } = await createRes.json();

    // Construir y firmar evento checkout.session.completed con HMAC-SHA256
    const eventPayload = JSON.stringify({
      id: `evt_test_ok_${ts}`,
      type: "checkout.session.completed",
      data: {
        object: {
          id: paymentSession.sessionId,
          payment_intent: `pi_test_ref_${ts}`,
          client_reference_id: orderId,
          metadata: { orderId },
        },
      },
    });
    const sigHeader = buildStripeSignatureHeader(eventPayload, TEST_WEBHOOK_SECRET);

    const whRes = await request.post("/api/v1/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": sigHeader,
      },
      data: eventPayload,
    });
    expect(whRes.status()).toBe(200);
    const whJson = await whRes.json();
    expect(whJson.received).toBe(true);
    expect(whJson.duplicate).toBe(false);
    expect(whJson.paymentStatus).toBe("PAID");

    // Verificar referencia persistida y visibilidad en seguimiento público e interno
    const dbOrder = await prisma.onlineOrder.findUnique({ where: { id: orderId } });
    expect(dbOrder?.paymentStatus).toBe("PAID");
    expect(dbOrder?.paymentReference).toBe(`pi_test_ref_${ts}`);

    await page.goto(`/c/${slug}/pedido/${order.trackingToken}`);
    await expect(page.getByTestId("order-payment-status")).toContainText("Pagado");

    await loginAs(page, email, pass);
    await page.goto(`/app/pedidos/${orderId}`);
    await expect(page.getByTestId("order-payment-status")).toContainText("Pagado");
  });

  test("TC-HU17-04: Flujo de pago fallido o cancelado con reintento exitoso desde seguimiento", async ({
    page,
  }) => {
    const ts = Date.now();
    const { slug, product } = await createPaymentTenant({
      ts,
      suffix: "04",
      companyName: "Tienda Reintento 04",
      price: 14.0,
    });

    await page.goto(`/c/${slug}`);
    await page.getByTestId(`public-product-add-${product.sku}`).click();
    await page.getByTestId("public-cart-fab").click();
    await page.getByTestId("public-cart-checkout-btn").click();

    await page.getByTestId("checkout-name-input").fill("Camila Reintento");
    await page.getByTestId("checkout-phone-input").fill("+57 300 170 0404");
    await page.getByTestId("checkout-payment-online").click();
    await page.getByTestId("checkout-privacy-checkbox").check({ force: true });
    await page.getByTestId("checkout-submit-btn").click();

    await expect(page).toHaveURL(new RegExp(`/c/${slug}/pago-simulado/`), { timeout: 30000 });
    await expect(page.getByTestId("payment-simulated-page")).toBeVisible();

    // 1. Simular pago fallido / cancelado
    await page.getByTestId("payment-simulate-failure-btn").click();
    await expect(page).toHaveURL(new RegExp(`/c/${slug}/pedido/`), { timeout: 30000 });
    await expect(page.getByTestId("order-payment-status")).toContainText("Pago fallido");
    await expect(page.getByTestId("order-retry-payment-btn")).toBeVisible();

    // 2. Reintentar pago -> nueva sesión simulada -> éxito
    await page.getByTestId("order-retry-payment-btn").click();
    await expect(page).toHaveURL(new RegExp(`/c/${slug}/pago-simulado/`), { timeout: 30000 });
    await page.getByTestId("payment-simulate-success-btn").click();

    await expect(page).toHaveURL(new RegExp(`/c/${slug}/pedido/`), { timeout: 30000 });
    await expect(page.getByTestId("order-payment-status")).toContainText("Pagado");
    await expect(page.getByTestId("order-retry-payment-btn")).toHaveCount(0);
  });

  test("TC-HU17-05: Validación criptográfica de firma de webhook (400 en falsificada) e idempotencia estricta", async ({
    request,
  }) => {
    const ts = Date.now();
    const { company, slug, product } = await createPaymentTenant({
      ts,
      suffix: "05",
      companyName: "Tienda Idempotencia 05",
    });

    const createRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.17.5.1" },
      data: {
        customerName: "Raúl Idempotente",
        customerPhone: "+57 300 170 0505",
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ONLINE",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId, paymentSession } = await createRes.json();

    const eventId = `evt_idemp_${ts}`;
    const eventPayload = JSON.stringify({
      id: eventId,
      type: "checkout.session.completed",
      data: {
        object: {
          id: paymentSession.sessionId,
          payment_intent: `pi_idemp_${ts}`,
          metadata: { orderId },
        },
      },
    });

    // 1. Sin firma -> 400
    const noSig = await request.post("/api/v1/webhooks/stripe", {
      headers: { "content-type": "application/json" },
      data: eventPayload,
    });
    expect(noSig.status()).toBe(400);

    // 2. Firma falsificada con secreto incorrecto -> 400
    const badSig = buildStripeSignatureHeader(eventPayload, "whsec_clave_falsa_atacante");
    const forgedRes = await request.post("/api/v1/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": badSig,
      },
      data: eventPayload,
    });
    expect(forgedRes.status()).toBe(400);

    // 3. Primer envío válido -> duplicate: false
    const validSig = buildStripeSignatureHeader(eventPayload, TEST_WEBHOOK_SECRET);
    const firstRes = await request.post("/api/v1/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": validSig,
      },
      data: eventPayload,
    });
    expect(firstRes.status()).toBe(200);
    const firstJson = await firstRes.json();
    expect(firstJson.duplicate).toBe(false);
    expect(firstJson.paymentStatus).toBe("PAID");

    // 4. Reenvío exacto del mismo event.id -> 200 con duplicate: true y sin efectos secundarios duplicados
    const secondRes = await request.post("/api/v1/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": validSig,
      },
      data: eventPayload,
    });
    expect(secondRes.status()).toBe(200);
    const secondJson = await secondRes.json();
    expect(secondJson.duplicate).toBe(true);

    const webhookEventsCount = await prisma.paymentWebhookEvent.count({
      where: { eventId },
    });
    expect(webhookEventsCount).toBe(1);

    const paidAuditCount = await prisma.auditLog.count({
      where: {
        companyId: company.id,
        action: "ONLINE_ORDER_PAID",
        entityId: orderId,
      },
    });
    expect(paidAuditCount).toBe(1);
  });

  test("TC-HU17-06: Verificación directa de sesión de pago ante ausencia de webhook (fallback)", async ({
    request,
  }) => {
    const ts = Date.now();
    const { slug, product } = await createPaymentTenant({
      ts,
      suffix: "06",
      companyName: "Tienda Fallback 06",
    });

    const createRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.17.6.1" },
      data: {
        customerName: "Lucía Fallback",
        customerPhone: "+57 300 170 0606",
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ONLINE",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId, order, paymentSession } = await createRes.json();

    // Sin enviar ningún webhook, invocar directamente verify-payment con el sessionId
    const verifyRes = await request.post(
      `/api/v1/public/orders/${order.trackingToken}/verify-payment`,
      {
        data: { sessionId: paymentSession.sessionId },
      }
    );
    expect(verifyRes.status()).toBe(200);
    const verifyJson = await verifyRes.json();
    expect(verifyJson.order.paymentStatus).toBe("PAID");

    const dbOrder = await prisma.onlineOrder.findUnique({ where: { id: orderId } });
    expect(dbOrder?.paymentStatus).toBe("PAID");
    expect(dbOrder?.paidAt).toBeTruthy();
  });

  test("TC-HU17-07: Transición automática a REFUND_REQUIRED al cancelar un pedido ya pagado", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { email, pass, slug, product } = await createPaymentTenant({
      ts,
      suffix: "07",
      companyName: "Tienda Reembolso 07",
    });

    const createRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.17.7.1" },
      data: {
        customerName: "Jorge Cancelación Pagada",
        customerPhone: "+57 300 170 0707",
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ONLINE",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId, order, paymentSession } = await createRes.json();

    // Marcar como PAID
    const verifyRes = await request.post(
      `/api/v1/public/orders/${order.trackingToken}/verify-payment`,
      {
        data: { sessionId: paymentSession.sessionId, simulatedOutcome: "success" },
      }
    );
    expect(verifyRes.status()).toBe(200);

    // Cancelar desde API interna como OWNER
    await loginAs(page, email, pass);
    const cancelRes = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "CANCELLED", cancelReason: "Cliente solicitó cancelación tras pagar" },
    });
    expect(cancelRes.status()).toBe(200);
    const cancelJson = await cancelRes.json();
    expect(cancelJson.order.status).toBe("CANCELLED");
    expect(cancelJson.order.paymentStatus).toBe("REFUND_REQUIRED");
  });

  test("TC-HU17-08: Rechazo tajante de claves de producción sk_live_ en pasarela y arranque del servidor", async () => {
    // 1. Verificación directa en getActivePaymentMode()
    const prevKey = process.env.STRIPE_SECRET_KEY;
    try {
      process.env.STRIPE_SECRET_KEY = "sk_live_clave_prohibida_prueba_unitaria";
      expect(() => getActivePaymentMode()).toThrow(/sk_live_/);
    } finally {
      if (prevKey === undefined) {
        delete process.env.STRIPE_SECRET_KEY;
      } else {
        process.env.STRIPE_SECRET_KEY = prevKey;
      }
    }

    // 2. Verificación de arranque con validateEnvOrExit() (debe abortar con código de salida != 0)
    let exitedWithError = false;
    let stderrText = "";
    try {
      execSync(
        'npx tsx -e "import { validateEnvOrExit } from \'./src/server/env\'; validateEnvOrExit();"',
        {
          env: {
            ...process.env,
            STRIPE_SECRET_KEY: "sk_live_prohibida_arranque_test",
          },
          stdio: "pipe",
        }
      );
    } catch (err: unknown) {
      exitedWithError = true;
      const execErr = err as { stderr?: Buffer; stdout?: Buffer };
      stderrText = `${execErr.stderr?.toString() || ""} ${execErr.stdout?.toString() || ""}`;
    }

    expect(exitedWithError).toBe(true);
    expect(stderrText).toContain("sk_live_");
  });
});
