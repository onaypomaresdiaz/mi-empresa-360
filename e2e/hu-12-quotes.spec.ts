import { test, expect } from "@playwright/test";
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

async function createQuoteTenant(opts: {
  email: string;
  name: string;
  password: string;
  companyName: string;
  slug: string;
  role?: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE";
}) {
  const company = await prisma.company.create({
    data: {
      name: opts.companyName,
      slug: opts.slug,
      maxSellerDiscount: 15,
      quoteValidityDays: 15,
      ticketFooter: "Gracias por confiar en nosotros",
    },
  });

  await prisma.financialCategory.create({
    data: {
      companyId: company.id,
      name: "Ventas",
      type: "INCOME",
      nature: "OPERATING",
      isSystem: true,
    },
  });

  const { user, email } = await createUserWithMembership({
    email: opts.email,
    name: opts.name,
    password: opts.password,
    companyId: company.id,
    role: opts.role ?? "OWNER",
  });

  return { user, company, email };
}

test.describe("HU-12: Cotizaciones PDF y conversión en venta", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  test("TC-HU12-01: Elaboración y guardado de cotización en borrador con cálculo en servidor", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Quote01";
    const { company, email } = await createQuoteTenant({
      email: `owner_q01_${ts}@test360.com`,
      name: "Owner Q01",
      password: pass,
      companyName: "Empresa Cotización 01",
      slug: `quote-01-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Hotel Mirador Q01",
        email: `hotel_q01_${ts}@cliente.com`,
        phone: "+57 310 111 2233",
      },
    });

    const sku1 = `Q01A-${ts}`;
    const sku2 = `Q01B-${ts}`;
    const p1 = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Espresso 1kg",
        sku: sku1,
        price: 100,
        cost: 50,
        trackStock: true,
        currentStock: 20,
      },
    });
    const p2 = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "SERVICE",
        name: "Capacitación Barista",
        sku: sku2,
        price: 50,
        cost: 0,
        trackStock: false,
        currentStock: 0,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/cotizaciones");
    await expect(page.getByTestId("quotes-table")).toBeVisible();
    await page.getByTestId("quotes-new-btn").click();

    await page.getByTestId("quote-customer-select").selectOption(customer.id);
    await page.getByTestId("quote-add-item-select").selectOption(p1.id);
    await page.getByTestId("quote-add-item-select").selectOption(p2.id);

    await expect(page.getByTestId(`quote-line-${sku1}`)).toBeVisible();
    await expect(page.getByTestId(`quote-line-${sku2}`)).toBeVisible();

    // Aplicar 10% descuento a p1 ($100 -> $90) + p2 ($50) = $140.00
    await page.getByTestId(`quote-line-discount-${sku1}`).fill("10");
    await page.getByTestId("quote-notes-input").fill("Entrega incluida en zona metropolitana.");
    await expect(page.getByTestId("quote-total")).toContainText("140,00");

    await page.getByTestId("quote-save-btn").click();

    await expect(page).toHaveURL(/.*\/app\/cotizaciones\/.+/, { timeout: 40000 });
    await expect(page.getByTestId("quote-number")).toHaveText("COT-000001");
    await expect(page.getByTestId("quote-status-badge")).toContainText("Borrador");
    await expect(page.getByTestId("quote-total")).toContainText("140,00");
  });

  test("TC-HU12-02: Emisión y descarga de PDF de cotización con membrete corporativo", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Quote02";
    const { company, email } = await createQuoteTenant({
      email: `owner_q02_${ts}@test360.com`,
      name: "Owner Q02",
      password: pass,
      companyName: "Empresa PDF Q02",
      slug: `quote-02-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Restaurante Aurora Q02",
        email: `aurora_q02_${ts}@cliente.com`,
      },
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Bolsa Grano Origen 500g",
        sku: `Q02-${ts}`,
        price: 35,
        cost: 15,
        trackStock: true,
        currentStock: 10,
      },
    });

    const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctx.request.post("/api/v1/auth/login", { data: { email, password: pass } });

    const createRes = await ctx.request.post("/api/v1/quotes", {
      data: {
        customerId: customer.id,
        notes: "Válida para pedidos mayoristas",
        items: [{ productId: prod.id, quantity: 3, discountType: "PERCENT", discountValue: 5 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const quote = (await createRes.json()).quote;

    const pdfRes = await ctx.request.get(`/api/v1/quotes/${quote.id}/pdf`);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    expect(pdfRes.headers()["content-disposition"]).toContain(
      `filename="cotizacion-${quote.quoteNumber}.pdf"`
    );

    const body = await pdfRes.body();
    expect(body.length).toBeGreaterThan(1000);
    expect(body.subarray(0, 5).toString("utf8")).toBe("%PDF-");

    await ctx.close();
  });

  test("TC-HU12-03: Máquina de estados de cotización, bloqueo de edición y expiración automática", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Quote03";
    const { company, email } = await createQuoteTenant({
      email: `owner_q03_${ts}@test360.com`,
      name: "Owner Q03",
      password: pass,
      companyName: "Empresa Estados Q03",
      slug: `quote-03-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Oficina Norte Q03",
        email: `norte_q03_${ts}@cliente.com`,
      },
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Cápsulas Espresso Caja x20",
        sku: `Q03-${ts}`,
        price: 20,
        cost: 9,
        trackStock: true,
        currentStock: 15,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Crear cotización 1 -> DRAFT -> SENT -> ACCEPTED
    const q1Res = await page.request.post("/api/v1/quotes", {
      data: {
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 2 }],
      },
    });
    expect(q1Res.status()).toBe(201);
    const q1 = (await q1Res.json()).quote;

    await page.goto(`/app/cotizaciones/${q1.id}`);
    await expect(page.getByTestId("quote-status-badge")).toContainText("Borrador");

    await page.getByTestId("quote-mark-sent-btn").click();
    await expect(page.getByTestId("quote-status-badge")).toContainText("Enviada", { timeout: 25000 });

    // Intentar editar una cotización SENT -> 409
    const editSent = await page.request.patch(`/api/v1/quotes/${q1.id}`, {
      data: { notes: "Intento de edición fuera de borrador" },
    });
    expect(editSent.status()).toBe(409);

    await page.getByTestId("quote-mark-accepted-btn").click();
    await expect(page.getByTestId("quote-status-badge")).toContainText("Aceptada", { timeout: 25000 });

    // Crear cotización 2 con fecha vencida ayer -> muestra Vencida y bloquea conversión (409)
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const q2Res = await page.request.post("/api/v1/quotes", {
      data: {
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 1 }],
      },
    });
    const q2 = (await q2Res.json()).quote;
    await prisma.quote.update({
      where: { id: q2.id },
      data: { status: "ACCEPTED", validUntil: yesterday },
    });

    await page.goto(`/app/cotizaciones/${q2.id}`);
    await expect(page.getByTestId("quote-status-badge")).toContainText("Vencida");
    await expect(page.getByTestId("quote-convert-btn")).toHaveCount(0);

    const convertExpired = await page.request.post(`/api/v1/quotes/${q2.id}/convert`, {
      data: { paymentMethod: "CASH" },
    });
    expect(convertExpired.status()).toBe(409);
  });

  test("TC-HU12-04: Conversión atómica de cotización aceptada en venta transaccional", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Quote04";
    const { company, email } = await createQuoteTenant({
      email: `owner_q04_${ts}@test360.com`,
      name: "Owner Q04",
      password: pass,
      companyName: "Empresa Conversión Q04",
      slug: `quote-04-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Bistró Central Q04",
        email: `bistro_q04_${ts}@cliente.com`,
      },
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Molido Gourmet",
        sku: `Q04-${ts}`,
        price: 25,
        cost: 12,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const qRes = await page.request.post("/api/v1/quotes", {
      data: {
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 4 }],
      },
    });
    const quote = (await qRes.json()).quote;
    await page.request.patch(`/api/v1/quotes/${quote.id}`, { data: { status: "SENT" } });
    await page.request.patch(`/api/v1/quotes/${quote.id}`, { data: { status: "ACCEPTED" } });

    await page.goto(`/app/cotizaciones/${quote.id}`);
    await expect(page.getByTestId("quote-convert-btn")).toBeVisible();
    await page.getByTestId("quote-convert-btn").click();
    await page.getByTestId("quote-convert-payment-method").selectOption("TRANSFER");
    await page.getByTestId("quote-convert-confirm-btn").click();

    await expect(page.getByTestId("quote-status-badge")).toContainText("Convertida", {
      timeout: 15000,
    });
    await expect(page.getByTestId("quote-converted-sale-link")).toBeVisible();

    // Comprobar en DB: venta con channel QUOTE, stock 10 -> 6, movimiento SALE, FinancialTransaction INCOME
    const dbQuote = await prisma.quote.findUnique({ where: { id: quote.id } });
    expect(dbQuote?.status).toBe("CONVERTED");
    expect(dbQuote?.convertedSaleId).toBeTruthy();

    const dbSale = await prisma.sale.findUnique({
      where: { id: dbQuote!.convertedSaleId! },
      include: { payments: true },
    });
    expect(dbSale?.channel).toBe("QUOTE");
    expect(Number(dbSale?.total)).toBe(100);
    expect(dbSale?.payments[0]?.method).toBe("TRANSFER");

    const updatedProd = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(updatedProd?.currentStock).toBe(6);

    const invMove = await prisma.inventoryMovement.findFirst({
      where: { companyId: company.id, productId: prod.id, type: "SALE", referenceId: dbSale!.id },
    });
    expect(invMove?.quantity).toBe(-4);
    expect(invMove?.resultingStock).toBe(6);

    const finTx = await prisma.financialTransaction.findFirst({
      where: { companyId: company.id, saleId: dbSale!.id, origin: "SALE" },
    });
    expect(finTx).not.toBeNull();
    expect(Number(finTx?.amount)).toBe(100);

    // Navegar al detalle de la venta desde el enlace directo
    await page.getByTestId("quote-converted-sale-link").click();
    await expect(page.getByTestId("sale-detail")).toBeVisible({ timeout: 20000 });
  });

  test("TC-HU12-05: Prevención de doble conversión concurrente de cotizaciones (201 + 409)", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Quote05";
    const { company, email } = await createQuoteTenant({
      email: `owner_q05_${ts}@test360.com`,
      name: "Owner Q05",
      password: pass,
      companyName: "Empresa Concurrencia Q05",
      slug: `quote-05-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Cliente Concurrencia Q05",
        email: `conc_q05_${ts}@cliente.com`,
      },
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Saco Café 5kg",
        sku: `Q05-${ts}`,
        price: 80,
        cost: 40,
        trackStock: true,
        currentStock: 10,
      },
    });

    const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctx.request.post("/api/v1/auth/login", { data: { email, password: pass } });

    const qRes = await ctx.request.post("/api/v1/quotes", {
      data: {
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 3 }],
      },
    });
    const quote = (await qRes.json()).quote;
    await ctx.request.patch(`/api/v1/quotes/${quote.id}`, { data: { status: "SENT" } });
    await ctx.request.patch(`/api/v1/quotes/${quote.id}`, { data: { status: "ACCEPTED" } });

    const [r1, r2] = await Promise.all([
      ctx.request.post(`/api/v1/quotes/${quote.id}/convert`, {
        data: { paymentMethod: "CARD" },
      }),
      ctx.request.post(`/api/v1/quotes/${quote.id}/convert`, {
        data: { paymentMethod: "CARD" },
      }),
    ]);

    const statuses = [r1.status(), r2.status()].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const salesCount = await prisma.sale.count({ where: { companyId: company.id } });
    expect(salesCount).toBe(1);

    const freshProd = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(freshProd?.currentStock).toBe(7);

    await ctx.close();
  });

  test("TC-HU12-06: Bloqueo de conversión ante falta de existencias dejando la cotización intacta", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Quote06";
    const { company, email } = await createQuoteTenant({
      email: `owner_q06_${ts}@test360.com`,
      name: "Owner Q06",
      password: pass,
      companyName: "Empresa Stock Q06",
      slug: `quote-06-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Cliente Stock Q06",
        email: `stock_q06_${ts}@cliente.com`,
      },
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Cafetera Italiana Pro",
        sku: `Q06-${ts}`,
        price: 65,
        cost: 30,
        trackStock: true,
        currentStock: 2,
      },
    });

    const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctx.request.post("/api/v1/auth/login", { data: { email, password: pass } });

    const qRes = await ctx.request.post("/api/v1/quotes", {
      data: {
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 5 }],
      },
    });
    const quote = (await qRes.json()).quote;
    await ctx.request.patch(`/api/v1/quotes/${quote.id}`, { data: { status: "SENT" } });
    await ctx.request.patch(`/api/v1/quotes/${quote.id}`, { data: { status: "ACCEPTED" } });

    const convRes = await ctx.request.post(`/api/v1/quotes/${quote.id}/convert`, {
      data: { paymentMethod: "CASH" },
    });
    expect(convRes.status()).toBe(409);
    const errBody = await convRes.json();
    expect(errBody.error).toContain("Cafetera Italiana Pro");
    expect(errBody.error).toContain("2");

    // Cotización intacta en ACCEPTED, stock sigue en 2, 0 ventas creadas
    const dbQuote = await prisma.quote.findUnique({ where: { id: quote.id } });
    expect(dbQuote?.status).toBe("ACCEPTED");
    expect(dbQuote?.convertedSaleId).toBeNull();

    const dbProd = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(dbProd?.currentStock).toBe(2);

    const salesCount = await prisma.sale.count({ where: { companyId: company.id } });
    expect(salesCount).toBe(0);

    await ctx.close();
  });

  test("TC-HU12-07: Cotizaciones visibles en ficha del cliente, bloqueo Almacén (403) y aislamiento multiempresa (404)", async ({
    page,
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Quote07";
    const { company: compA, email: ownerA } = await createQuoteTenant({
      email: `owner_q07a_${ts}@test360.com`,
      name: "Owner Q07 A",
      password: pass,
      companyName: "Empresa Q07 A",
      slug: `quote-07a-${ts}`,
    });

    const { email: warehouseA } = await createUserWithMembership({
      email: `warehouse_q07a_${ts}@test360.com`,
      name: "Almacen Q07 A",
      password: pass,
      companyId: compA.id,
      role: "WAREHOUSE",
    });

    const { email: ownerB } = await createQuoteTenant({
      email: `owner_q07b_${ts}@test360.com`,
      name: "Owner Q07 B",
      password: pass,
      companyName: "Empresa Q07 B",
      slug: `quote-07b-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: compA.id,
        name: "Corporativo Delta Q07",
        email: `delta_q07_${ts}@cliente.com`,
      },
    });

    const prod = await prisma.product.create({
      data: {
        companyId: compA.id,
        type: "PRODUCT",
        name: "Pack Degustación Q07",
        sku: `Q07-${ts}`,
        price: 45,
        cost: 20,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(ownerA);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const qRes = await page.request.post("/api/v1/quotes", {
      data: {
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 2 }],
      },
    });
    expect(qRes.status()).toBe(201);
    const quote = (await qRes.json()).quote;

    // Ver en ficha del cliente -> pestaña Cotizaciones
    await page.goto(`/app/clientes/${customer.id}`);
    await page.getByTestId("customer-tab-quotes").click();
    await expect(page.getByTestId(`customer-quote-row-${quote.quoteNumber}`)).toBeVisible();

    // Rol Almacén -> 403 en API y forbidden-page en UI
    const ctxW = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxW.request.post("/api/v1/auth/login", { data: { email: warehouseA, password: pass } });
    const listW = await ctxW.request.get("/api/v1/quotes");
    expect(listW.status()).toBe(403);
    const pageW = await ctxW.newPage();
    await pageW.goto("/app/cotizaciones");
    await expect(pageW.getByTestId("forbidden-page")).toBeVisible();

    // Empresa B intenta consultar/descargar/convertir cotización de Empresa A -> 404
    const ctxB = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxB.request.post("/api/v1/auth/login", { data: { email: ownerB, password: pass } });
    const getForeign = await ctxB.request.get(`/api/v1/quotes/${quote.id}`);
    expect(getForeign.status()).toBe(404);
    const pdfForeign = await ctxB.request.get(`/api/v1/quotes/${quote.id}/pdf`);
    expect(pdfForeign.status()).toBe(404);
    const convForeign = await ctxB.request.post(`/api/v1/quotes/${quote.id}/convert`, {
      data: { paymentMethod: "CASH" },
    });
    expect(convForeign.status()).toBe(404);

    await ctxW.close();
    await ctxB.close();
  });
});
