import { test, expect } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function createTenantFixture(opts: {
  email: string;
  name: string;
  password: string;
  companyName: string;
  slug: string;
  role?: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE";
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
    data: { name: opts.companyName, slug: opts.slug },
  });

  await prisma.membership.create({
    data: {
      userId: user.id,
      companyId: company.id,
      role: opts.role || "OWNER",
      status: "ACTIVE",
    },
  });

  return { user, company, email: normalizedEmail };
}

test.describe("HU-07: Inventario y movimientos de existencias", () => {
  test.beforeEach(async () => {
    test.setTimeout(60000);
  });

  test("TC-HU07-01: Registro de entrada de mercancía e incremento atómico de stock", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Inv01";
    const { company, email } = await createTenantFixture({
      email: `owner_inv01_${ts}@test360.com`,
      name: "Owner Inv 01",
      password: pass,
      companyName: "Empresa Inventario 01",
      slug: `inv-01-${ts}`,
    });

    const sku = `CAF-ENT-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Grano Especial 500g",
        sku,
        price: 22,
        cost: 10,
        trackStock: true,
        currentStock: 0,
        minStock: 5,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/inventario");
    await expect(page.getByTestId("inventory-table")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId(`inventory-stock-${sku}`)).toHaveText("0");

    // Registrar entrada de 25 unidades con costo unitario
    await page.getByTestId("inventory-entry-btn").click();
    await page.getByTestId("movement-product-select").selectOption(prod.id);
    await page.getByTestId("movement-qty-input").fill("25");
    await page.getByTestId("movement-unit-cost-input").fill("9.80");
    await page.getByTestId("movement-reason-input").fill("Recepción lote #01");
    await page.getByTestId("movement-submit-btn").click();

    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`inventory-stock-${sku}`)).toHaveText("25");

    // Verificar registro en la tabla del kárdex
    const movementsTable = page.getByTestId("movements-table");
    await expect(movementsTable).toContainText(sku);
    await expect(movementsTable).toContainText("+25");
    await expect(movementsTable).toContainText("Recepción lote #01");
    await expect(movementsTable).toContainText("Owner Inv 01");
  });

  test("TC-HU07-02: Ajuste manual requiere motivo obligatorio y queda auditado en kárdex", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Inv02";
    const { company, email } = await createTenantFixture({
      email: `owner_inv02_${ts}@test360.com`,
      name: "Owner Inv 02",
      password: pass,
      companyName: "Empresa Inventario 02",
      slug: `inv-02-${ts}`,
    });

    const sku = `CAF-ADJ-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Filtro V60",
        sku,
        price: 15,
        cost: 6,
        trackStock: true,
        currentStock: 0,
        minStock: 3,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Entrada previa de 10 unidades vía API
    const entryRes = await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prod.id, type: "ENTRY", quantity: 10, reason: "Carga inicial" },
    });
    expect(entryRes.status()).toBe(201);

    await page.goto("/app/inventario");
    await expect(page.getByTestId(`inventory-stock-${sku}`)).toHaveText("10");

    // Intentar ajuste sin motivo -> debe ser rechazado con movement-error
    await page.getByTestId("inventory-adjust-btn").click();
    await page.getByTestId("movement-product-select").selectOption(prod.id);
    await page.getByTestId("movement-type-select").selectOption("ADJUSTMENT_OUT");
    await page.getByTestId("movement-qty-input").fill("2");
    await page.getByTestId("movement-reason-input").fill("");
    await page.getByTestId("movement-submit-btn").click();

    await expect(page.getByTestId("movement-error")).toBeVisible();
    await expect(page.getByTestId("movement-error")).toContainText("motivo");

    // Verificar también rechazo en API sin motivo (400)
    const apiNoReason = await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prod.id, type: "ADJUSTMENT_OUT", quantity: 2, reason: "   " },
    });
    expect(apiNoReason.status()).toBe(400);

    // Ahora con motivo válido -> se aplica y aparece en kárdex
    await page.getByTestId("movement-reason-input").fill("Merma por caja húmeda");
    await page.getByTestId("movement-submit-btn").click();

    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`inventory-stock-${sku}`)).toHaveText("8");
    await expect(page.getByTestId("movements-table")).toContainText("Merma por caja húmeda");
    await expect(page.getByTestId("movements-table")).toContainText("-2");
  });

  test("TC-HU07-03: Rechazo de ajuste negativo superior a la existencia actual", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Inv03";
    const { company, email } = await createTenantFixture({
      email: `owner_inv03_${ts}@test360.com`,
      name: "Owner Inv 03",
      password: pass,
      companyName: "Empresa Inventario 03",
      slug: `inv-03-${ts}`,
    });

    const sku = `CAF-NEG-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Prensa Francesa",
        sku,
        price: 35,
        cost: 18,
        trackStock: true,
        currentStock: 0,
        minStock: 2,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prod.id, type: "ENTRY", quantity: 4 },
    });

    await page.goto("/app/inventario");
    await expect(page.getByTestId(`inventory-stock-${sku}`)).toHaveText("4");

    // Intentar retirar 9 cuando solo hay 4 disponibles
    await page.getByTestId("inventory-adjust-btn").click();
    await page.getByTestId("movement-product-select").selectOption(prod.id);
    await page.getByTestId("movement-type-select").selectOption("ADJUSTMENT_OUT");
    await page.getByTestId("movement-qty-input").fill("9");
    await page.getByTestId("movement-reason-input").fill("Intento exceso");
    await page.getByTestId("movement-submit-btn").click();

    await expect(page.getByTestId("movement-error")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("movement-error")).toContainText("4 unidades disponibles");

    // Confirmar stock intacto en BD
    const check = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(check?.currentStock).toBe(4);
  });

  test("TC-HU07-04: Filtrado del historial de movimientos de inventario (kárdex)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Inv04";
    const { company, email } = await createTenantFixture({
      email: `owner_inv04_${ts}@test360.com`,
      name: "Owner Inv 04",
      password: pass,
      companyName: "Empresa Kárdex 04",
      slug: `inv-04-${ts}`,
    });

    const prodA = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Producto Kárdex A",
        sku: `KDX-A-${ts}`,
        price: 10,
        cost: 5,
        trackStock: true,
        currentStock: 0,
        minStock: 2,
      },
    });
    const prodB = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Producto Kárdex B",
        sku: `KDX-B-${ts}`,
        price: 20,
        cost: 8,
        trackStock: true,
        currentStock: 0,
        minStock: 2,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prodA.id, type: "ENTRY", quantity: 12, reason: "Entrada A" },
    });
    await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prodA.id, type: "ADJUSTMENT_OUT", quantity: 2, reason: "Ajuste Salida A" },
    });
    await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prodB.id, type: "ENTRY", quantity: 7, reason: "Entrada B" },
    });

    await page.goto("/app/inventario");
    const table = page.getByTestId("movements-table");
    await expect(table).toContainText("Entrada A");
    await expect(table).toContainText("Ajuste Salida A");
    await expect(table).toContainText("Entrada B");

    // Filtrar por producto A
    await page.getByTestId("movements-filter-product").selectOption(prodA.id);
    await expect(table).toContainText("Entrada A");
    await expect(table).not.toContainText("Entrada B");

    // Filtrar además por tipo ADJUSTMENT_OUT
    await page.getByTestId("movements-filter-type").selectOption("ADJUSTMENT_OUT");
    await expect(table).toContainText("Ajuste Salida A");
    await expect(table).not.toContainText("Entrada A");
  });

  test("TC-HU07-05: Indicador de stock bajo en tabla y contador de alertas en barra lateral", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Inv05";
    const { company, email } = await createTenantFixture({
      email: `owner_inv05_${ts}@test360.com`,
      name: "Owner Inv 05",
      password: pass,
      companyName: "Empresa Alertas 05",
      slug: `inv-05-${ts}`,
    });

    const skuLow = `LOW-${ts}`;
    const prodLow = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Decaf Molido",
        sku: skuLow,
        price: 16,
        cost: 7,
        trackStock: true,
        currentStock: 0,
        minStock: 5,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/inventario");
    // Stock 0 <= minStock 5 -> insignia de stock bajo visible y contador = 1 en sidebar
    await expect(page.getByTestId(`inventory-low-stock-badge-${skuLow}`)).toBeVisible();
    await expect(page.getByTestId("sidebar-low-stock-count")).toHaveText("1");

    // Reponer 10 unidades (> minStock 5) -> desaparece la insignia y el contador del sidebar
    await page.getByTestId("inventory-entry-btn").click();
    await page.getByTestId("movement-product-select").selectOption(prodLow.id);
    await page.getByTestId("movement-qty-input").fill("10");
    await page.getByTestId("movement-submit-btn").click();

    await expect(page.getByTestId(`inventory-stock-${skuLow}`)).toHaveText("10", { timeout: 10000 });
    await expect(page.getByTestId(`inventory-low-stock-badge-${skuLow}`)).toHaveCount(0);
    await expect(page.getByTestId("sidebar-low-stock-count")).toHaveCount(0);
  });

  test("TC-HU07-06: Verificación matemática de la invariante del kárdex e inmutabilidad", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Inv06";
    const { company, email } = await createTenantFixture({
      email: `owner_inv06_${ts}@test360.com`,
      name: "Owner Inv 06",
      password: pass,
      companyName: "Empresa Invariante 06",
      slug: `inv-06-${ts}`,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Termo Acero 500ml",
        sku: `INV-MATH-${ts}`,
        price: 28,
        cost: 12,
        trackStock: true,
        currentStock: 0,
        minStock: 3,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Secuencia de operaciones: +30, -5, +4, -7 => stock esperado = 22
    const ops = [
      { type: "ENTRY", quantity: 30, reason: "Compra inicial" },
      { type: "ADJUSTMENT_OUT", quantity: 5, reason: "Muestras comerciales" },
      { type: "ADJUSTMENT_IN", quantity: 4, reason: "Devolución conteo" },
      { type: "ADJUSTMENT_OUT", quantity: 7, reason: "Baja defecto fábrica" },
    ];

    let lastMovementId = "";
    for (const op of ops) {
      const res = await page.request.post("/api/v1/inventory/movements", {
        data: { productId: prod.id, ...op },
      });
      expect(res.status()).toBe(201);
      const body = await res.json();
      lastMovementId = body.movement.id;
    }

    // Invariante matemática: Product.currentStock === SUM(InventoryMovement.quantity)
    const freshProduct = await prisma.product.findUnique({ where: { id: prod.id } });
    const sumAgg = await prisma.inventoryMovement.aggregate({
      where: { productId: prod.id, companyId: company.id },
      _sum: { quantity: true },
    });

    expect(freshProduct?.currentStock).toBe(22);
    expect(sumAgg._sum.quantity).toBe(22);
    expect(freshProduct?.currentStock).toBe(sumAgg._sum.quantity);

    // Inmutabilidad: NO existen endpoints para editar o eliminar movimientos
    const putRes = await page.request.put("/api/v1/inventory/movements", { data: { quantity: 999 } });
    expect(putRes.status()).toBe(405);
    const deleteRes = await page.request.delete(`/api/v1/inventory/movements/${lastMovementId}`);
    expect(deleteRes.status()).toBe(404);
    const patchRes = await page.request.patch(`/api/v1/inventory/movements/${lastMovementId}`, {
      data: { quantity: 0 },
    });
    expect(patchRes.status()).toBe(404);
  });

  test("TC-HU07-07: Concurrencia en descuento de última unidad disponible (nunca negativo)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Inv07";
    const { company, email } = await createTenantFixture({
      email: `owner_inv07_${ts}@test360.com`,
      name: "Owner Inv 07",
      password: pass,
      companyName: "Empresa Concurrencia 07",
      slug: `inv-07-${ts}`,
    });

    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Edición Única Geisha",
        sku: `CONC-${ts}`,
        price: 90,
        cost: 40,
        trackStock: true,
        currentStock: 0,
        minStock: 1,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // Ingresar exactamente 1 unidad
    const entryRes = await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prod.id, type: "ENTRY", quantity: 1, reason: "Última bolsa" },
    });
    expect(entryRes.status()).toBe(201);

    // Disparar dos ajustes negativos simultáneos sobre la última unidad
    const [res1, res2] = await Promise.all([
      page.request.post("/api/v1/inventory/movements", {
        data: { productId: prod.id, type: "ADJUSTMENT_OUT", quantity: 1, reason: "Ajuste concurrente 1" },
      }),
      page.request.post("/api/v1/inventory/movements", {
        data: { productId: prod.id, type: "ADJUSTMENT_OUT", quantity: 1, reason: "Ajuste concurrente 2" },
      }),
    ]);

    const statuses = [res1.status(), res2.status()].sort();
    expect(statuses).toEqual([201, 409]);

    // Verificar en BD: stock exactamente 0 (jamás negativo) y suma de movimientos === 0
    const freshProduct = await prisma.product.findUnique({ where: { id: prod.id } });
    const sumAgg = await prisma.inventoryMovement.aggregate({
      where: { productId: prod.id },
      _sum: { quantity: true },
    });
    expect(freshProduct?.currentStock).toBe(0);
    expect(sumAgg._sum.quantity).toBe(0);
  });

  test("TC-HU07-08: Permisos de inventario por rol (Vendedor 403, Almacén 201) y aislamiento (404)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Inv08";

    const companyA = await prisma.company.create({
      data: { name: "Empresa Perm Inv A", slug: `inv-perm-a-${ts}` },
    });
    const companyB = await prisma.company.create({
      data: { name: "Empresa Perm Inv B", slug: `inv-perm-b-${ts}` },
    });

    const sellerEmail = `seller_inv08_${ts}@test360.com`;
    const whEmail = `warehouse_inv08_${ts}@test360.com`;

    const seller = await prisma.user.create({
      data: {
        name: "Vendedor Inv",
        email: sellerEmail,
        accounts: { create: { accountId: sellerEmail, providerId: "credentials", password: hashPassword(pass) } },
      },
    });
    const warehouse = await prisma.user.create({
      data: {
        name: "Almacén Inv",
        email: whEmail,
        accounts: { create: { accountId: whEmail, providerId: "credentials", password: hashPassword(pass) } },
      },
    });

    await prisma.membership.createMany({
      data: [
        { userId: seller.id, companyId: companyA.id, role: "SELLER", status: "ACTIVE" },
        { userId: warehouse.id, companyId: companyA.id, role: "WAREHOUSE", status: "ACTIVE" },
      ],
    });

    const prodA = await prisma.product.create({
      data: {
        companyId: companyA.id,
        type: "PRODUCT",
        name: "Prod Inv A",
        sku: `PI-A-${ts}`,
        price: 15,
        cost: 7,
        trackStock: true,
        currentStock: 0,
        minStock: 2,
      },
    });

    const prodB = await prisma.product.create({
      data: {
        companyId: companyB.id,
        type: "PRODUCT",
        name: "Prod Inv B Ajeno",
        sku: `PI-B-${ts}`,
        price: 25,
        cost: 12,
        trackStock: true,
        currentStock: 0,
        minStock: 2,
      },
    });

    // 1. Vendedor (SELLER): puede consultar existencias (200), pero NO registrar movimientos (403)
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(sellerEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const sellerGetRes = await page.request.get("/api/v1/inventory");
    expect(sellerGetRes.status()).toBe(200);
    const sellerInvJson = await sellerGetRes.json();
    expect(sellerInvJson.canManage).toBe(false);
    expect("cost" in sellerInvJson.items[0]).toBe(false);

    const sellerPostRes = await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prodA.id, type: "ENTRY", quantity: 5 },
    });
    expect(sellerPostRes.status()).toBe(403);

    // 2. Almacén (WAREHOUSE): puede registrar movimientos en su empresa (201), pero producto de empresa B -> 404
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(whEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const whPostOwn = await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prodA.id, type: "ENTRY", quantity: 10, reason: "Recepción almacén" },
    });
    expect(whPostOwn.status()).toBe(201);

    const whPostForeign = await page.request.post("/api/v1/inventory/movements", {
      data: { productId: prodB.id, type: "ENTRY", quantity: 5, reason: "Intento cross-tenant" },
    });
    expect(whPostForeign.status()).toBe(404);

    const whGetForeignKardex = await page.request.get(
      `/api/v1/inventory/movements?productId=${prodB.id}`
    );
    expect(whGetForeignKardex.status()).toBe(404);
  });
});
