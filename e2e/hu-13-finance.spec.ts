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

async function createFinanceTenant(opts: {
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

test.describe("HU-13: Ingresos, gastos y resultado operativo", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  test("TC-HU13-01: Consulta de asientos financieros automáticos generados por ventas e inmutabilidad", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Fin01";
    const { company, email } = await createFinanceTenant({
      email: `owner_f01_${ts}@test360.com`,
      name: "Owner Fin 01",
      password: pass,
      companyName: "Empresa Finanzas 01",
      slug: `fin-01-${ts}`,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Finanzas 01",
        sku: `F01-${ts}`,
        price: 50,
        cost: 20,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Registrar una venta real de $100 (2 x $50)
    const saleRes = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-f01-${ts}`,
        items: [{ productId: prod.id, quantity: 2 }],
        payment: { method: "CASH", amountReceived: 100 },
      },
    });
    expect(saleRes.status()).toBe(201);
    const sale = (await saleRes.json()).sale;

    const autoTx = await prisma.financialTransaction.findFirst({
      where: { companyId: company.id, saleId: sale.id, origin: "SALE" },
    });
    expect(autoTx).not.toBeNull();

    await page.goto("/app/finanzas");
    await expect(page.getByTestId("finance-table")).toBeVisible({ timeout: 25000 });
    await expect(page.getByTestId(`finance-row-${autoTx!.id}`)).toBeVisible();
    await expect(page.getByTestId(`finance-row-source-${autoTx!.id}`)).toContainText("Venta");

    // Inmutable en UI (sin botones editar ni eliminar) y en API (409)
    await expect(page.getByTestId(`finance-edit-btn-${autoTx!.id}`)).toHaveCount(0);
    await expect(page.getByTestId(`finance-delete-btn-${autoTx!.id}`)).toHaveCount(0);

    const patchAuto = await page.request.patch(`/api/v1/finance/transactions/${autoTx!.id}`, {
      data: { amount: 999 },
    });
    expect(patchAuto.status()).toBe(409);

    const deleteAuto = await page.request.delete(`/api/v1/finance/transactions/${autoTx!.id}`);
    expect(deleteAuto.status()).toBe(409);
  });

  test("TC-HU13-02: Registro, edición y eliminación de gastos operativos manuales", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Fin02";
    const { company, email } = await createFinanceTenant({
      email: `owner_f02_${ts}@test360.com`,
      name: "Owner Fin 02",
      password: pass,
      companyName: "Empresa Finanzas 02",
      slug: `fin-02-${ts}`,
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/finanzas");
    await expect(page.getByTestId("finance-table")).toBeVisible({ timeout: 25000 });

    // Crear gasto operativo manual de $120
    await page.getByTestId("finance-new-btn").click();
    await page.getByTestId("finance-type-select").selectOption("EXPENSE");
    const alquilerCat = await prisma.financialCategory.findFirst({
      where: { companyId: company.id, type: "EXPENSE", nature: "OPERATING" },
    });
    expect(alquilerCat).not.toBeNull();
    await page.getByTestId("finance-category-select").selectOption(alquilerCat!.id);
    await page.getByTestId("finance-amount-input").fill("120");
    await page.getByTestId("finance-description-input").fill("Pago alquiler local mes actual");
    await page.getByTestId("finance-save-btn").click();

    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 15000 });

    const createdTx = await prisma.financialTransaction.findFirst({
      where: { companyId: company.id, description: "Pago alquiler local mes actual" },
    });
    expect(createdTx).not.toBeNull();
    expect(Number(createdTx!.amount)).toBe(120);

    await expect(page.getByTestId(`finance-row-${createdTx!.id}`)).toBeVisible();
    await expect(page.getByTestId(`finance-row-source-${createdTx!.id}`)).toContainText("Manual");
    await expect(page.getByTestId("results-operating-expenses")).toContainText("120,00");
    await expect(page.getByTestId("results-operating-result")).toContainText("-120,00");
    await expect(page.getByTestId("cashflow-net")).toContainText("-120,00");

    // Editar gasto a $150
    await page.getByTestId(`finance-edit-btn-${createdTx!.id}`).click();
    await page.getByTestId("finance-amount-input").fill("150");
    await page.getByTestId("finance-description-input").fill("Pago alquiler actualizado");
    await page.getByTestId("finance-save-btn").click();

    await expect(page.getByTestId("results-operating-expenses")).toContainText("150,00", {
      timeout: 15000,
    });

    // Eliminar gasto manual
    await page.getByTestId(`finance-delete-btn-${createdTx!.id}`).click();
    await expect(page.getByTestId(`finance-row-${createdTx!.id}`)).toHaveCount(0, {
      timeout: 15000,
    });
    await expect(page.getByTestId("results-operating-expenses")).toContainText("0,00");

    // Verificar auditoría de creación, edición y eliminación
    const audits = await prisma.auditLog.findMany({
      where: { companyId: company.id, entityId: createdTx!.id },
    });
    const actions = audits.map((a) => a.action);
    expect(actions).toContain("FINANCE_TX_CREATED");
    expect(actions).toContain("FINANCE_TX_UPDATED");
    expect(actions).toContain("FINANCE_TX_DELETED");
  });

  test("TC-HU13-03: Creación de categorías financieras personalizadas por naturaleza", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Fin03";
    const { company, email } = await createFinanceTenant({
      email: `owner_f03_${ts}@test360.com`,
      name: "Owner Fin 03",
      password: pass,
      companyName: "Empresa Finanzas 03",
      slug: `fin-03-${ts}`,
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/finanzas");
    await page.getByTestId("finance-categories-btn").click();
    await page.getByTestId("finance-category-name-input").fill("Servicios de Logística");
    await page.getByTestId("finance-category-type-select").selectOption("EXPENSE");
    await page.getByTestId("finance-category-nature-select").selectOption("OPERATING");
    await page.getByTestId("finance-category-save-btn").click();

    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 15000 });

    const dbCat = await prisma.financialCategory.findFirst({
      where: { companyId: company.id, name: "Servicios de Logística" },
    });
    expect(dbCat).not.toBeNull();
    expect(dbCat?.nature).toBe("OPERATING");

    // La nueva categoría aparece disponible en el filtro
    await expect(page.getByTestId("finance-filter-category")).toContainText("Servicios de Logística");
  });

  test("TC-HU13-04: Verificación matemática del estado de resultados operativo y flujo de caja", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Fin04";
    const { company, email } = await createFinanceTenant({
      email: `owner_f04_${ts}@test360.com`,
      name: "Owner Fin 04",
      password: pass,
      companyName: "Empresa Finanzas 04",
      slug: `fin-04-${ts}`,
    });

    // Producto: precio $100, costo $40 -> vendemos 2 unidades => Ventas $200, Costo $80, Margen $120
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Máquina Espresso F04",
        sku: `F04-${ts}`,
        price: 100,
        cost: 40,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const saleRes = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-f04-${ts}`,
        items: [{ productId: prod.id, quantity: 2 }],
        payment: { method: "CARD", reference: "F04-CARD" },
      },
    });
    expect(saleRes.status()).toBe(201);

    // Obtener categorías (crea las por defecto)
    const catsRes = await page.request.get("/api/v1/finance/categories");
    const cats = (await catsRes.json()).categories as Array<{
      id: string;
      type: string;
      nature: string;
    }>;
    const opExCat = cats.find((c) => c.type === "EXPENSE" && c.nature === "OPERATING")!;
    const invPurchaseCat = cats.find(
      (c) => c.type === "EXPENSE" && c.nature === "INVENTORY_PURCHASE"
    )!;

    // Registrar gasto operativo de $35 -> Resultado operativo = $120 - $35 = $85
    const opExRes = await page.request.post("/api/v1/finance/transactions", {
      data: {
        type: "EXPENSE",
        categoryId: opExCat.id,
        amount: 35,
        description: "Electricidad y agua",
      },
    });
    expect(opExRes.status()).toBe(201);

    // Registrar compra de inventario de $50 -> NO afecta Gastos Operativos, SÍ afecta Flujo de Caja ($200 - $35 - $50 = $115)
    const invRes = await page.request.post("/api/v1/finance/transactions", {
      data: {
        type: "EXPENSE",
        categoryId: invPurchaseCat.id,
        amount: 50,
        description: "Reposición de grano verde",
      },
    });
    expect(invRes.status()).toBe(201);

    // Verificar vía API /results
    const resApi = await page.request.get("/api/v1/finance/results?period=30d");
    expect(resApi.status()).toBe(200);
    const { results } = await resApi.json();
    expect(results.netSales).toBe(200);
    expect(results.costOfSales).toBe(80);
    expect(results.grossMargin).toBe(120);
    expect(results.operatingExpenses).toBe(35);
    expect(results.operatingResult).toBe(85);
    expect(results.netCashflow).toBe(115);

    // Verificar en UI
    await page.goto("/app/finanzas");
    await expect(page.getByTestId("results-net-sales")).toContainText("200,00");
    await expect(page.getByTestId("results-cost-of-sales")).toContainText("80,00");
    await expect(page.getByTestId("results-gross-margin")).toContainText("120,00");
    await expect(page.getByTestId("results-operating-expenses")).toContainText("35,00");
    await expect(page.getByTestId("results-operating-result")).toContainText("85,00");
    await expect(page.getByTestId("cashflow-net")).toContainText("115,00");
  });

  test("TC-HU13-05: Neutralización financiera de ventas anuladas (impacto neto cero)", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Fin05";
    const { company, email } = await createFinanceTenant({
      email: `owner_f05_${ts}@test360.com`,
      name: "Owner Fin 05",
      password: pass,
      companyName: "Empresa Finanzas 05",
      slug: `fin-05-${ts}`,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Bolsa Tueste F05",
        sku: `F05-${ts}`,
        price: 60,
        cost: 25,
        trackStock: true,
        currentStock: 10,
      },
    });

    const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctx.request.post("/api/v1/auth/login", { data: { email, password: pass } });

    // Venta 1 ($60, costo $25) que se mantiene confirmada
    const s1Res = await ctx.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-f05-1-${ts}`,
        items: [{ productId: prod.id, quantity: 1 }],
        payment: { method: "CASH", amountReceived: 60 },
      },
    });
    expect(s1Res.status()).toBe(201);

    // Venta 2 ($120, costo $50) que luego se ANULA
    const s2Res = await ctx.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-f05-2-${ts}`,
        items: [{ productId: prod.id, quantity: 2 }],
        payment: { method: "TRANSFER", reference: "TRF-F05" },
      },
    });
    expect(s2Res.status()).toBe(201);
    const sale2 = (await s2Res.json()).sale;

    const voidRes = await ctx.request.post(`/api/v1/sales/${sale2.id}/void`, {
      data: { reason: "Devolución íntegra del pedido" },
    });
    expect(voidRes.status()).toBe(200);

    // Resultados deben reflejar únicamente Venta 1 ($60 ventas, $25 costo, $35 margen, $35 resultado, $60 flujo)
    const resultsRes = await ctx.request.get("/api/v1/finance/results?period=30d");
    const { results } = await resultsRes.json();
    expect(results.netSales).toBe(60);
    expect(results.costOfSales).toBe(25);
    expect(results.grossMargin).toBe(35);
    expect(results.operatingResult).toBe(35);
    expect(results.netCashflow).toBe(60);

    // Verificar trazabilidad de ambos asientos (SALE + SALE_VOID) en el listado
    const txRes = await ctx.request.get("/api/v1/finance/transactions?period=30d");
    const txBody = await txRes.json();
    const origins = (txBody.transactions as Array<{ origin: string }>).map((t) => t.origin);
    expect(origins).toContain("SALE");
    expect(origins).toContain("SALE_VOID");

    await ctx.close();
  });

  test("TC-HU13-06: Restricción de acceso para Vendedor y Almacén (403) y aislamiento multiempresa (404)", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Fin06";
    const { company: compA, email: ownerA } = await createFinanceTenant({
      email: `owner_f06a_${ts}@test360.com`,
      name: "Owner F06 A",
      password: pass,
      companyName: "Empresa F06 A",
      slug: `fin-06a-${ts}`,
    });

    const { email: sellerA } = await createUserWithMembership({
      email: `seller_f06a_${ts}@test360.com`,
      name: "Seller F06 A",
      password: pass,
      companyId: compA.id,
      role: "SELLER",
    });

    const { email: warehouseA } = await createUserWithMembership({
      email: `warehouse_f06a_${ts}@test360.com`,
      name: "Warehouse F06 A",
      password: pass,
      companyId: compA.id,
      role: "WAREHOUSE",
    });

    const { email: ownerB } = await createFinanceTenant({
      email: `owner_f06b_${ts}@test360.com`,
      name: "Owner F06 B",
      password: pass,
      companyName: "Empresa F06 B",
      slug: `fin-06b-${ts}`,
    });

    // Crear un movimiento manual en Empresa A
    const ctxOwnerA = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxOwnerA.request.post("/api/v1/auth/login", { data: { email: ownerA, password: pass } });
    const catsA = ((await (await ctxOwnerA.request.get("/api/v1/finance/categories")).json())
      .categories || []) as Array<{ id: string; type: string }>;
    const expCatA = catsA.find((c) => c.type === "EXPENSE")!;
    const createTxA = await ctxOwnerA.request.post("/api/v1/finance/transactions", {
      data: {
        type: "EXPENSE",
        categoryId: expCatA.id,
        amount: 75,
        description: "Gasto confidencial Empresa A",
      },
    });
    expect(createTxA.status()).toBe(201);
    const txA = (await createTxA.json()).transaction;

    // SELLER -> 403 en API y forbidden-page en UI
    const ctxSeller = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxSeller.request.post("/api/v1/auth/login", { data: { email: sellerA, password: pass } });
    expect((await ctxSeller.request.get("/api/v1/finance/transactions")).status()).toBe(403);
    expect((await ctxSeller.request.get("/api/v1/finance/results")).status()).toBe(403);
    const sellerPage = await ctxSeller.newPage();
    await sellerPage.goto("/app/finanzas");
    await expect(sellerPage.getByTestId("forbidden-page")).toBeVisible();

    // WAREHOUSE -> 403 en API y forbidden-page en UI
    const ctxWh = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxWh.request.post("/api/v1/auth/login", { data: { email: warehouseA, password: pass } });
    expect((await ctxWh.request.get("/api/v1/finance/transactions")).status()).toBe(403);
    const whPage = await ctxWh.newPage();
    await whPage.goto("/app/finanzas");
    await expect(whPage.getByTestId("forbidden-page")).toBeVisible();

    // Empresa B intenta consultar/editar/eliminar movimiento de Empresa A -> 404
    const ctxOwnerB = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxOwnerB.request.post("/api/v1/auth/login", { data: { email: ownerB, password: pass } });
    expect((await ctxOwnerB.request.get(`/api/v1/finance/transactions/${txA.id}`)).status()).toBe(404);
    expect(
      (
        await ctxOwnerB.request.patch(`/api/v1/finance/transactions/${txA.id}`, {
          data: { amount: 1 },
        })
      ).status()
    ).toBe(404);
    expect(
      (await ctxOwnerB.request.delete(`/api/v1/finance/transactions/${txA.id}`)).status()
    ).toBe(404);

    await ctxOwnerA.close();
    await ctxSeller.close();
    await ctxWh.close();
    await ctxOwnerB.close();
  });
});
