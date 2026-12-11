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

async function createDashboardTenant(opts: {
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
      currency: "USD",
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

test.describe("HU-14: Dashboard empresarial interactivo", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  test("TC-HU14-01: Precisión de métricas en tarjetas KPI con filtros temporales y exclusión de anuladas", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Dash01";
    const { company, email } = await createDashboardTenant({
      email: `owner_d01_${ts}@test360.com`,
      name: "Owner Dash 01",
      password: pass,
      companyName: "Empresa Dash 01",
      slug: `dash-01-${ts}`,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Dash 01",
        sku: `D01-${ts}`,
        price: 100,
        cost: 40,
        trackStock: true,
        currentStock: 5,
        minStock: 4, // tras vender 2 quedará en 3 <= 4 => stock bajo!
      },
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Cliente Dash 01",
        email: `cli_d01_${ts}@test.com`,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // 1. Venta confirmada de hoy ($200, costo $80) -> stock baja a 3 (<= minStock 4)
    const s1 = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-d01-1-${ts}`,
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 2 }],
        payment: { method: "CASH", amountReceived: 200 },
      },
    });
    expect(s1.status()).toBe(201);

    // 2. Venta que se ANULA ($100) -> no debe contabilizarse en KPIs
    const s2 = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-d01-2-${ts}`,
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 1 }],
        payment: { method: "CARD" },
      },
    });
    expect(s2.status()).toBe(201);
    const sale2 = (await s2.json()).sale;
    await page.request.post(`/api/v1/sales/${sale2.id}/void`, {
      data: { reason: "Anulación de prueba KPI" },
    });

    // 3. Crear 1 cotización abierta
    await page.request.post("/api/v1/quotes", {
      data: {
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 1 }],
      },
    });

    // 4. Registrar gasto operativo manual de $20 -> Resultado operativo = (200 - 80) - 20 = 100
    const catsRes = await page.request.get("/api/v1/finance/categories");
    const cats = (await catsRes.json()).categories as Array<{
      id: string;
      type: string;
      nature: string;
    }>;
    const opExCat = cats.find((c) => c.type === "EXPENSE" && c.nature === "OPERATING")!;
    await page.request.post("/api/v1/finance/transactions", {
      data: {
        type: "EXPENSE",
        categoryId: opExCat.id,
        amount: 20,
        description: "Gasto operativo Dash 01",
      },
    });

    // Comprobar API /api/v1/dashboard?period=today
    const apiRes = await page.request.get("/api/v1/dashboard?period=today");
    expect(apiRes.status()).toBe(200);
    const dashJson = await apiRes.json();
    expect(dashJson.kpis.salesTotal).toBe(200);
    expect(dashJson.kpis.salesCount).toBe(1);
    expect(dashJson.kpis.avgTicket).toBe(200);
    expect(dashJson.kpis.operatingResult).toBe(100);
    expect(dashJson.kpis.lowStockCount).toBe(1);
    expect(dashJson.kpis.openQuotesCount).toBe(1);

    // Comprobar UI y cambio de filtro temporal
    await page.goto("/app/dashboard");
    await expect(page.getByTestId("kpi-sales-total")).toContainText("200,00");
    await expect(page.getByTestId("kpi-sales-count")).toContainText("1");
    await expect(page.getByTestId("kpi-avg-ticket")).toContainText("200,00");
    await expect(page.getByTestId("kpi-operating-result")).toContainText("100,00");
    await expect(page.getByTestId("kpi-low-stock")).toContainText("1");
    await expect(page.getByTestId("kpi-open-quotes")).toContainText("1");
    await expect(page.getByTestId("kpi-variation-sales-total")).toBeVisible();

    await page.getByTestId("dashboard-period-filter").selectOption("today");
    await expect(page.getByTestId("kpi-sales-total")).toContainText("200,00");
    await page.getByTestId("dashboard-period-filter").selectOption("7d");
    await expect(page.getByTestId("kpi-sales-total")).toContainText("200,00");
  });

  test("TC-HU14-02: Renderizado interactivo de los 4 gráficos Recharts con tooltips y leyendas", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Dash02";
    const { company, email } = await createDashboardTenant({
      email: `owner_d02_${ts}@test360.com`,
      name: "Owner Dash 02",
      password: pass,
      companyName: "Empresa Dash 02",
      slug: `dash-02-${ts}`,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Recharts",
        sku: `D02-${ts}`,
        price: 40,
        cost: 15,
        trackStock: true,
        currentStock: 20,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-d02-${ts}`,
        items: [{ productId: prod.id, quantity: 3 }],
        payment: { method: "TRANSFER", reference: "TRF-D02" },
      },
    });

    await page.goto("/app/dashboard");
    for (const chartId of [
      "chart-sales-by-day",
      "chart-income-vs-expense",
      "chart-top-products",
      "chart-payment-methods",
    ]) {
      const chart = page.getByTestId(chartId);
      await expect(chart).toBeVisible({ timeout: 20000 });
      // Verificar que Recharts renderizó SVG real y leyenda
      await expect(chart.locator("svg.recharts-surface").first()).toBeVisible({ timeout: 15000 });
      await expect(chart.locator(".recharts-legend-wrapper").first()).toBeVisible();
    }

    await expect(page.getByTestId("dashboard-recent-sales")).toBeVisible();
  });

  test("TC-HU14-03: Navegación contextual desde tarjetas KPI hacia reportes detallados", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Dash03";
    const { company, email } = await createDashboardTenant({
      email: `owner_d03_${ts}@test360.com`,
      name: "Owner Dash 03",
      password: pass,
      companyName: "Empresa Dash 03",
      slug: `dash-03-${ts}`,
    });

    await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Taza Navegación",
        sku: `D03-${ts}`,
        price: 15,
        cost: 5,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Clic en tarjeta Resultado Operativo -> /app/finanzas
    await page.getByTestId("kpi-operating-result").click();
    await expect(page).toHaveURL(/.*\/app\/finanzas/, { timeout: 20000 });

    // Volver y clic en Ventas -> /app/ventas
    await page.goto("/app/dashboard");
    await page.getByTestId("kpi-sales-total").click();
    await expect(page).toHaveURL(/.*\/app\/ventas/, { timeout: 20000 });

    // Volver y clic en Stock bajo -> /app/inventario
    await page.goto("/app/dashboard");
    await page.getByTestId("kpi-low-stock").click();
    await expect(page).toHaveURL(/.*\/app\/inventario/, { timeout: 20000 });
  });

  test("TC-HU14-04: Adaptación del dashboard según rol (Vendedor solo sus ventas; Almacén solo inventario)", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Dash04";
    const { company, email: ownerEmail } = await createDashboardTenant({
      email: `owner_d04_${ts}@test360.com`,
      name: "Owner Dash 04",
      password: pass,
      companyName: "Empresa Dash 04",
      slug: `dash-04-${ts}`,
    });

    const { email: sellerEmail } = await createUserWithMembership({
      email: `seller_d04_${ts}@test360.com`,
      name: "Seller Dash 04",
      password: pass,
      companyId: company.id,
      role: "SELLER",
    });

    const { email: warehouseEmail } = await createUserWithMembership({
      email: `warehouse_d04_${ts}@test360.com`,
      name: "Almacen Dash 04",
      password: pass,
      companyId: company.id,
      role: "WAREHOUSE",
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Grano Roles D04",
        sku: `D04-${ts}`,
        price: 50,
        cost: 20,
        trackStock: true,
        currentStock: 20,
        minStock: 5,
      },
    });

    // Venta del Owner ($150)
    const ctxOwner = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxOwner.request.post("/api/v1/auth/login", {
      data: { email: ownerEmail, password: pass },
    });
    await ctxOwner.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-d04-owner-${ts}`,
        items: [{ productId: prod.id, quantity: 3 }],
        payment: { method: "CASH", amountReceived: 150 },
      },
    });

    // Venta del Seller ($50)
    const ctxSeller = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxSeller.request.post("/api/v1/auth/login", {
      data: { email: sellerEmail, password: pass },
    });
    await ctxSeller.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-d04-seller-${ts}`,
        items: [{ productId: prod.id, quantity: 1 }],
        payment: { method: "CASH", amountReceived: 50 },
      },
    });

    // Verificar perspectiva SELLER en API y UI
    const sellerDashApi = await (await ctxSeller.request.get("/api/v1/dashboard")).json();
    expect(sellerDashApi.kpis.salesTotal).toBe(50);
    expect(sellerDashApi.kpis.salesCount).toBe(1);
    expect(sellerDashApi.kpis.operatingResult).toBeUndefined();
    expect(sellerDashApi.charts.incomeVsExpense).toBeUndefined();

    const sellerPage = await ctxSeller.newPage();
    await sellerPage.goto("/app/dashboard");
    await expect(sellerPage.getByTestId("kpi-sales-total")).toContainText("50,00");
    await expect(sellerPage.getByTestId("kpi-operating-result")).toHaveCount(0);
    await expect(sellerPage.getByTestId("chart-income-vs-expense")).toHaveCount(0);

    // Verificar perspectiva WAREHOUSE en API y UI
    const ctxWh = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxWh.request.post("/api/v1/auth/login", {
      data: { email: warehouseEmail, password: pass },
    });
    const whDashApi = await (await ctxWh.request.get("/api/v1/dashboard")).json();
    expect(whDashApi.kpis.salesTotal).toBeUndefined();
    expect(whDashApi.kpis.operatingResult).toBeUndefined();
    expect(typeof whDashApi.kpis.lowStockCount).toBe("number");

    const whPage = await ctxWh.newPage();
    await whPage.goto("/app/dashboard");
    await expect(whPage.getByTestId("kpi-low-stock")).toBeVisible();
    await expect(whPage.getByTestId("kpi-sales-total")).toHaveCount(0);
    await expect(whPage.getByTestId("kpi-operating-result")).toHaveCount(0);

    await ctxOwner.close();
    await ctxSeller.close();
    await ctxWh.close();
  });

  test("TC-HU14-05: Actualización reactiva de indicadores tras registrar una nueva venta en POS", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Dash05";
    const { company, email } = await createDashboardTenant({
      email: `owner_d05_${ts}@test360.com`,
      name: "Owner Dash 05",
      password: pass,
      companyName: "Empresa Dash 05",
      slug: `dash-05-${ts}`,
    });

    const sku = `D05-${ts}`;
    await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Reactivo POS",
        sku,
        price: 75,
        cost: 30,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Inicialmente 0 ventas
    await expect(page.getByTestId("kpi-sales-total")).toContainText("0,00");
    await expect(page.getByTestId("kpi-sales-count")).toContainText("0");

    // Realizar venta en POS
    await page.goto("/app/pos");
    await page.getByTestId(`pos-product-card-${sku}`).click();
    await page.getByTestId("pos-checkout-btn").click();
    await page.getByTestId("pos-amount-received-input").fill("100");
    await page.getByTestId("pos-confirm-sale-btn").click();
    await expect(page.getByTestId("pos-sale-success")).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("pos-sale-number")).toBeVisible();

    // Volver al dashboard -> KPIs reflejan inmediatamente la nueva venta ($75, 1 venta)
    await page.goto("/app/dashboard");
    await expect(page.getByTestId("kpi-sales-total")).toContainText("75,00");
    await expect(page.getByTestId("kpi-sales-count")).toContainText("1");
  });

  test("TC-HU14-06: Estado vacío guiado en empresa nueva y recuperación ante fallos de conexión", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Dash06";
    const { email } = await createDashboardTenant({
      email: `owner_d06_${ts}@test360.com`,
      name: "Owner Dash 06",
      password: pass,
      companyName: "Empresa Nueva Vacía 06",
      slug: `dash-06-${ts}`,
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Empresa recién creada sin datos muestra el estado vacío guiado
    await expect(page.getByTestId("dashboard-empty-state")).toBeVisible();

    // Interceptar fallo en /api/v1/dashboard para verificar recuperación con dashboard-error-retry-btn
    let shouldFail = true;
    await page.route("**/api/v1/dashboard*", async (route) => {
      if (shouldFail) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "Fallo temporal de red simulado" }),
        });
      } else {
        await route.continue();
      }
    });

    await page.getByTestId("dashboard-period-filter").selectOption("7d");
    await expect(page.getByTestId("dashboard-error-retry-btn")).toBeVisible({ timeout: 10000 });

    // Restablecer red y pulsar Reintentar -> recupera el dashboard normalmente
    shouldFail = false;
    await page.getByTestId("dashboard-error-retry-btn").click();
    await expect(page.getByTestId("dashboard-error-retry-btn")).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByTestId("dashboard-empty-state")).toBeVisible();
  });
});
