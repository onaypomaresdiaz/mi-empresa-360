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

async function createSalesHistoryTenant(opts: {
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
      ticketFooter: "Gracias por su compra",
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

test.describe("HU-11: Historial de ventas y anulación", () => {
  test.beforeEach(async () => {
    test.setTimeout(60000);
  });

  test("TC-HU11-01: Consulta filtrada del historial de ventas y detalle de operación", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Hist01";
    const { company, user: owner, email: ownerEmail } = await createSalesHistoryTenant({
      email: `owner_h01_${ts}@test360.com`,
      name: "Propietario Historial",
      password: pass,
      companyName: "Empresa Historial 01",
      slug: `hist-01-${ts}`,
      role: "OWNER",
    });

    const { user: seller, email: sellerEmail } = await createUserWithMembership({
      email: `seller_h01_${ts}@test360.com`,
      name: "Vendedor Historial",
      password: pass,
      companyId: company.id,
      role: "SELLER",
    });

    const product = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Blend Especial",
        sku: `H01-${ts}`,
        price: 25,
        cost: 10,
        trackStock: true,
        currentStock: 20,
      },
    });

    // Venta 1 por OWNER
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(ownerEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const sale1Res = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-h01-owner-${ts}`,
        items: [{ productId: product.id, quantity: 1 }],
        payment: { method: "CASH", amountReceived: 30 },
      },
    });
    expect(sale1Res.status()).toBe(201);
    const sale1Body = await sale1Res.json();
    const sale1Number = sale1Body.sale.saleNumber as string;

    // Venta 2 por SELLER (en otro contexto HTTP)
    const sellerCtx = await page.context().browser()!.newContext({
      baseURL: "http://localhost:3100",
    });
    const loginSeller = await sellerCtx.request.post("/api/v1/auth/login", {
      data: { email: sellerEmail, password: pass },
    });
    expect(loginSeller.status()).toBe(200);
    const sale2Res = await sellerCtx.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-h01-seller-${ts}`,
        items: [{ productId: product.id, quantity: 2 }],
        payment: { method: "CARD", reference: "POS-H01" },
      },
    });
    expect(sale2Res.status()).toBe(201);
    const sale2Body = await sale2Res.json();
    const sale2Number = sale2Body.sale.saleNumber as string;
    await sellerCtx.close();

    // Ir a /app/ventas como OWNER
    await page.goto("/app/ventas");
    await expect(page.getByTestId("sales-table")).toBeVisible();
    await expect(page.getByTestId(`sales-row-${sale1Number}`)).toBeVisible();
    await expect(page.getByTestId(`sales-row-${sale2Number}`)).toBeVisible();

    // Filtrar por vendedor (seller)
    await page.getByTestId("sales-filter-seller").selectOption(seller.id);
    await expect(page.getByTestId(`sales-row-${sale2Number}`)).toBeVisible();
    await expect(page.getByTestId(`sales-row-${sale1Number}`)).toHaveCount(0);

    // Filtrar por fecha local de hoy (evita desfase UTC después de las 19:00 en UTC-5)
    const nowLocal = new Date();
    const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
    await page.getByTestId("sales-filter-seller").selectOption("ALL");
    await page.getByTestId("sales-filter-date").fill(todayStr);
    await expect(page.getByTestId(`sales-row-${sale1Number}`)).toBeVisible();

    // Filtrar por estado VOIDED -> vacío inicialmente
    await page.getByTestId("sales-filter-status").selectOption("VOIDED");
    await expect(page.getByTestId(`sales-row-${sale1Number}`)).toHaveCount(0);

    // Volver a CONFIRMED y abrir detalle
    await page.getByTestId("sales-filter-status").selectOption("CONFIRMED");
    await expect(page.getByTestId(`sales-row-${sale1Number}`)).toBeVisible();
    await page.getByTestId(`sales-row-${sale1Number}`).getByRole("link", { name: "Detalle" }).click();

    await expect(page.getByTestId("sale-detail")).toBeVisible({ timeout: 25000 });
    await expect(page.getByTestId("sale-status-badge")).toContainText("Confirmada");
    await expect(page.getByTestId("sale-ticket-download-btn")).toBeVisible();

    // Verificar descarga de ticket PDF desde el botón
    const ticketHref = await page.getByTestId("sale-ticket-download-btn").getAttribute("href");
    expect(ticketHref).toContain(`/api/v1/sales/${sale1Body.sale.id}/ticket`);
    const pdfRes = await page.request.get(ticketHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");

    // Evitar variable no usada
    expect(owner.id).toBeTruthy();
  });

  test("TC-HU11-02: Restricción del historial para rol Vendedor (solo propias), Almacén (403) y otra empresa (404)", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Hist02";
    const { company, email: ownerEmail } = await createSalesHistoryTenant({
      email: `owner_h02_${ts}@test360.com`,
      name: "Owner H02",
      password: pass,
      companyName: "Empresa H02 A",
      slug: `hist-02a-${ts}`,
      role: "OWNER",
    });

    const { email: sellerAEmail } = await createUserWithMembership({
      email: `sellera_h02_${ts}@test360.com`,
      name: "Vendedor A",
      password: pass,
      companyId: company.id,
      role: "SELLER",
    });

    const { email: sellerBEmail } = await createUserWithMembership({
      email: `sellerb_h02_${ts}@test360.com`,
      name: "Vendedor B",
      password: pass,
      companyId: company.id,
      role: "SELLER",
    });

    const { email: warehouseEmail } = await createUserWithMembership({
      email: `warehouse_h02_${ts}@test360.com`,
      name: "Almacen H02",
      password: pass,
      companyId: company.id,
      role: "WAREHOUSE",
    });

    const { email: foreignOwnerEmail } = await createSalesHistoryTenant({
      email: `owner_h02b_${ts}@test360.com`,
      name: "Owner H02 B",
      password: pass,
      companyName: "Empresa H02 B",
      slug: `hist-02b-${ts}`,
      role: "OWNER",
    });

    const product = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Grano Premium H02",
        sku: `H02-${ts}`,
        price: 15,
        cost: 6,
        trackStock: true,
        currentStock: 30,
      },
    });

    // Crear venta de Seller A
    const ctxA = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxA.request.post("/api/v1/auth/login", { data: { email: sellerAEmail, password: pass } });
    const saleARes = await ctxA.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-h02-a-${ts}`,
        items: [{ productId: product.id, quantity: 1 }],
        payment: { method: "CASH", amountReceived: 20 },
      },
    });
    expect(saleARes.status()).toBe(201);
    const saleA = (await saleARes.json()).sale;

    // Crear venta de Seller B
    const ctxB = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxB.request.post("/api/v1/auth/login", { data: { email: sellerBEmail, password: pass } });
    const saleBRes = await ctxB.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-h02-b-${ts}`,
        items: [{ productId: product.id, quantity: 1 }],
        payment: { method: "CASH", amountReceived: 20 },
      },
    });
    expect(saleBRes.status()).toBe(201);
    const saleB = (await saleBRes.json()).sale;

    // Seller A lista ventas -> solo ve saleA, NO saleB
    const listA = await ctxA.request.get("/api/v1/sales");
    expect(listA.status()).toBe(200);
    const listABody = await listA.json();
    const idsA = (listABody.sales as { id: string }[]).map((s) => s.id);
    expect(idsA).toContain(saleA.id);
    expect(idsA).not.toContain(saleB.id);

    // Seller A intenta ver detalle y ticket de saleB por ID directo -> 404
    const detailForeignSeller = await ctxA.request.get(`/api/v1/sales/${saleB.id}`);
    expect(detailForeignSeller.status()).toBe(404);
    const ticketForeignSeller = await ctxA.request.get(`/api/v1/sales/${saleB.id}/ticket`);
    expect(ticketForeignSeller.status()).toBe(404);

    // WAREHOUSE -> 403 en API y forbidden-page en UI
    const ctxW = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxW.request.post("/api/v1/auth/login", { data: { email: warehouseEmail, password: pass } });
    const listW = await ctxW.request.get("/api/v1/sales");
    expect(listW.status()).toBe(403);
    const pageW = await ctxW.newPage();
    await pageW.goto("/app/ventas");
    await expect(pageW.getByTestId("forbidden-page")).toBeVisible();

    // Empresa B intenta consultar venta de Empresa A -> 404
    const ctxForeign = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxForeign.request.post("/api/v1/auth/login", {
      data: { email: foreignOwnerEmail, password: pass },
    });
    const detailOtherTenant = await ctxForeign.request.get(`/api/v1/sales/${saleA.id}`);
    expect(detailOtherTenant.status()).toBe(404);

    // Owner de Empresa A sí ve ambas ventas
    const ctxOwner = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxOwner.request.post("/api/v1/auth/login", { data: { email: ownerEmail, password: pass } });
    const listOwner = await ctxOwner.request.get("/api/v1/sales");
    const idsOwner = ((await listOwner.json()).sales as { id: string }[]).map((s) => s.id);
    expect(idsOwner).toContain(saleA.id);
    expect(idsOwner).toContain(saleB.id);

    await ctxA.close();
    await ctxB.close();
    await ctxW.close();
    await ctxForeign.close();
    await ctxOwner.close();
  });

  test("TC-HU11-03: Anulación transaccional por Administrador con restitución de stock, finanzas y auditoría", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Hist03";
    const { company } = await createSalesHistoryTenant({
      email: `owner_h03_${ts}@test360.com`,
      name: "Owner H03",
      password: pass,
      companyName: "Empresa H03",
      slug: `hist-03-${ts}`,
      role: "OWNER",
    });

    const { email: adminEmail } = await createUserWithMembership({
      email: `admin_h03_${ts}@test360.com`,
      name: "Admin H03",
      password: pass,
      companyId: company.id,
      role: "ADMIN",
    });

    const product = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Prensa Francesa H03",
        sku: `H03-${ts}`,
        price: 40,
        cost: 20,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(adminEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Registrar venta de 3 unidades (stock baja de 10 a 7)
    const saleRes = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-h03-${ts}`,
        items: [{ productId: product.id, quantity: 3 }],
        payment: { method: "CASH", amountReceived: 120 },
      },
    });
    expect(saleRes.status()).toBe(201);
    const sale = (await saleRes.json()).sale;

    const afterSaleProd = await prisma.product.findUnique({ where: { id: product.id } });
    expect(afterSaleProd?.currentStock).toBe(7);

    // Abrir detalle de la venta y anular con motivo
    await page.goto(`/app/ventas/${sale.id}`);
    await expect(page.getByTestId("sale-status-badge")).toContainText("Confirmada");
    await page.getByTestId("sale-void-btn").click();
    await page.getByTestId("sale-void-reason-input").fill("Cliente devolvió el producto intacto");
    await page.getByTestId("sale-void-confirm-btn").click();

    await expect(page.getByTestId("sale-status-badge")).toContainText("Anulada", { timeout: 15000 });
    await expect(page.getByTestId("sale-void-btn")).toHaveCount(0);

    // Verificar estado en DB
    const dbSale = await prisma.sale.findUnique({ where: { id: sale.id } });
    expect(dbSale?.status).toBe("VOIDED");
    expect(dbSale?.voidReason).toBe("Cliente devolvió el producto intacto");
    expect(dbSale?.voidedAt).not.toBeNull();

    // Verificar restitución de stock (7 -> 10) y movimiento SALE_VOID en kárdex
    const restoredProd = await prisma.product.findUnique({ where: { id: product.id } });
    expect(restoredProd?.currentStock).toBe(10);

    const voidMove = await prisma.inventoryMovement.findFirst({
      where: { companyId: company.id, productId: product.id, type: "SALE_VOID", referenceId: sale.id },
    });
    expect(voidMove).not.toBeNull();
    expect(voidMove?.quantity).toBe(3);
    expect(voidMove?.resultingStock).toBe(10);

    // Verificar contraasiento financiero (EXPENSE, origin SALE_VOID)
    const finVoid = await prisma.financialTransaction.findFirst({
      where: { companyId: company.id, origin: "SALE_VOID", saleId: sale.id },
    });
    expect(finVoid).not.toBeNull();
    expect(finVoid?.type).toBe("EXPENSE");
    expect(Number(finVoid?.amount)).toBe(120);

    // Verificar asiento de auditoría SALE_VOIDED
    const audit = await prisma.auditLog.findFirst({
      where: { companyId: company.id, action: "SALE_VOIDED", entityId: sale.id },
    });
    expect(audit).not.toBeNull();
  });

  test("TC-HU11-04: Denegación de anulación para rol Vendedor (403), motivo vacío (400) e imposibilidad de re-anulación (409)", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Hist04";
    const { company, email: ownerEmail } = await createSalesHistoryTenant({
      email: `owner_h04_${ts}@test360.com`,
      name: "Owner H04",
      password: pass,
      companyName: "Empresa H04",
      slug: `hist-04-${ts}`,
      role: "OWNER",
    });

    const { email: sellerEmail } = await createUserWithMembership({
      email: `seller_h04_${ts}@test360.com`,
      name: "Seller H04",
      password: pass,
      companyId: company.id,
      role: "SELLER",
    });

    const product = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Molinillo H04",
        sku: `H04-${ts}`,
        price: 50,
        cost: 25,
        trackStock: true,
        currentStock: 5,
      },
    });

    const ctxSeller = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxSeller.request.post("/api/v1/auth/login", { data: { email: sellerEmail, password: pass } });
    const saleRes = await ctxSeller.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-h04-${ts}`,
        items: [{ productId: product.id, quantity: 2 }],
        payment: { method: "CARD", reference: "REF-04" },
      },
    });
    expect(saleRes.status()).toBe(201);
    const sale = (await saleRes.json()).sale;

    // Vendedor intenta anular su propia venta -> 403
    const sellerVoid = await ctxSeller.request.post(`/api/v1/sales/${sale.id}/void`, {
      data: { reason: "Intento no autorizado" },
    });
    expect(sellerVoid.status()).toBe(403);

    // Owner intenta anular sin motivo -> 400
    const ctxOwner = await browser.newContext({ baseURL: "http://localhost:3100" });
    await ctxOwner.request.post("/api/v1/auth/login", { data: { email: ownerEmail, password: pass } });
    const emptyReason = await ctxOwner.request.post(`/api/v1/sales/${sale.id}/void`, {
      data: { reason: " " },
    });
    expect(emptyReason.status()).toBe(400);

    // Dos solicitudes concurrentes de anulación -> una 200 y una 409 (sin duplicar stock)
    const [r1, r2] = await Promise.all([
      ctxOwner.request.post(`/api/v1/sales/${sale.id}/void`, {
        data: { reason: "Anulación concurrente 1" },
      }),
      ctxOwner.request.post(`/api/v1/sales/${sale.id}/void`, {
        data: { reason: "Anulación concurrente 2" },
      }),
    ]);

    const statuses = [r1.status(), r2.status()].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    // Tercer intento secuencial -> 409
    const r3 = await ctxOwner.request.post(`/api/v1/sales/${sale.id}/void`, {
      data: { reason: "Re-anulación prohibida" },
    });
    expect(r3.status()).toBe(409);

    // Stock restaurado exactamente una vez (de 3 a 5)
    const prod = await prisma.product.findUnique({ where: { id: product.id } });
    expect(prod?.currentStock).toBe(5);

    const voidMovements = await prisma.inventoryMovement.count({
      where: { companyId: company.id, productId: product.id, type: "SALE_VOID" },
    });
    expect(voidMovements).toBe(1);

    await ctxSeller.close();
    await ctxOwner.close();
  });

  test("TC-HU11-05: Impacto de venta anulada en la ficha del cliente (excluida de métricas)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Hist05";
    const { company, email: ownerEmail } = await createSalesHistoryTenant({
      email: `owner_h05_${ts}@test360.com`,
      name: "Owner H05",
      password: pass,
      companyName: "Empresa H05",
      slug: `hist-05-${ts}`,
      role: "OWNER",
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Laura Cliente H05",
        email: `laura_h05_${ts}@cliente.com`,
        phone: "+57 300 000 0505",
      },
    });

    const product = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Taza Cerámica H05",
        sku: `H05-${ts}`,
        price: 30,
        cost: 12,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(ownerEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Venta 1 confirmada ($30) y Venta 2 ($60) que será anulada
    const s1 = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-h05-1-${ts}`,
        customerId: customer.id,
        items: [{ productId: product.id, quantity: 1 }],
        payment: { method: "CASH", amountReceived: 30 },
      },
    });
    expect(s1.status()).toBe(201);
    const sale1 = (await s1.json()).sale;

    const s2 = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `idem-h05-2-${ts}`,
        customerId: customer.id,
        items: [{ productId: product.id, quantity: 2 }],
        payment: { method: "TRANSFER", reference: "TRF-05" },
      },
    });
    expect(s2.status()).toBe(201);
    const sale2 = (await s2.json()).sale;

    // Anular Venta 2
    const voidRes = await page.request.post(`/api/v1/sales/${sale2.id}/void`, {
      data: { reason: "Pedido duplicado por cliente" },
    });
    expect(voidRes.status()).toBe(200);

    // Consultar ficha del cliente en UI
    await page.goto(`/app/clientes/${customer.id}`);
    await expect(page.getByTestId("customer-purchase-count")).toHaveText("1");
    await expect(page.getByTestId("customer-total-spent")).toContainText("30,00");

    // Ambas filas visibles en historial, Venta 1 Confirmada y Venta 2 Anulada
    await expect(page.getByTestId(`customer-sale-row-${sale1.saleNumber}`)).toContainText("Confirmada");
    await expect(page.getByTestId(`customer-sale-row-${sale2.saleNumber}`)).toContainText("Anulada");
  });
});
