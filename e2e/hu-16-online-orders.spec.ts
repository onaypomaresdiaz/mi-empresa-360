import { test, expect, Page } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function createUserWithMembership(opts: {
  email: string;
  name: string;
  password: string;
  companyId: string;
  role: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE";
}) {
  const normalizedEmail = opts.email.toLowerCase().trim();
  const user = await prisma.user.create({
    data: {
      name: opts.name,
      email: normalizedEmail,
      accounts: {
        create: {
          accountId: normalizedEmail,
          providerId: "credentials",
          password: hashPassword(opts.password),
        },
      },
    },
  });

  await prisma.membership.create({
    data: {
      userId: user.id,
      companyId: opts.companyId,
      role: opts.role,
      status: "ACTIVE",
    },
  });

  return { user, email: normalizedEmail };
}

async function createOrderTenant(opts: {
  ts: number;
  suffix: string;
  companyName: string;
  password?: string;
}) {
  const pass = opts.password ?? `Pass123!Ord${opts.suffix}`;
  const slug = `tienda-ord-${opts.suffix.toLowerCase()}-${opts.ts}`;
  const company = await prisma.company.create({
    data: {
      name: opts.companyName,
      slug,
      currency: "USD",
      primaryColor: "#7c2d12",
      secondaryColor: "#d97706",
      isCatalogActive: true,
      catalogMessage: "Tienda online de pruebas HU-16",
    },
  });

  const { user, email } = await createUserWithMembership({
    email: `owner_o_${opts.suffix}_${opts.ts}@test360.com`,
    name: `Owner ${opts.suffix}`,
    password: pass,
    companyId: company.id,
    role: "OWNER",
  });

  const product = await prisma.product.create({
    data: {
      companyId: company.id,
      sku: `SKU-${opts.suffix}-${opts.ts}`,
      name: `Café Especial ${opts.suffix}`,
      type: "PRODUCT",
      price: 15.0,
      cost: 6.0,
      taxRate: 10.0,
      trackStock: true,
      currentStock: 10,
      minStock: 2,
      isActive: true,
      isPublished: true,
    },
  });

  return { company, user, email, pass, slug, product };
}

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/ingresar");
  await page.getByTestId("login-email-input").fill(email);
  await page.getByTestId("login-password-input").fill(password);
  await page.getByTestId("login-submit-btn").click();
  await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });
}

test.describe("HU-16: Pedidos online y su gestión", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  test("TC-HU16-01: Envío de pedido online en móvil 360px con recogida en tienda y pago contra entrega", async ({
    page,
  }) => {
    const ts = Date.now();
    const { slug, product } = await createOrderTenant({
      ts,
      suffix: "01",
      companyName: "Café Móvil 01",
    });

    const hydrationErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (/hydrat|didn't match|did not match/i.test(text)) {
          hydrationErrors.push(text);
        }
      }
    });
    page.on("pageerror", (err) => {
      if (/hydrat|didn't match|did not match/i.test(err.message)) {
        hydrationErrors.push(err.message);
      }
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`/c/${slug}`);
    await expect(page.getByTestId(`public-product-card-${product.sku}`)).toBeVisible({
      timeout: 20000,
    });

    // Agregar 2 unidades al carrito y abrir checkout
    await page.getByTestId(`public-product-add-${product.sku}`).click();
    await page.getByTestId(`public-product-add-${product.sku}`).click();
    await expect(page.getByTestId("public-cart-count")).toHaveText("2");

    await page.getByTestId("public-cart-fab").click();
    await expect(page.getByTestId(`public-cart-line-${product.sku}`)).toBeVisible();
    await page.getByTestId("public-cart-checkout-btn").click();

    // Verificar sin desbordamiento horizontal en 360px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // Intentar enviar sin aceptar aviso de privacidad -> debe mostrar checkout-error
    await page.getByTestId("checkout-name-input").fill("Laura Cliente");
    await page.getByTestId("checkout-phone-input").fill("+57 300 555 0101");
    await page.getByTestId("checkout-email-input").fill(`laura_${ts}@correo.com`);
    await page.getByTestId("checkout-delivery-select").selectOption("PICKUP");
    await page.getByTestId("checkout-notes-input").fill("Molido medio para prensa francesa");
    await page.getByTestId("checkout-payment-on-delivery").click();
    await page.getByTestId("checkout-submit-btn").click();
    await expect(page.getByTestId("checkout-error")).toBeVisible();

    // Aceptar privacidad y confirmar pedido
    await page.getByTestId("checkout-privacy-checkbox").check({ force: true });
    await page.getByTestId("checkout-submit-btn").click();

    // Redirección al enlace privado de seguimiento
    await expect(page).toHaveURL(new RegExp(`/c/${slug}/pedido/`), { timeout: 30000 });
    await expect(page.getByTestId("order-confirmation")).toBeVisible();
    await expect(page.getByTestId("order-public-number")).toHaveText("PED-000001");
    await expect(page.getByTestId("order-public-status")).toContainText("Recibido");
    await expect(page.getByTestId("order-payment-status")).toContainText("Pago pendiente");

    // Incidencia 1: Enlace privado de seguimiento visible, copiable y abrible en 360px sin desbordamiento
    await expect(page.getByTestId("order-tracking-link-card")).toBeVisible();
    await expect(page.getByTestId("order-tracking-url")).toContainText(`/c/${slug}/pedido/`);
    await expect(page.getByTestId("order-open-tracking-link-btn")).toHaveAttribute(
      "href",
      new RegExp(`/c/${slug}/pedido/`)
    );
    await page.getByTestId("order-copy-tracking-link-btn").click();
    await expect(page.getByTestId("order-copy-tracking-feedback")).toBeVisible();

    const confirmOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(confirmOverflow).toBeLessThanOrEqual(2);

    // Incidencia 2: Cero errores de hidratación en catálogo, checkout y confirmación
    expect(hydrationErrors).toEqual([]);
  });

  test("TC-HU16-02: Recálculo y validación forzada en servidor de precios y existencias", async ({
    request,
  }) => {
    const ts = Date.now();
    const { slug, product } = await createOrderTenant({
      ts,
      suffix: "02",
      companyName: "Tienda Seguridad 02",
    });

    // Enviar precios falsificados en payload (el servidor debe ignorarlos y usar 15.00 * 2 = 30.00)
    const okRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.2.1" },
      data: {
        customerName: "Pedro Manipulador",
        customerPhone: "+57 301 222 0202",
        customerEmail: `pedro_${ts}@test.com`,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        total: 0.01,
        subtotal: 0.01,
        items: [{ productId: product.id, quantity: 2, unitPrice: 0.01 }],
      },
    });
    expect(okRes.status()).toBe(201);
    const okJson = await okRes.json();
    expect(okJson.order.total).toBe(30);
    expect(okJson.order.items[0].unitPrice).toBe(15);

    // Solicitar cantidad superior al stock disponible (stock = 10, pide 12 -> 409)
    const stockRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.2.2" },
      data: {
        customerName: "Pedro Exceso",
        customerPhone: "+57 301 222 0203",
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 12 }],
      },
    });
    expect(stockRes.status()).toBe(409);
    const stockJson = await stockRes.json();
    expect(stockJson.code).toBe("INSUFFICIENT_STOCK");
  });

  test("TC-HU16-03: Vinculación automática del pedido a cliente nuevo (source=ONLINE) o existente sin duplicar", async ({
    request,
  }) => {
    const ts = Date.now();
    const { company, slug, product } = await createOrderTenant({
      ts,
      suffix: "03",
      companyName: "Tienda Clientes 03",
    });

    const customerEmail = `sofia_online_${ts}@correo.com`;
    const customerPhone = "+57 310 999 0303";

    // Primer pedido -> crea cliente nuevo con source="ONLINE"
    const res1 = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.3.1" },
      data: {
        customerName: "Sofía Online",
        customerPhone,
        customerEmail,
        deliveryType: "DELIVERY",
        deliveryAddress: "Calle 10 #20-30",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(res1.status()).toBe(201);
    const json1 = await res1.json();

    const order1 = await prisma.onlineOrder.findUnique({ where: { id: json1.orderId } });
    expect(order1?.customerId).toBeTruthy();

    const customer = await prisma.customer.findUnique({ where: { id: order1!.customerId! } });
    expect(customer?.source).toBe("ONLINE");
    expect(customer?.email).toBe(customerEmail);

    // Segundo pedido con mismo correo -> vincula al MISMO cliente sin duplicar
    const res2 = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.3.2" },
      data: {
        customerName: "Sofía Online",
        customerPhone,
        customerEmail,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(res2.status()).toBe(201);
    const json2 = await res2.json();

    const order2 = await prisma.onlineOrder.findUnique({ where: { id: json2.orderId } });
    expect(order2?.customerId).toBe(order1!.customerId);

    const customerCount = await prisma.customer.count({
      where: { companyId: company.id, email: customerEmail },
    });
    expect(customerCount).toBe(1);
  });

  test("TC-HU16-04: Contador de pedidos pendientes en barra lateral y tarjeta de dashboard", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { email, pass, slug, product } = await createOrderTenant({
      ts,
      suffix: "04",
      companyName: "Tienda Contadores 04",
    });

    // Crear 2 pedidos online pendientes
    for (let i = 1; i <= 2; i++) {
      const res = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
        headers: { "x-forwarded-for": `10.16.4.${i}` },
        data: {
          customerName: `Cliente Pendiente ${i}`,
          customerPhone: `+57 300 000 040${i}`,
          deliveryType: "PICKUP",
          privacyAccepted: true,
          paymentMode: "ON_DELIVERY",
          items: [{ productId: product.id, quantity: 1 }],
        },
      });
      expect(res.status()).toBe(201);
    }

    await loginAs(page, email, pass);

    await expect(page.getByTestId("orders-pending-count")).toHaveText("2", { timeout: 15000 });
    await expect(page.getByTestId("kpi-pending-orders")).toBeVisible();
    await expect(page.getByTestId("kpi-pending-orders")).toContainText("2");
  });

  test("TC-HU16-05: Máquina de estados estricta y bloqueo de transiciones inválidas (409)", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { email, pass, slug, product } = await createOrderTenant({
      ts,
      suffix: "05",
      companyName: "Tienda Estados 05",
    });

    const createRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.5.1" },
      data: {
        customerName: "Carlos Estados",
        customerPhone: "+57 300 555 0505",
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId } = await createRes.json();

    await loginAs(page, email, pass);

    // Intentar saltar de RECEIVED a READY -> 409
    const skipReady = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "READY" },
    });
    expect(skipReady.status()).toBe(409);

    // Intentar saltar de RECEIVED a COMPLETED -> 409
    const skipCompleted = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "COMPLETED" },
    });
    expect(skipCompleted.status()).toBe(409);

    // Transiciones válidas secuenciales: RECEIVED -> CONFIRMED -> READY -> COMPLETED
    const toConfirmed = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "CONFIRMED" },
    });
    expect(toConfirmed.status()).toBe(200);

    const toReady = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "READY" },
    });
    expect(toReady.status()).toBe(200);

    const toCompleted = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "COMPLETED" },
    });
    expect(toCompleted.status()).toBe(200);

    // Intentar mutar un pedido ya COMPLETED -> 409
    const cancelAfterDone = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "CANCELLED", cancelReason: "Intento tardío" },
    });
    expect(cancelAfterDone.status()).toBe(409);
  });

  test("TC-HU16-06: Despacho de pedido a Completado genera venta online, descuenta inventario y registra ingreso financiero", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { company, email, pass, slug, product } = await createOrderTenant({
      ts,
      suffix: "06",
      companyName: "Tienda Despacho 06",
    });

    const createRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.6.1" },
      data: {
        customerName: "Elena Despacho",
        customerPhone: "+57 300 666 0606",
        customerEmail: `elena_${ts}@correo.com`,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 3 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId, order } = await createRes.json();

    await loginAs(page, email, pass);
    await page.goto("/app/pedidos");
    await expect(page.getByTestId("orders-table")).toBeVisible();
    await expect(page.getByTestId(`order-row-${order.orderNumber}`)).toBeVisible();

    // Ir al detalle del pedido
    await page.goto(`/app/pedidos/${orderId}`);
    await expect(page.getByTestId("order-detail")).toBeVisible();
    await expect(page.getByTestId("order-status-badge")).toContainText("Recibido");

    // Flujo completo por UI: Confirmar -> Listo -> Completar
    await page.getByTestId("order-confirm-btn").click();
    await expect(page.getByTestId("order-status-badge")).toContainText("Confirmado", {
      timeout: 15000,
    });

    await page.getByTestId("order-ready-btn").click();
    await expect(page.getByTestId("order-status-badge")).toContainText("Listo", {
      timeout: 15000,
    });

    await page.getByTestId("order-complete-btn").click();
    await expect(page.getByTestId("order-status-badge")).toContainText("Completado", {
      timeout: 15000,
    });
    await expect(page.getByTestId("order-sale-link")).toBeVisible();

    // Verificaciones atómicas en BD: venta ONLINE, stock 10 - 3 = 7, ingreso financiero ONLINE_ORDER
    const updatedOrder = await prisma.onlineOrder.findUnique({ where: { id: orderId } });
    expect(updatedOrder?.convertedSaleId).toBeTruthy();

    const sale = await prisma.sale.findUnique({ where: { id: updatedOrder!.convertedSaleId! } });
    expect(sale?.channel).toBe("ONLINE");
    expect(Number(sale?.total)).toBe(45);

    const updatedProduct = await prisma.product.findUnique({ where: { id: product.id } });
    expect(updatedProduct?.currentStock).toBe(7);

    const movement = await prisma.inventoryMovement.findFirst({
      where: { companyId: company.id, productId: product.id, type: "SALE" },
    });
    expect(movement?.quantity).toBe(-3);

    const financeTx = await prisma.financialTransaction.findFirst({
      where: { companyId: company.id, saleId: sale!.id, origin: "ONLINE_ORDER" },
    });
    expect(financeTx).toBeTruthy();
    expect(Number(financeTx?.amount)).toBe(45);
  });

  test("TC-HU16-07: Consulta de estado por cliente mediante enlace privado de seguimiento y rechazo de token inválido (404)", async ({
    page,
    request,
    browser,
  }) => {
    const ts = Date.now();
    const { email, pass, slug, product } = await createOrderTenant({
      ts,
      suffix: "07",
      companyName: "Tienda Tracking 07",
    });
    const otherTenant = await createOrderTenant({
      ts,
      suffix: "07b",
      companyName: "Tienda Ajena 07B",
    });

    const createRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.7.1" },
      data: {
        customerName: "Andrés Seguimiento",
        customerPhone: "+57 300 777 0707",
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId, order, publicTrackingUrl } = await createRes.json();
    expect(publicTrackingUrl).toContain(`/c/${slug}/pedido/${order.trackingToken}`);

    // Token inválido o de otra empresa en API pública -> 404
    const badRes = await request.get(`/api/v1/public/orders/token-inexistente-999999`);
    expect(badRes.status()).toBe(404);

    const crossSlugRes = await request.get(
      `/api/v1/public/orders/${order.trackingToken}?slug=${otherTenant.slug}`
    );
    expect(crossSlugRes.status()).toBe(404);

    // Cliente completamente anónimo (contexto limpio sin cookies) abre el seguimiento inicial
    const anonCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const anonPage = await anonCtx.newPage();
    await anonPage.goto(`/c/${slug}/pedido/${order.trackingToken}`);
    await expect(anonPage.getByTestId("order-confirmation")).toBeVisible();
    await expect(anonPage.getByTestId("order-public-number")).toHaveText(order.orderNumber);
    await expect(anonPage.getByTestId("order-public-status")).toContainText("Recibido");
    await expect(anonPage.getByTestId("order-tracking-url")).toContainText(
      `/c/${slug}/pedido/${order.trackingToken}`
    );

    // Owner confirma el pedido desde el panel interno
    await loginAs(page, email, pass);
    const patchRes = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "CONFIRMED" },
    });
    expect(patchRes.status()).toBe(200);

    // Cliente anónimo actualiza el estado sin autenticarse -> ve "Confirmado"
    await anonPage.getByTestId("order-refresh-status-btn").click();
    await expect(anonPage.getByTestId("order-public-status")).toContainText("Confirmado", {
      timeout: 15000,
    });

    // Intentar abrir el mismo token bajo el slug de otra empresa -> Pedido no encontrado (aislamiento)
    await anonPage.goto(`/c/${otherTenant.slug}/pedido/${order.trackingToken}`);
    await expect(anonPage.getByText("Pedido no encontrado")).toBeVisible();
    await anonCtx.close();
  });

  test("TC-HU16-08: Protección anti-abuso en checkout público (máx. 5 pedidos/minuto por IP -> 429)", async ({
    request,
  }) => {
    const ts = Date.now();
    const { slug, product } = await createOrderTenant({
      ts,
      suffix: "08",
      companyName: "Tienda RateLimit 08",
    });

    const dedicatedIp = `10.99.88.${(ts % 200) + 10}`;

    for (let i = 1; i <= 5; i++) {
      const res = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
        headers: { "x-forwarded-for": dedicatedIp },
        data: {
          customerName: `Cliente RL ${i}`,
          customerPhone: `+57 300 888 080${i}`,
          deliveryType: "PICKUP",
          privacyAccepted: true,
          paymentMode: "ON_DELIVERY",
          items: [{ productId: product.id, quantity: 1 }],
        },
      });
      expect(res.status()).toBe(201);
    }

    // 6.º intento desde la misma IP dentro de 1 minuto -> 429 Too Many Requests
    const blockedRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": dedicatedIp },
      data: {
        customerName: "Cliente RL 6 Bloqueado",
        customerPhone: "+57 300 888 0806",
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(blockedRes.status()).toBe(429);
    expect(blockedRes.headers()["retry-after"]).toBeTruthy();
  });

  test("TC-HU16-09: Almacén en solo lectura (403 en mutaciones) y aislamiento multiempresa estricto (404)", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const tenantA = await createOrderTenant({
      ts,
      suffix: "09A",
      companyName: "Empresa Pedidos A",
    });
    const tenantB = await createOrderTenant({
      ts,
      suffix: "09B",
      companyName: "Empresa Pedidos B",
    });

    const warehousePass = "Pass123!Wh09";
    const { email: warehouseEmail } = await createUserWithMembership({
      email: `wh_o09_${ts}@test360.com`,
      name: "Almacén Lectura",
      password: warehousePass,
      companyId: tenantA.company.id,
      role: "WAREHOUSE",
    });

    const createRes = await request.post(`/api/v1/public/catalog/${tenantA.slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.9.1" },
      data: {
        customerName: "Cliente Aislado A",
        customerPhone: "+57 300 999 0909",
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: tenantA.product.id, quantity: 1 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId, order } = await createRes.json();

    // 1. Almacén puede ver pedidos (200) y el detalle sin botones de acción, pero PATCH devuelve 403
    await loginAs(page, warehouseEmail, warehousePass);
    const listRes = await page.request.get("/api/v1/orders");
    expect(listRes.status()).toBe(200);

    const mutateRes = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "CONFIRMED" },
    });
    expect(mutateRes.status()).toBe(403);

    await page.goto(`/app/pedidos/${orderId}`);
    await expect(page.getByTestId("order-detail")).toBeVisible();
    await expect(page.getByTestId("order-confirm-btn")).toHaveCount(0);
    await expect(page.getByTestId("order-cancel-btn")).toHaveCount(0);

    // 2. Empresa B intentando consultar o mutar pedido de Empresa A -> 404
    await page.context().clearCookies();
    await loginAs(page, tenantB.email, tenantB.pass);

    const foreignGet = await page.request.get(`/api/v1/orders/${orderId}`);
    expect(foreignGet.status()).toBe(404);

    const foreignPatch = await page.request.patch(`/api/v1/orders/${orderId}`, {
      data: { status: "CONFIRMED" },
    });
    expect(foreignPatch.status()).toBe(404);

    const listB = await page.request.get("/api/v1/orders");
    expect(listB.status()).toBe(200);
    const listBJson = await listB.json();
    expect(
      listBJson.orders.some((o: { orderNumber: string }) => o.orderNumber === order.orderNumber)
    ).toBe(false);
  });

  test("TC-HU16-10: Bloqueo ante stock insuficiente en pedido pagado (409) y transición a REFUND_REQUIRED al cancelar", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { company, email, pass, slug, product } = await createOrderTenant({
      ts,
      suffix: "10",
      companyName: "Tienda Rotura Stock 10",
    });

    // Fijar stock inicial en 5 y crear pedido online por 3 unidades con pago ONLINE
    await prisma.product.update({ where: { id: product.id }, data: { currentStock: 5 } });

    const createRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.10.1" },
      data: {
        customerName: "Marta Pagada",
        customerPhone: "+57 300 101 1010",
        customerEmail: `marta_${ts}@correo.com`,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ONLINE",
        items: [{ productId: product.id, quantity: 3 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const { orderId, order, paymentSession } = await createRes.json();

    // Confirmar pago mediante verify-payment simulado -> pedido queda PAID
    const payRes = await request.post(
      `/api/v1/public/orders/${order.trackingToken}/verify-payment`,
      {
        data: { sessionId: paymentSession.sessionId, simulatedOutcome: "success" },
      }
    );
    expect(payRes.status()).toBe(200);
    const payJson = await payRes.json();
    expect(payJson.order.paymentStatus).toBe("PAID");

    // Avanzar a CONFIRMED y READY
    await loginAs(page, email, pass);
    expect(
      (await page.request.patch(`/api/v1/orders/${orderId}`, { data: { status: "CONFIRMED" } }))
        .status()
    ).toBe(200);
    expect(
      (await page.request.patch(`/api/v1/orders/${orderId}`, { data: { status: "READY" } }))
        .status()
    ).toBe(200);

    // Simular rotura de stock concurrente (venta física en mostrador dejó solo 1 unidad)
    await prisma.product.update({ where: { id: product.id }, data: { currentStock: 1 } });

    // En la UI intentar Completar -> debe rechazar (409), mostrar order-stock-error y NO crear venta
    await page.goto(`/app/pedidos/${orderId}`);
    await expect(page.getByTestId("order-detail")).toBeVisible();
    await expect(page.getByTestId("order-payment-status")).toContainText("Pagado");

    await page.getByTestId("order-complete-btn").click();
    await expect(page.getByTestId("order-stock-error")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("order-status-badge")).toContainText("Listo");

    const salesCount = await prisma.sale.count({ where: { companyId: company.id } });
    expect(salesCount).toBe(0);

    // Cancelar el pedido pagado -> transiciona pago a REFUND_REQUIRED y muestra aviso destacado
    await page.getByTestId("order-cancel-btn").click();
    await page.getByTestId("order-cancel-reason-input").fill("Rotura de stock por venta en caja");
    await page.getByTestId("order-cancel-confirm-btn").click();

    await expect(page.getByTestId("order-status-badge")).toContainText("Cancelado", {
      timeout: 15000,
    });
    await expect(page.getByTestId("order-payment-status")).toContainText("Reembolso requerido");
    await expect(page.getByTestId("order-refund-required-notice")).toBeVisible();

    const finalOrder = await prisma.onlineOrder.findUnique({ where: { id: orderId } });
    expect(finalOrder?.status).toBe("CANCELLED");
    expect(finalOrder?.paymentStatus).toBe("REFUND_REQUIRED");
  });

  test("TC-HU16-11: Catálogo público, carrito persistente en localStorage y seguimiento sin errores de hidratación en móvil con distinto locale y zona horaria", async ({
    browser,
    request,
  }) => {
    const ts = Date.now();
    const { slug, product } = await createOrderTenant({
      ts,
      suffix: "11",
      companyName: "Café Hidratación 11",
    });

    // Crear un pedido para validar también la hidratación en la pantalla de seguimiento
    const orderRes = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.11.1" },
      data: {
        customerName: "Cliente Hidratación",
        customerPhone: "+57 310 111 2233",
        customerEmail: `hidra_${ts}@correo.com`,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ONLINE",
        items: [{ productId: product.id, quantity: 2 }],
      },
    });
    expect(orderRes.status()).toBe(201);
    const { order, paymentSession } = await orderRes.json();

    // Contexto móvil 360px con locale/zona horaria distinta al servidor
    const mobileCtx = await browser.newContext({
      viewport: { width: 360, height: 800 },
      locale: "en-US",
      timezoneId: "Europe/Madrid",
      isMobile: true,
      hasTouch: true,
    });
    const mobilePage = await mobileCtx.newPage();

    const hydrationErrors: string[] = [];
    mobilePage.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (/hydrat|didn't match|did not match|Minified React error/i.test(text)) {
          hydrationErrors.push(text);
        }
      }
    });
    mobilePage.on("pageerror", (err) => {
      hydrationErrors.push(err.message);
    });

    // 1. Carga inicial del catálogo público con carrito vacío
    await mobilePage.goto(`/c/${slug}`, { waitUntil: "networkidle" });
    await expect(mobilePage.getByTestId(`public-product-card-${product.sku}`)).toBeVisible();

    // 2. Añadir producto para persistir en localStorage y recargar la página completa
    await mobilePage.getByTestId(`public-product-add-${product.sku}`).click();
    await expect(mobilePage.getByTestId("public-cart-count")).toHaveText("1");

    await mobilePage.reload({ waitUntil: "networkidle" });
    await expect(mobilePage.getByTestId("public-cart-count")).toHaveText("1");

    // 3. Cargar pasarela simulada móvil
    await mobilePage.goto(
      `/c/${slug}/pago-simulado/${order.trackingToken}?session_id=${encodeURIComponent(
        paymentSession.sessionId
      )}`,
      { waitUntil: "networkidle" }
    );
    await expect(mobilePage.getByTestId("payment-simulated-page")).toBeVisible();

    // 4. Cargar pantalla de seguimiento con enlace privado
    await mobilePage.goto(`/c/${slug}/pedido/${order.trackingToken}`, {
      waitUntil: "networkidle",
    });
    await expect(mobilePage.getByTestId("order-confirmation")).toBeVisible();
    await expect(mobilePage.getByTestId("order-tracking-link-card")).toBeVisible();

    expect(hydrationErrors).toEqual([]);
    await mobileCtx.close();
  });

  test("TC-HU16-12: Dos clientes diferentes con el mismo teléfono no confunden identidad ni contaminan ventas ni historial comercial", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { company, email, pass, slug, product } = await createOrderTenant({
      ts,
      suffix: "12",
      companyName: "Tienda Teléfono Compartido 12",
    });

    const sharedPhone = "+525500000000";

    // 1. Cliente A (Valentina) realiza pedido PED-000001 con teléfono compartido
    const resVal = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.12.1" },
      data: {
        customerName: "Valentina Rodríguez",
        customerPhone: sharedPhone,
        customerEmail: `valentina_${ts}@example.com`,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(resVal.status()).toBe(201);
    const valJson = await resVal.json();

    // 2. Cliente B (Rubén) realiza pedido PED-000002 con el MISMO teléfono y distinto correo/nombre
    const resRub = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.12.2" },
      data: {
        customerName: "Rubén Rodríguez",
        customerPhone: sharedPhone,
        customerEmail: `ruben_${ts}@example.com`,
        deliveryType: "DELIVERY",
        deliveryAddress: "Av. Reforma 123",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 2 }],
      },
    });
    expect(resRub.status()).toBe(201);
    const rubJson = await resRub.json();

    // 3. Cliente C (Camila, sin correo) con el MISMO teléfono -> debe crear cliente distinto, y repetir pedido como Camila reutiliza el suyo
    const resCam1 = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.12.3" },
      data: {
        customerName: "Camila Rodríguez",
        customerPhone: sharedPhone,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(resCam1.status()).toBe(201);
    const cam1Json = await resCam1.json();

    const resCam2 = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.12.4" },
      data: {
        customerName: "Camila Rodriguez",
        customerPhone: sharedPhone,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(resCam2.status()).toBe(201);
    const cam2Json = await resCam2.json();

    const [ordVal, ordRub, ordCam1, ordCam2] = await Promise.all([
      prisma.onlineOrder.findUnique({ where: { id: valJson.orderId } }),
      prisma.onlineOrder.findUnique({ where: { id: rubJson.orderId } }),
      prisma.onlineOrder.findUnique({ where: { id: cam1Json.orderId } }),
      prisma.onlineOrder.findUnique({ where: { id: cam2Json.orderId } }),
    ]);

    expect(ordVal?.customerId).toBeTruthy();
    expect(ordRub?.customerId).toBeTruthy();
    expect(ordCam1?.customerId).toBeTruthy();

    // Tres identidades distintas a pesar del teléfono compartido
    expect(ordRub!.customerId).not.toBe(ordVal!.customerId);
    expect(ordCam1!.customerId).not.toBe(ordVal!.customerId);
    expect(ordCam1!.customerId).not.toBe(ordRub!.customerId);
    // Camila repitiendo con mismo nombre (sin tilde) y teléfono sí vincula a su mismo cliente
    expect(ordCam2!.customerId).toBe(ordCam1!.customerId);

    const customersWithPhone = await prisma.customer.count({
      where: { companyId: company.id, phone: sharedPhone },
    });
    expect(customersWithPhone).toBe(3);

    // 4. Completar el pedido de Rubén y verificar que la venta generada pertenece EXCLUSIVAMENTE a Rubén
    await loginAs(page, email, pass);
    expect(
      (await page.request.patch(`/api/v1/orders/${rubJson.orderId}`, { data: { status: "CONFIRMED" } }))
        .status()
    ).toBe(200);
    expect(
      (await page.request.patch(`/api/v1/orders/${rubJson.orderId}`, { data: { status: "READY" } }))
        .status()
    ).toBe(200);
    const completeRes = await page.request.patch(`/api/v1/orders/${rubJson.orderId}`, {
      data: { status: "COMPLETED" },
    });
    expect(completeRes.status()).toBe(200);
    const completeJson = await completeRes.json();
    expect(completeJson.sale?.id).toBeTruthy();

    const generatedSale = await prisma.sale.findUnique({
      where: { id: completeJson.sale.id },
      include: { customer: true },
    });
    expect(generatedSale?.customerId).toBe(ordRub!.customerId);
    expect(generatedSale?.customer?.name).toBe("Rubén Rodríguez");

    // 5. Verificar métricas e historial comercial en API de ficha de cliente para Rubén y Valentina
    const rubProfileRes = await page.request.get(`/api/v1/customers/${ordRub!.customerId}`);
    expect(rubProfileRes.status()).toBe(200);
    const rubProfile = await rubProfileRes.json();
    expect(rubProfile.customer.name).toBe("Rubén Rodríguez");
    expect(rubProfile.metrics.purchaseCount).toBe(1);
    expect(rubProfile.metrics.totalSpent).toBe(30);
    expect(rubProfile.history.sales).toHaveLength(1);
    expect(rubProfile.history.orders).toHaveLength(1);
    expect(rubProfile.history.orders[0].orderNumber).toBe(rubJson.order.orderNumber);

    const valProfileRes = await page.request.get(`/api/v1/customers/${ordVal!.customerId}`);
    expect(valProfileRes.status()).toBe(200);
    const valProfile = await valProfileRes.json();
    expect(valProfile.customer.name).toBe("Valentina Rodríguez");
    expect(valProfile.metrics.purchaseCount).toBe(0);
    expect(valProfile.metrics.totalSpent).toBe(0);
    expect(valProfile.history.sales).toHaveLength(0);
    expect(valProfile.history.orders).toHaveLength(1);
    expect(valProfile.history.orders[0].orderNumber).toBe(valJson.order.orderNumber);
  });

  test("TC-HU16-13: Regresión conjunta móvil 360px — enlace privado persistente, cero errores de hidratación y clientes distintos con mismo teléfono", async ({
    page,
    browser,
    request,
  }) => {
    const ts = Date.now();
    const { email, pass, slug, product } = await createOrderTenant({
      ts,
      suffix: "13",
      companyName: "Tienda Conjunta 13",
    });

    const sharedPhone = "+525599887766";

    // 1. Cliente A (Valentina) crea un pedido previo con el teléfono compartido
    const resVal = await request.post(`/api/v1/public/catalog/${slug}/orders`, {
      headers: { "x-forwarded-for": "10.16.13.1" },
      data: {
        customerName: "Valentina Rodríguez",
        customerPhone: sharedPhone,
        customerEmail: `val_13_${ts}@example.com`,
        deliveryType: "PICKUP",
        privacyAccepted: true,
        paymentMode: "ON_DELIVERY",
        items: [{ productId: product.id, quantity: 1 }],
      },
    });
    expect(resVal.status()).toBe(201);
    const valJson = await resVal.json();

    // 2. Cliente B (Rubén) realiza el flujo completo en móvil 360px con locale/zona distinta y MISMO teléfono
    const mobileCtx = await browser.newContext({
      viewport: { width: 360, height: 800 },
      locale: "en-US",
      timezoneId: "Europe/Madrid",
      isMobile: true,
      hasTouch: true,
    });
    const mobilePage = await mobileCtx.newPage();

    const hydrationErrors: string[] = [];
    mobilePage.on("console", (msg) => {
      if (msg.type() === "error" && /hydrat|didn't match|did not match|Minified React error/i.test(msg.text())) {
        hydrationErrors.push(msg.text());
      }
    });
    mobilePage.on("pageerror", (err) => {
      hydrationErrors.push(err.message);
    });

    await mobilePage.goto(`/c/${slug}`, { waitUntil: "networkidle" });
    await mobilePage.getByTestId(`public-product-add-${product.sku}`).click();
    await mobilePage.getByTestId(`public-product-add-${product.sku}`).click();
    await expect(mobilePage.getByTestId("public-cart-count")).toHaveText("2");

    // Recargar para comprobar carrito persistente sin errores de hidratación
    await mobilePage.reload({ waitUntil: "networkidle" });
    await expect(mobilePage.getByTestId("public-cart-count")).toHaveText("2");

    await mobilePage.getByTestId("public-cart-fab").click();
    await mobilePage.getByTestId("public-cart-checkout-btn").click();
    await mobilePage.getByTestId("checkout-name-input").fill("Rubén Rodríguez");
    await mobilePage.getByTestId("checkout-phone-input").fill(sharedPhone);
    await mobilePage.getByTestId("checkout-email-input").fill(`ruben_13_${ts}@example.com`);
    await mobilePage.getByTestId("checkout-delivery-select").selectOption("PICKUP");
    await mobilePage.getByTestId("checkout-payment-on-delivery").click();
    await mobilePage.getByTestId("checkout-privacy-checkbox").check({ force: true });
    await mobilePage.getByTestId("checkout-submit-btn").click();

    // 3. Pantalla de confirmación muestra enlace privado visible, copiable y abrible sin desbordamiento
    await expect(mobilePage).toHaveURL(new RegExp(`/c/${slug}/pedido/`), { timeout: 30000 });
    await expect(mobilePage.getByTestId("order-confirmation")).toBeVisible();
    await expect(mobilePage.getByTestId("order-public-number")).toHaveText("PED-000002");
    await expect(mobilePage.getByTestId("order-tracking-link-card")).toBeVisible();
    await expect(mobilePage.getByTestId("order-tracking-url")).toContainText(`/c/${slug}/pedido/`);
    await expect(mobilePage.getByTestId("order-open-tracking-link-btn")).toBeVisible();
    await mobilePage.getByTestId("order-copy-tracking-link-btn").click();
    await expect(mobilePage.getByTestId("order-copy-tracking-feedback")).toBeVisible();

    const overflowConfirm = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflowConfirm).toBeLessThanOrEqual(2);

    // 4. Al volver al catálogo (o ante recarga), el banner persistente conserva el enlace privado sin errores de hidratación
    await mobilePage.goto(`/c/${slug}`, { waitUntil: "networkidle" });
    await expect(mobilePage.getByTestId("public-last-order-banner")).toBeVisible();
    await expect(mobilePage.getByTestId("public-last-order-url")).toContainText(`/c/${slug}/pedido/`);
    await mobilePage.getByTestId("public-last-order-copy-btn").click();
    await mobilePage.getByTestId("public-last-order-open-btn").click();
    await expect(mobilePage).toHaveURL(new RegExp(`/c/${slug}/pedido/`), { timeout: 20000 });

    // 5. El propietario completa el pedido de Rubén -> el móvil ve "Completado" sin autenticarse y la venta queda en Rubén
    const rubOrder = await prisma.onlineOrder.findFirst({
      where: { company: { slug }, orderNumber: "PED-000002" },
    });
    const valOrder = await prisma.onlineOrder.findUnique({ where: { id: valJson.orderId } });
    expect(rubOrder?.customerId).toBeTruthy();
    expect(rubOrder!.customerId).not.toBe(valOrder!.customerId);

    await loginAs(page, email, pass);
    expect(
      (await page.request.patch(`/api/v1/orders/${rubOrder!.id}`, { data: { status: "CONFIRMED" } }))
        .status()
    ).toBe(200);
    expect(
      (await page.request.patch(`/api/v1/orders/${rubOrder!.id}`, { data: { status: "READY" } }))
        .status()
    ).toBe(200);
    const doneRes = await page.request.patch(`/api/v1/orders/${rubOrder!.id}`, {
      data: { status: "COMPLETED" },
    });
    expect(doneRes.status()).toBe(200);
    const doneJson = await doneRes.json();

    // Cliente anónimo actualiza estado en su móvil sin iniciar sesión
    await mobilePage.getByTestId("order-refresh-status-btn").click();
    await expect(mobilePage.getByTestId("order-public-status")).toContainText("Completado", {
      timeout: 15000,
    });

    // Verificar venta e historial comercial separados entre Rubén y Valentina
    const sale = await prisma.sale.findUnique({ where: { id: doneJson.sale.id } });
    expect(sale?.customerId).toBe(rubOrder!.customerId);

    const rubProf = await (await page.request.get(`/api/v1/customers/${rubOrder!.customerId}`)).json();
    const valProf = await (await page.request.get(`/api/v1/customers/${valOrder!.customerId}`)).json();
    expect(rubProf.metrics.purchaseCount).toBe(1);
    expect(rubProf.metrics.totalSpent).toBe(30);
    expect(valProf.metrics.purchaseCount).toBe(0);
    expect(valProf.metrics.totalSpent).toBe(0);

    expect(hydrationErrors).toEqual([]);
    await mobileCtx.close();
  });
});
