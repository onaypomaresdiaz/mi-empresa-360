import { test, expect } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function createCheckoutTenant(opts: {
  email: string;
  name: string;
  password: string;
  companyName: string;
  slug: string;
  role?: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE";
  maxSellerDiscount?: number;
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

  const company = await prisma.company.create({
    data: {
      name: opts.companyName,
      slug: opts.slug,
      maxSellerDiscount: opts.maxSellerDiscount ?? 10,
      ticketFooter: "¡Gracias por elegir nuestra tienda!",
    },
  });

  await prisma.membership.create({
    data: {
      userId: user.id,
      companyId: company.id,
      role: opts.role || "OWNER",
      status: "ACTIVE",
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

  return { user, company, email: normalizedEmail };
}

test.describe("HU-10: Cobro, venta transaccional y ticket PDF", () => {
  test.beforeEach(async () => {
    test.setTimeout(60000);
  });

  test("TC-HU10-01: Modal de cobro multimétodo y cálculo de cambio en efectivo", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Sale01";
    const { company, email } = await createCheckoutTenant({
      email: `seller_s01_${ts}@test360.com`,
      name: "Vendedor Cobro 01",
      password: pass,
      companyName: "Empresa Cobro 01",
      slug: `sale-01-${ts}`,
      role: "SELLER",
    });

    const sku = `S01-${ts}`;
    await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Americano 340g",
        sku,
        price: 17.5,
        cost: 8,
        trackStock: true,
        currentStock: 10,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");
    await page.getByTestId(`pos-product-card-${sku}`).click();
    await page.getByTestId("pos-checkout-btn").click();

    await expect(page.getByTestId("pos-payment-modal")).toBeVisible();
    await expect(page.getByTestId("pos-payment-method-cash")).toBeVisible();
    await expect(page.getByTestId("pos-payment-method-card")).toBeVisible();
    await expect(page.getByTestId("pos-payment-method-transfer")).toBeVisible();

    // Efectivo insuficiente -> muestra error al confirmar
    await page.getByTestId("pos-amount-received-input").fill("10");
    await page.getByTestId("pos-confirm-sale-btn").click();
    await expect(page.getByTestId("pos-payment-error")).toBeVisible();

    // Efectivo suficiente (20.00 - 17.50 = 2.50 de cambio)
    await page.getByTestId("pos-amount-received-input").fill("20");
    await expect(page.getByTestId("pos-change-amount")).toContainText("2,50");

    // Cambiar a tarjeta y transferencia sin errores
    await page.getByTestId("pos-payment-method-card").click();
    await page.getByTestId("pos-payment-method-transfer").click();
    await page.getByTestId("pos-payment-method-cash").click();
  });

  test("TC-HU10-02: Venta transaccional ACID y verificación de efectos cruzados (stock, kárdex, pago, finanzas y cliente)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Sale02";
    const { company, email } = await createCheckoutTenant({
      email: `owner_s02_${ts}@test360.com`,
      name: "Owner Cobro 02",
      password: pass,
      companyName: "Empresa ACID 02",
      slug: `sale-02-${ts}`,
    });

    const skuProd = `ACID-P-${ts}`;
    const skuSrv = `ACID-S-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Grano Especial 500g",
        sku: skuProd,
        price: 20,
        cost: 9,
        taxRate: 0.16,
        trackStock: true,
        currentStock: 10,
      },
    });
    const srv = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "SERVICE",
        name: "Molienda Personalizada",
        sku: skuSrv,
        price: 5,
        cost: 1,
        taxRate: 0.16,
        trackStock: false,
        currentStock: 0,
      },
    });
    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Cliente Frecuente ACID",
        email: `frecuente_${ts}@cliente.com`,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");
    await page.getByTestId("pos-customer-select").selectOption(customer.id);
    await page.getByTestId(`pos-product-card-${skuProd}`).click();
    await page.getByTestId(`pos-line-inc-${skuProd}`).click(); // 2 x 20 = 40
    await page.getByTestId(`pos-product-card-${skuSrv}`).click(); // 1 x 5 = 5 -> total 45

    await page.getByTestId("pos-checkout-btn").click();
    await page.getByTestId("pos-amount-received-input").fill("50");
    await expect(page.getByTestId("pos-change-amount")).toContainText("5,00");
    await page.getByTestId("pos-confirm-sale-btn").click();

    // Pantalla de éxito con número correlativo
    await expect(page.getByTestId("pos-sale-success")).toBeVisible({ timeout: 15000 });
    const saleNumber = (await page.getByTestId("pos-sale-number").innerText()).trim();
    expect(saleNumber).toBe("VTA-000001");

    // Verificar en BD todos los efectos cruzados ACID
    const dbSale = await prisma.sale.findUnique({
      where: { companyId_saleNumber: { companyId: company.id, saleNumber } },
      include: { items: true, payments: true, financialTransactions: true },
    });
    expect(dbSale).not.toBeNull();
    expect(Number(dbSale!.total)).toBe(45);
    expect(dbSale!.customerId).toBe(customer.id);
    expect(dbSale!.items.length).toBe(2);

    // Snapshot de costo y precio en SaleItem
    const prodLine = dbSale!.items.find((i) => i.productId === prod.id);
    expect(Number(prodLine!.unitPrice)).toBe(20);
    expect(Number(prodLine!.unitCost)).toBe(9);

    // Stock del producto bajó de 10 a 8 y generó movimiento SALE; servicio NO generó movimiento
    const freshProd = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(freshProd!.currentStock).toBe(8);

    const movements = await prisma.inventoryMovement.findMany({
      where: { companyId: company.id, referenceId: dbSale!.id },
    });
    expect(movements.length).toBe(1);
    expect(movements[0].productId).toBe(prod.id);
    expect(movements[0].type).toBe("SALE");
    expect(movements[0].quantity).toBe(-2);
    expect(movements[0].resultingStock).toBe(8);

    // Pago registrado con cambio = 5
    expect(dbSale!.payments.length).toBe(1);
    expect(dbSale!.payments[0].method).toBe("CASH");
    expect(Number(dbSale!.payments[0].changeAmount)).toBe(5);

    // Ingreso financiero registrado con origen SALE
    expect(dbSale!.financialTransactions.length).toBe(1);
    expect(dbSale!.financialTransactions[0].type).toBe("INCOME");
    expect(dbSale!.financialTransactions[0].origin).toBe("SALE");
    expect(Number(dbSale!.financialTransactions[0].amount)).toBe(45);

    // Venta visible en la ficha del cliente
    await page.goto(`/app/clientes/${customer.id}`);
    await expect(page.getByTestId("customer-purchase-count")).toHaveText("1");
    await expect(page.getByTestId("customer-total-spent")).toContainText("45,00");
    await expect(page.getByTestId(`customer-sale-row-${saleNumber}`)).toBeVisible();
  });

  test("TC-HU10-03: Rollback atómico ante stock insuficiente al confirmar (conserva carrito)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Sale03";
    const { company, email } = await createCheckoutTenant({
      email: `owner_s03_${ts}@test360.com`,
      name: "Owner Rollback 03",
      password: pass,
      companyName: "Empresa Rollback 03",
      slug: `sale-03-${ts}`,
    });

    const sku = `RBK-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Taza Barista",
        sku,
        price: 15,
        cost: 6,
        trackStock: true,
        currentStock: 3,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");
    // Añadir 3 unidades al carrito
    await page.getByTestId(`pos-product-card-${sku}`).click();
    await page.getByTestId(`pos-line-inc-${sku}`).click();
    await page.getByTestId(`pos-line-inc-${sku}`).click();
    await expect(page.getByTestId(`pos-line-qty-${sku}`)).toHaveText("3");

    // Simular que otro cajero redujo el stock a 1 antes de confirmar
    await prisma.product.update({ where: { id: prod.id }, data: { currentStock: 1 } });

    await page.getByTestId("pos-checkout-btn").click();
    await page.getByTestId("pos-confirm-sale-btn").click();

    await expect(page.getByTestId("pos-stock-error")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("pos-stock-error")).toContainText("1 unidad disponible");

    // Verificar rollback total: 0 ventas, 0 pagos, 0 movimientos, 0 transacciones financieras, stock intacto en 1
    expect(await prisma.sale.count({ where: { companyId: company.id } })).toBe(0);
    expect(await prisma.payment.count({ where: { companyId: company.id } })).toBe(0);
    expect(await prisma.inventoryMovement.count({ where: { companyId: company.id } })).toBe(0);
    expect(await prisma.financialTransaction.count({ where: { companyId: company.id } })).toBe(0);
    const freshProd = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(freshProd!.currentStock).toBe(1);
  });

  test("TC-HU10-04: Idempotencia ante envíos duplicados con la misma clave", async ({ page }) => {
    const ts = Date.now();
    const pass = "Password123!Sale04";
    const { company, email } = await createCheckoutTenant({
      email: `owner_s04_${ts}@test360.com`,
      name: "Owner Idem 04",
      password: pass,
      companyName: "Empresa Idem 04",
      slug: `sale-04-${ts}`,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Filtro Papel x100",
        sku: `IDEM-${ts}`,
        price: 12,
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

    const sharedKey = `idem-key-${ts}`;
    const payload = {
      idempotencyKey: sharedKey,
      items: [{ productId: prod.id, quantity: 2, discountType: "PERCENT", discountValue: 0 }],
      payment: { method: "CARD" },
    };

    const res1 = await page.request.post("/api/v1/sales", { data: payload });
    expect(res1.status()).toBe(201);
    const json1 = await res1.json();

    // Reintento con la misma idempotencyKey -> devuelve la misma venta (200) sin duplicar
    const res2 = await page.request.post("/api/v1/sales", { data: payload });
    expect(res2.status()).toBe(200);
    const json2 = await res2.json();

    expect(json2.sale.id).toBe(json1.sale.id);
    expect(json2.idempotentReplay).toBe(true);

    expect(await prisma.sale.count({ where: { companyId: company.id } })).toBe(1);
    const freshProd = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(freshProd!.currentStock).toBe(8); // Solo descontó 2 una vez
  });

  test("TC-HU10-05: Competencia concurrente por la última unidad disponible en mostrador", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Sale05";
    const { company, email } = await createCheckoutTenant({
      email: `owner_s05_${ts}@test360.com`,
      name: "Owner Conc 05",
      password: pass,
      companyName: "Empresa Conc 05",
      slug: `sale-05-${ts}`,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Última Prensa Especial",
        sku: `LAST-${ts}`,
        price: 40,
        cost: 18,
        trackStock: true,
        currentStock: 1,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const [r1, r2] = await Promise.all([
      page.request.post("/api/v1/sales", {
        data: {
          idempotencyKey: `conc-1-${ts}`,
          items: [{ productId: prod.id, quantity: 1 }],
          payment: { method: "TRANSFER" },
        },
      }),
      page.request.post("/api/v1/sales", {
        data: {
          idempotencyKey: `conc-2-${ts}`,
          items: [{ productId: prod.id, quantity: 1 }],
          payment: { method: "TRANSFER" },
        },
      }),
    ]);

    const statuses = [r1.status(), r2.status()].sort();
    expect(statuses).toEqual([201, 409]);

    const freshProd = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(freshProd!.currentStock).toBe(0);
    expect(await prisma.sale.count({ where: { companyId: company.id } })).toBe(1);
  });

  test("TC-HU10-06: Recálculo forzado en servidor contra precios o descuentos manipulados en cliente", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Sale06";
    const { company, email } = await createCheckoutTenant({
      email: `seller_s06_${ts}@test360.com`,
      name: "Vendedor Manip 06",
      password: pass,
      companyName: "Empresa Precio Seguro 06",
      slug: `sale-06-${ts}`,
      role: "SELLER",
      maxSellerDiscount: 10,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Molinillo Eléctrico",
        sku: `MNP-${ts}`,
        price: 150,
        cost: 70,
        trackStock: true,
        currentStock: 5,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // 1. Intento de manipular precio enviando unitPrice=1 y total=1 -> servidor cobra precio real 150
    const resTamper = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `tamper-price-${ts}`,
        items: [{ productId: prod.id, quantity: 1, unitPrice: 1, total: 1 }],
        total: 1,
        payment: { method: "CARD" },
      },
    });
    expect(resTamper.status()).toBe(201);
    const jsonTamper = await resTamper.json();
    expect(jsonTamper.sale.total).toBe(150);

    // 2. Vendedor intenta enviar 30% de descuento por encima del límite (10%) -> rechazado 400
    const resBadDisc = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `tamper-disc-${ts}`,
        items: [{ productId: prod.id, quantity: 1 }],
        globalDiscountType: "PERCENT",
        globalDiscountValue: 30,
        payment: { method: "CARD" },
      },
    });
    expect(resBadDisc.status()).toBe(400);
  });

  test("TC-HU10-07: Descarga de ticket PDF 80 mm y aislamiento multiempresa (404)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Sale07";
    const tenantA = await createCheckoutTenant({
      email: `owner_s07a_${ts}@test360.com`,
      name: "Owner Ticket A",
      password: pass,
      companyName: "Empresa Ticket A",
      slug: `sale-07a-${ts}`,
    });
    const tenantB = await createCheckoutTenant({
      email: `owner_s07b_${ts}@test360.com`,
      name: "Owner Ticket B",
      password: pass,
      companyName: "Empresa Ticket B",
      slug: `sale-07b-${ts}`,
    });

    const prodA = await prisma.product.create({
      data: {
        companyId: tenantA.company.id,
        type: "PRODUCT",
        name: "Café Ticket PDF",
        sku: `PDF-${ts}`,
        price: 25,
        cost: 10,
        trackStock: true,
        currentStock: 5,
      },
    });

    // 1. Login Empresa A, registrar venta y descargar ticket PDF
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(tenantA.email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const saleRes = await page.request.post("/api/v1/sales", {
      data: {
        idempotencyKey: `ticket-${ts}`,
        items: [{ productId: prodA.id, quantity: 1 }],
        payment: { method: "CASH", amountReceived: 30 },
      },
    });
    expect(saleRes.status()).toBe(201);
    const { sale } = await saleRes.json();

    const pdfRes = await page.request.get(`/api/v1/sales/${sale.id}/ticket`);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    expect(pdfRes.headers()["content-disposition"]).toContain(`ticket-${sale.saleNumber}.pdf`);

    const pdfBytes = await pdfRes.body();
    expect(pdfBytes.length).toBeGreaterThan(1000);
    expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    // 2. Login Empresa B -> intentar descargar ticket de Empresa A -> 404
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(tenantB.email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const foreignPdf = await page.request.get(`/api/v1/sales/${sale.id}/ticket`);
    expect(foreignPdf.status()).toBe(404);
  });

  test("TC-HU10-08: Botón Nueva venta reinicia el carrito y muestra stock actualizado", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Sale08";
    const { company, email } = await createCheckoutTenant({
      email: `owner_s08_${ts}@test360.com`,
      name: "Owner Reset 08",
      password: pass,
      companyName: "Empresa Reset 08",
      slug: `sale-08-${ts}`,
    });

    const sku = `RST-${ts}`;
    await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Cold Brew",
        sku,
        price: 8,
        cost: 3,
        trackStock: true,
        currentStock: 5,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");
    await page.getByTestId(`pos-product-card-${sku}`).click();
    await page.getByTestId("pos-checkout-btn").click();
    await page.getByTestId("pos-payment-method-card").click();
    await page.getByTestId("pos-confirm-sale-btn").click();

    await expect(page.getByTestId("pos-sale-success")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("pos-ticket-download-btn")).toBeVisible();

    // Pulsar Nueva venta -> carrito vacío y stock de la tarjeta actualizado a 4 disp.
    await page.getByTestId("pos-new-sale-btn").click();
    await expect(page.getByTestId("pos-cart-empty")).toBeVisible();
    await expect(page.getByTestId(`pos-product-card-${sku}`)).toContainText("4 disp.");
  });
});
