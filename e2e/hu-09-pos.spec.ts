import { test, expect } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";
import {
  calculateCartTotals,
  roundHalfUpInt,
  roundMoney,
  validateDiscountLimits,
} from "../src/lib/sales-calculator";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function createPosTenant(opts: {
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

  return { user, company, email: normalizedEmail };
}

test.describe("HU-09: Punto de venta: carrito y descuentos", () => {
  test.beforeEach(async () => {
    test.setTimeout(60000);
  });

  test("TC-HU09-01: Navegación, búsqueda de productos en POS y productos agotados deshabilitados", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Pos01";
    const { company, email } = await createPosTenant({
      email: `seller_pos01_${ts}@test360.com`,
      name: "Vendedor POS 01",
      password: pass,
      companyName: "Empresa POS 01",
      slug: `pos-01-${ts}`,
      role: "SELLER",
    });

    const catBebidas = await prisma.productCategory.create({
      data: { companyId: company.id, name: "Bebidas" },
    });
    const catAcc = await prisma.productCategory.create({
      data: { companyId: company.id, name: "Accesorios" },
    });

    await prisma.product.createMany({
      data: [
        {
          companyId: company.id,
          categoryId: catBebidas.id,
          type: "PRODUCT",
          name: "Latte Vainilla",
          sku: `POS-LAT-${ts}`,
          price: 5.5,
          cost: 2,
          trackStock: true,
          currentStock: 10,
        },
        {
          companyId: company.id,
          categoryId: catAcc.id,
          type: "PRODUCT",
          name: "Vaso Térmico Agotado",
          sku: `POS-OUT-${ts}`,
          price: 25,
          cost: 12,
          trackStock: true,
          currentStock: 0,
        },
        {
          companyId: company.id,
          categoryId: catBebidas.id,
          type: "PRODUCT",
          name: "Producto Inactivo",
          sku: `POS-INA-${ts}`,
          price: 10,
          cost: 4,
          trackStock: true,
          currentStock: 5,
          isActive: false,
        },
      ],
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");
    await expect(page.getByTestId("pos-cart-empty")).toBeVisible({ timeout: 15000 });

    // Producto activo con stock habilitado, agotado deshabilitado, inactivo ausente
    await expect(page.getByTestId(`pos-product-card-POS-LAT-${ts}`)).toBeEnabled();
    await expect(page.getByTestId(`pos-product-card-POS-OUT-${ts}`)).toBeDisabled();
    await expect(page.getByTestId(`pos-product-card-POS-INA-${ts}`)).toHaveCount(0);

    // Filtrar por chip de categoría Bebidas
    await page.getByTestId(`pos-category-chip-${catBebidas.id}`).click();
    await expect(page.getByTestId(`pos-product-card-POS-LAT-${ts}`)).toBeVisible();
    await expect(page.getByTestId(`pos-product-card-POS-OUT-${ts}`)).toHaveCount(0);

    // Buscar por SKU en todas las categorías
    await page.getByTestId("pos-category-chip-all").click();
    await page.getByTestId("pos-search-input").fill(`POS-OUT-${ts}`);
    await expect(page.getByTestId(`pos-product-card-POS-OUT-${ts}`)).toBeVisible();
    await expect(page.getByTestId(`pos-product-card-POS-LAT-${ts}`)).toHaveCount(0);
  });

  test("TC-HU09-02: Manipulación de cantidades en carrito, límite de stock y servicios sin límite", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Pos02";
    const { company, email } = await createPosTenant({
      email: `seller_pos02_${ts}@test360.com`,
      name: "Vendedor POS 02",
      password: pass,
      companyName: "Empresa POS 02",
      slug: `pos-02-${ts}`,
      role: "SELLER",
    });

    const skuProd = `STK-2-${ts}`;
    const skuSrv = `SRV-INF-${ts}`;
    await prisma.product.createMany({
      data: [
        {
          companyId: company.id,
          type: "PRODUCT",
          name: "Bolsa Café 2u",
          sku: skuProd,
          price: 15,
          cost: 7,
          trackStock: true,
          currentStock: 2,
        },
        {
          companyId: company.id,
          type: "SERVICE",
          name: "Asesoría Barista",
          sku: skuSrv,
          price: 30,
          cost: 5,
          trackStock: false,
          currentStock: 0,
        },
      ],
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");

    // Tocar producto con stock=2 tres veces -> tope en 2
    const prodCard = page.getByTestId(`pos-product-card-${skuProd}`);
    await prodCard.click();
    await expect(page.getByTestId(`pos-line-qty-${skuProd}`)).toHaveText("1");
    await prodCard.click();
    await expect(page.getByTestId(`pos-line-qty-${skuProd}`)).toHaveText("2");
    await page.getByTestId(`pos-line-inc-${skuProd}`).click();
    await expect(page.getByTestId(`pos-line-qty-${skuProd}`)).toHaveText("2");

    // Decrementar a 1 y luego eliminar línea
    await page.getByTestId(`pos-line-dec-${skuProd}`).click();
    await expect(page.getByTestId(`pos-line-qty-${skuProd}`)).toHaveText("1");
    await page.getByTestId(`pos-line-remove-${skuProd}`).click();
    await expect(page.getByTestId(`pos-cart-line-${skuProd}`)).toHaveCount(0);

    // Servicio sin límite de stock: se puede incrementar libremente
    const srvCard = page.getByTestId(`pos-product-card-${skuSrv}`);
    await srvCard.click();
    await page.getByTestId(`pos-line-inc-${skuSrv}`).click();
    await page.getByTestId(`pos-line-inc-${skuSrv}`).click();
    await expect(page.getByTestId(`pos-line-qty-${skuSrv}`)).toHaveText("3");
  });

  test("TC-HU09-03: Descuentos por línea y global sincronizados con /api/v1/sales/preview", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Pos03";
    const { company, email } = await createPosTenant({
      email: `owner_pos03_${ts}@test360.com`,
      name: "Owner POS 03",
      password: pass,
      companyName: "Empresa POS 03",
      slug: `pos-03-${ts}`,
      role: "OWNER",
    });

    const sku = `DESC-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Café Reserva",
        sku,
        price: 100,
        cost: 40,
        taxRate: 0.16,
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
    await page.getByTestId(`pos-line-inc-${sku}`).click(); // 2 x 100 = 200

    // Descuento por línea 10% (-20 -> 180) y descuento global 5% (-9 -> 171)
    await page.getByTestId(`pos-line-discount-${sku}`).fill("10");
    await page.getByTestId("pos-global-discount-input").fill("5");

    // Verificar respuesta directa del servidor
    const apiRes = await page.request.post("/api/v1/sales/preview", {
      data: {
        items: [{ productId: prod.id, quantity: 2, discountType: "PERCENT", discountValue: 10 }],
        globalDiscountType: "PERCENT",
        globalDiscountValue: 5,
      },
    });
    expect(apiRes.status()).toBe(200);
    const { preview } = await apiRes.json();
    expect(preview.subtotal).toBe(200);
    expect(preview.discountTotal).toBe(29);
    expect(preview.total).toBe(171);

    // Verificar coincidencia exacta en los indicadores de la UI
    await expect(page.getByTestId("pos-subtotal")).toContainText("200,00");
    await expect(page.getByTestId("pos-discount-total")).toContainText("29,00");
    await expect(page.getByTestId("pos-cart-total")).toContainText("171,00");
    await expect(page.getByTestId("pos-tax-total")).toContainText(
      preview.taxTotal.toFixed(2).replace(".", ",")
    );
  });

  test("TC-HU09-04: Límite de descuento para rol Vendedor y autorización para Administrador", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Pos04";
    const company = await prisma.company.create({
      data: {
        name: "Empresa Límites POS",
        slug: `pos-lim-${ts}`,
        maxSellerDiscount: 10,
      },
    });

    const sellerEmail = `seller_lim_${ts}@test360.com`;
    const adminEmail = `admin_lim_${ts}@test360.com`;

    const seller = await prisma.user.create({
      data: {
        name: "Vendedor Lim",
        email: sellerEmail,
        accounts: {
          create: { accountId: sellerEmail, providerId: "credentials", password: hashPassword(pass) },
        },
      },
    });
    const admin = await prisma.user.create({
      data: {
        name: "Admin Lim",
        email: adminEmail,
        accounts: {
          create: { accountId: adminEmail, providerId: "credentials", password: hashPassword(pass) },
        },
      },
    });

    await prisma.membership.createMany({
      data: [
        { userId: seller.id, companyId: company.id, role: "SELLER", status: "ACTIVE" },
        { userId: admin.id, companyId: company.id, role: "ADMIN", status: "ACTIVE" },
      ],
    });

    const sku = `LIM-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Cafetera Italiana",
        sku,
        price: 50,
        cost: 20,
        trackStock: true,
        currentStock: 10,
      },
    });

    // 1. Login como SELLER -> descuento 15% bloqueado (UI y API 400)
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(sellerEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");
    await page.getByTestId(`pos-product-card-${sku}`).click();
    await page.getByTestId("pos-global-discount-input").fill("15");

    await expect(page.getByTestId("pos-discount-error")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("pos-checkout-btn")).toBeDisabled();

    const sellerApi = await page.request.post("/api/v1/sales/preview", {
      data: {
        items: [{ productId: prod.id, quantity: 1, discountType: "PERCENT", discountValue: 0 }],
        globalDiscountType: "PERCENT",
        globalDiscountValue: 15,
      },
    });
    expect(sellerApi.status()).toBe(400);

    // 2. Login como ADMIN -> descuento 25% autorizado (UI habilitada y API 200)
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(adminEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");
    await page.getByTestId(`pos-product-card-${sku}`).click();
    await page.getByTestId("pos-global-discount-input").fill("25");

    await expect(page.getByTestId("pos-discount-error")).toHaveCount(0);
    await expect(page.getByTestId("pos-checkout-btn")).toBeEnabled();

    const adminApi = await page.request.post("/api/v1/sales/preview", {
      data: {
        items: [{ productId: prod.id, quantity: 1, discountType: "PERCENT", discountValue: 0 }],
        globalDiscountType: "PERCENT",
        globalDiscountValue: 25,
      },
    });
    expect(adminApi.status()).toBe(200);
  });

  test("TC-HU09-05: Suite unitaria de precisión decimal, redondeo half-up e impuestos heterogéneos", async () => {
    // 1. Redondeo half-up exacto
    expect(roundHalfUpInt(100.5)).toBe(101);
    expect(roundHalfUpInt(100.49)).toBe(100);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(2.675)).toBe(2.68);

    // 2. Impuestos distintos (16% y 0%) + descuentos combinados (línea % + global importe)
    const calc = calculateCartTotals({
      lines: [
        {
          productId: "p1",
          sku: "A",
          name: "Gravado 16%",
          unitPrice: 11.6,
          taxRate: 0.16,
          quantity: 3, // bruto 34.80
          discountType: "PERCENT",
          discountValue: 10, // desc línea 3.48 -> 31.32
        },
        {
          productId: "p2",
          sku: "B",
          name: "Exento 0%",
          unitPrice: 9.99,
          taxRate: 0,
          quantity: 2, // bruto 19.98
          discountType: "AMOUNT",
          discountValue: 1.98, // desc línea 1.98 -> 18.00
        },
      ],
      globalDiscountType: "AMOUNT",
      globalDiscountValue: 5,
    });

    expect(calc.subtotal).toBe(54.78);
    expect(calc.lineDiscountTotal).toBe(5.46);
    expect(calc.globalDiscountAmount).toBe(5);
    expect(calc.discountTotal).toBe(10.46);
    expect(calc.total).toBe(44.32);
    // Invariante: base + tax === total en cada línea y en el agregado
    for (const l of calc.lines) {
      expect(roundMoney(l.taxBase + l.taxAmount)).toBe(l.netTotal);
      expect(l.netTotal).toBeGreaterThanOrEqual(0);
    }
    expect(roundMoney(calc.taxBaseTotal + calc.taxTotal)).toBe(calc.total);
    // Línea exenta tiene impuesto 0
    expect(calc.lines[1].taxAmount).toBe(0);

    // 3. Descuento desproporcionado nunca genera totales negativos
    const clamped = calculateCartTotals({
      lines: [
        {
          productId: "p3",
          sku: "C",
          name: "Item",
          unitPrice: 10,
          taxRate: 0.19,
          quantity: 1,
          discountType: "AMOUNT",
          discountValue: 500,
        },
      ],
      globalDiscountType: "AMOUNT",
      globalDiscountValue: 200,
    });
    expect(clamped.total).toBe(0);
    expect(clamped.taxTotal).toBe(0);
    expect(clamped.discountTotal).toBe(10);

    // 4. Validación de límite por rol
    expect(validateDiscountLimits(calc, false, 10).allowed).toBe(false);
    expect(validateDiscountLimits(calc, true, 10).allowed).toBe(true);
  });

  test("TC-HU09-06: Selección de cliente y creación exprés desde el POS (Consumidor final por defecto)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Pos06";
    const { company, email } = await createPosTenant({
      email: `seller_pos06_${ts}@test360.com`,
      name: "Vendedor POS 06",
      password: pass,
      companyName: "Empresa POS Clientes",
      slug: `pos-06-${ts}`,
      role: "SELLER",
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");

    // Por defecto "Consumidor final" (value = "")
    const customerSelect = page.getByTestId("pos-customer-select");
    await expect(customerSelect).toHaveValue("");
    await expect(customerSelect).toContainText("Consumidor final");

    // Creación rápida de cliente con nombre y teléfono
    await page.getByTestId("pos-customer-quick-create").click();
    const quickName = `Cliente Rápido ${ts}`;
    await page.getByTestId("pos-quick-customer-name").fill(quickName);
    await page.getByTestId("pos-quick-customer-phone").fill("3009876543");
    await page.getByTestId("pos-quick-customer-save").click();

    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });

    // Confirmar creación en BD y selección automática en el selector
    const dbCust = await prisma.customer.findFirst({
      where: { companyId: company.id, name: quickName },
    });
    expect(dbCust).not.toBeNull();
    await expect(customerSelect).toHaveValue(dbCust!.id);
  });

  test("TC-HU09-07: Ergonomía táctil en tablet horizontal (1024x768), vertical (768x1024) y atajo F2", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Pos07";
    const { company, email } = await createPosTenant({
      email: `seller_pos07_${ts}@test360.com`,
      name: "Vendedor Tablet",
      password: pass,
      companyName: "Empresa POS Tablet",
      slug: `pos-07-${ts}`,
      role: "SELLER",
    });

    const sku = `TAB-${ts}`;
    await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Espresso Doble",
        sku,
        price: 4.5,
        cost: 1.5,
        trackStock: true,
        currentStock: 20,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    // 1. Tablet horizontal 1024x768
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/app/pos");
    await expect(page.getByTestId(`pos-product-card-${sku}`)).toBeVisible();
    await expect(page.getByTestId("pos-cart")).toBeVisible();

    const overflowLandscape = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowLandscape).toBe(false);

    // Atajo F2 enfoca pos-search-input
    await page.keyboard.press("F2");
    await expect(page.getByTestId("pos-search-input")).toBeFocused();

    // 2. Tablet vertical 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByTestId(`pos-product-card-${sku}`)).toBeVisible();
    await page.getByTestId(`pos-product-card-${sku}`).click();
    await expect(page.getByTestId(`pos-cart-line-${sku}`)).toBeVisible();

    const overflowPortrait = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowPortrait).toBe(false);
  });

  test("TC-HU09-08: Denegación de acceso al POS para rol Almacén (UI y API 403)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Pos08";
    const { email } = await createPosTenant({
      email: `wh_pos08_${ts}@test360.com`,
      name: "Almacén POS",
      password: pass,
      companyName: "Empresa POS Restringido",
      slug: `pos-08-${ts}`,
      role: "WAREHOUSE",
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/pos");
    await expect(page.getByTestId("forbidden-page")).toBeVisible({ timeout: 15000 });

    const apiRes = await page.request.post("/api/v1/sales/preview", {
      data: { items: [] },
    });
    expect(apiRes.status()).toBe(403);
  });
});
