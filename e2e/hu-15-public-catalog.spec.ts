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

async function createCatalogTenant(opts: {
  email: string;
  name: string;
  password: string;
  companyName: string;
  slug: string;
  isCatalogActive?: boolean;
  primaryColor?: string;
  catalogMessage?: string;
}) {
  const company = await prisma.company.create({
    data: {
      name: opts.companyName,
      slug: opts.slug,
      currency: "USD",
      primaryColor: opts.primaryColor ?? "#8b4513",
      secondaryColor: "#d97706",
      isCatalogActive: opts.isCatalogActive ?? true,
      catalogMessage: opts.catalogMessage ?? "Catálogo digital de prueba",
    },
  });

  const { user, email } = await createUserWithMembership({
    email: opts.email,
    name: opts.name,
    password: opts.password,
    companyId: company.id,
    role: "OWNER",
  });

  return { user, company, email };
}

test.describe("HU-15: Catálogo digital público con enlace y QR", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  test("TC-HU15-01: Habilitación del catálogo público, validación de slug único y copia de enlace", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat01";
    const occupiedSlug = `ocupado-${ts}`;

    await prisma.company.create({
      data: {
        name: "Empresa Ocupada",
        slug: occupiedSlug,
      },
    });

    const { email } = await createCatalogTenant({
      email: `owner_c01_${ts}@test360.com`,
      name: "Owner Cat 01",
      password: pass,
      companyName: "Tienda Catálogo 01",
      slug: `inicial-c01-${ts}`,
      isCatalogActive: false,
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/configuracion/empresa");
    await expect(page.getByTestId("catalog-settings-enabled-toggle")).not.toBeChecked();

    // Activar catálogo e intentar guardar con slug ya ocupado por otra empresa -> error 409
    await page.getByTestId("catalog-settings-enabled-toggle").check({ force: true });
    await page.getByTestId("catalog-slug-input").fill(occupiedSlug);
    await page.getByTestId("settings-save-btn").click();
    await expect(page.getByTestId("catalog-slug-error")).toBeVisible({ timeout: 10000 });

    // Intentar slug con formato inválido
    await page.getByTestId("catalog-slug-input").fill("slug invalido!!");
    await page.getByTestId("settings-save-btn").click();
    await expect(page.getByTestId("catalog-slug-error")).toBeVisible({ timeout: 10000 });

    // Guardar slug válido y único
    const finalSlug = `tienda-cat-01-${ts}`;
    await page.getByTestId("catalog-slug-input").fill(finalSlug);
    await page.getByTestId("settings-save-btn").click();

    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("catalog-public-url")).toContainText(`/c/${finalSlug}`);
    await expect(page.getByTestId("catalog-view-btn")).toHaveAttribute("href", `/c/${finalSlug}`);
    await page.getByTestId("catalog-copy-link-btn").click();
    await expect(page.getByTestId("catalog-copy-link-btn")).toContainText("Copiado");
  });

  test("TC-HU15-02: Generación local del código QR descargable en PNG y permisos por rol", async ({
    page,
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat02";
    const slug = `qr-cat-02-${ts}`;
    const { company, email } = await createCatalogTenant({
      email: `owner_c02_${ts}@test360.com`,
      name: "Owner Cat 02",
      password: pass,
      companyName: "Empresa QR 02",
      slug,
    });

    const { email: sellerEmail } = await createUserWithMembership({
      email: `seller_c02_${ts}@test360.com`,
      name: "Seller QR 02",
      password: pass,
      companyId: company.id,
      role: "SELLER",
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/configuracion/empresa");
    await expect(page.getByTestId("catalog-qr-image")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("catalog-qr-download-btn")).toBeVisible();

    // Descargar QR PNG y validar cabecera binaria PNG + URL oficial
    const qrRes = await page.request.get("/api/v1/companies/current/catalog-qr?download=1");
    expect(qrRes.status()).toBe(200);
    expect(qrRes.headers()["content-type"]).toContain("image/png");
    expect(qrRes.headers()["content-disposition"]).toContain(`qr-catalogo-${slug}.png`);
    expect(qrRes.headers()["x-catalog-url"]).toContain(`/c/${slug}`);

    const buf = await qrRes.body();
    expect(buf.length).toBeGreaterThan(500);
    // Firma mágica PNG: 89 50 4E 47 0D 0A 1A 0A
    expect(buf[0]).toBe(0x89);
    expect(buf[1]).toBe(0x50);
    expect(buf[2]).toBe(0x4e);
    expect(buf[3]).toBe(0x47);

    // Rol SELLER no puede generar/configurar QR -> 403
    const sellerCtx = await browser.newContext({ baseURL: "http://localhost:3100" });
    await sellerCtx.request.post("/api/v1/auth/login", {
      data: { email: sellerEmail, password: pass },
    });
    const sellerQr = await sellerCtx.request.get("/api/v1/companies/current/catalog-qr");
    expect(sellerQr.status()).toBe(403);
    await sellerCtx.close();
  });

  test("TC-HU15-03: Carga de catálogo público sin autenticación con marca, búsqueda, categorías y agotados", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat03";
    const slug = `vitrina-03-${ts}`;
    const { company } = await createCatalogTenant({
      email: `owner_c03_${ts}@test360.com`,
      name: "Owner Cat 03",
      password: pass,
      companyName: "Cafetería Vitrina 03",
      slug,
      primaryColor: "#7c2d12",
      catalogMessage: "Café de origen recién tostado",
    });

    const catBebidas = await prisma.productCategory.create({
      data: { companyId: company.id, name: "Café en Grano" },
    });
    const catAcc = await prisma.productCategory.create({
      data: { companyId: company.id, name: "Accesorios" },
    });

    const skuAvail = `PUB-AV-${ts}`;
    const skuOut = `PUB-OUT-${ts}`;
    const skuHidden = `PUB-HID-${ts}`;
    const skuSrv = `PUB-SRV-${ts}`;

    await prisma.product.createMany({
      data: [
        {
          companyId: company.id,
          categoryId: catBebidas.id,
          type: "PRODUCT",
          name: "Grano Supremo 500g",
          sku: skuAvail,
          price: 24.5,
          cost: 11.25,
          trackStock: true,
          currentStock: 12,
          isPublished: true,
          isActive: true,
        },
        {
          companyId: company.id,
          categoryId: catAcc.id,
          type: "PRODUCT",
          name: "Prensa Agotada",
          sku: skuOut,
          price: 42,
          cost: 20,
          trackStock: true,
          currentStock: 0,
          isPublished: true,
          isActive: true,
        },
        {
          companyId: company.id,
          categoryId: catBebidas.id,
          type: "PRODUCT",
          name: "Producto Privado No Publicado",
          sku: skuHidden,
          price: 99,
          cost: 50,
          trackStock: true,
          currentStock: 10,
          isPublished: false,
          isActive: true,
        },
        {
          companyId: company.id,
          categoryId: catAcc.id,
          type: "SERVICE",
          name: "Taller de Filtrados",
          sku: skuSrv,
          price: 35,
          cost: 5,
          trackStock: false,
          currentStock: 0,
          isPublished: true,
          isActive: true,
        },
      ],
    });

    // Contexto completamente anónimo (sin sesión)
    const anonCtx = await browser.newContext({ baseURL: "http://localhost:3100" });
    const page = await anonCtx.newPage();
    await page.goto(`/c/${slug}`);

    await expect(page.getByTestId("public-catalog-header")).toBeVisible({ timeout: 25000 });
    await expect(page.getByTestId("public-catalog-header")).toContainText("Cafetería Vitrina 03");
    await expect(page.getByTestId("public-catalog-logo")).toBeVisible();

    // Publicados visibles; no publicado oculto
    await expect(page.getByTestId(`public-product-card-${skuAvail}`)).toBeVisible();
    await expect(page.getByTestId(`public-product-add-${skuAvail}`)).toBeVisible();
    await expect(page.getByTestId(`public-product-card-${skuOut}`)).toBeVisible();
    await expect(page.getByTestId(`public-product-out-of-stock-${skuOut}`)).toContainText("Agotado");
    await expect(page.getByTestId(`public-product-add-${skuOut}`)).toHaveCount(0);
    await expect(page.getByTestId(`public-product-card-${skuSrv}`)).toBeVisible();
    await expect(page.getByTestId(`public-product-add-${skuSrv}`)).toBeVisible();
    await expect(page.getByTestId(`public-product-card-${skuHidden}`)).toHaveCount(0);

    // Filtro por categoría
    await page.getByTestId(`public-category-chip-${catBebidas.id}`).click();
    await expect(page.getByTestId(`public-product-card-${skuAvail}`)).toBeVisible();
    await expect(page.getByTestId(`public-product-card-${skuSrv}`)).toHaveCount(0);

    // Volver a Todos y buscar por texto
    await page.getByTestId("public-category-chip-all").click();
    await page.getByTestId("public-search-input").fill("Filtrados");
    await expect(page.getByTestId(`public-product-card-${skuSrv}`)).toBeVisible();
    await expect(page.getByTestId(`public-product-card-${skuAvail}`)).toHaveCount(0);

    await anonCtx.close();
  });

  test("TC-HU15-04: Ausencia estricta de costos, stock exacto y datos privados en la API pública", async ({
    request,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat04";
    const slugA = `priv-04a-${ts}`;
    const slugB = `priv-04b-${ts}`;

    const { company: compA } = await createCatalogTenant({
      email: `owner_c04a_${ts}@test360.com`,
      name: "Owner Cat 04 A",
      password: pass,
      companyName: "Empresa Segura A",
      slug: slugA,
    });
    const { company: compB } = await createCatalogTenant({
      email: `owner_c04b_${ts}@test360.com`,
      name: "Owner Cat 04 B",
      password: pass,
      companyName: "Empresa Segura B",
      slug: slugB,
    });

    await prisma.customer.create({
      data: {
        companyId: compA.id,
        name: "Cliente Confidencial A",
        email: `confidencial_${ts}@privado.com`,
      },
    });

    await prisma.product.createMany({
      data: [
        {
          companyId: compA.id,
          type: "PRODUCT",
          name: "Producto Visible A",
          sku: `VIS-A-${ts}`,
          price: 30,
          cost: 12.34,
          trackStock: true,
          currentStock: 47,
          minStock: 9,
          isPublished: true,
          isActive: true,
        },
        {
          companyId: compA.id,
          type: "PRODUCT",
          name: "Producto Oculto A",
          sku: `HID-A-${ts}`,
          price: 88,
          cost: 44,
          trackStock: true,
          currentStock: 5,
          isPublished: false,
          isActive: true,
        },
        {
          companyId: compB.id,
          type: "PRODUCT",
          name: "Producto Empresa B",
          sku: `VIS-B-${ts}`,
          price: 55,
          cost: 22,
          trackStock: true,
          currentStock: 10,
          isPublished: true,
          isActive: true,
        },
      ],
    });

    const res = await request.get(`/api/v1/public/catalog/${slugA}`);
    expect(res.status()).toBe(200);
    const json = await res.json();
    const rawText = JSON.stringify(json);

    expect(json.products).toHaveLength(1);
    const p = json.products[0];
    expect(p.sku).toBe(`VIS-A-${ts}`);
    expect(p.inStock).toBe(true);
    expect("cost" in p).toBe(false);
    expect("currentStock" in p).toBe(false);
    expect("minStock" in p).toBe(false);
    expect("companyId" in p).toBe(false);

    // No se filtran costos, stock exacto, clientes ni productos ocultos o de Empresa B
    expect(rawText).not.toContain("12.34");
    expect(rawText).not.toContain("47");
    expect(rawText).not.toContain("Cliente Confidencial A");
    expect(rawText).not.toContain(`HID-A-${ts}`);
    expect(rawText).not.toContain(`VIS-B-${ts}`);
  });

  test("TC-HU15-05: Diseño responsive de 2 columnas en móvil 360px sin desbordamiento horizontal", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat05";
    const slug = `movil-05-${ts}`;
    const { company } = await createCatalogTenant({
      email: `owner_c05_${ts}@test360.com`,
      name: "Owner Cat 05",
      password: pass,
      companyName: "Tienda Móvil 360",
      slug,
    });

    const sku1 = `M1-${ts}`;
    const sku2 = `M2-${ts}`;
    await prisma.product.createMany({
      data: [
        {
          companyId: company.id,
          type: "PRODUCT",
          name: "Café Altura Especial Edición Premium 340g",
          sku: sku1,
          price: 18,
          cost: 8,
          trackStock: true,
          currentStock: 10,
          isPublished: true,
          isActive: true,
        },
        {
          companyId: company.id,
          type: "PRODUCT",
          name: "Molino Manual de Precisión Acero",
          sku: sku2,
          price: 49,
          cost: 22,
          trackStock: true,
          currentStock: 6,
          isPublished: true,
          isActive: true,
        },
      ],
    });

    const mobileCtx = await browser.newContext({
      baseURL: "http://localhost:3100",
      viewport: { width: 360, height: 780 },
    });
    const page = await mobileCtx.newPage();
    await page.goto(`/c/${slug}`);

    await expect(page.getByTestId(`public-product-card-${sku1}`)).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId(`public-product-card-${sku2}`)).toBeVisible();

    // Comprobar cero desbordamiento horizontal a 360px
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(360);

    // Comprobar disposición de 2 columnas lado a lado
    const box1 = await page.getByTestId(`public-product-card-${sku1}`).boundingBox();
    const box2 = await page.getByTestId(`public-product-card-${sku2}`).boundingBox();
    expect(box1).not.toBeNull();
    expect(box2).not.toBeNull();
    expect(Math.abs(box1!.y - box2!.y)).toBeLessThan(10);
    expect(Math.abs(box2!.x - box1!.x)).toBeGreaterThan(100);

    await mobileCtx.close();
  });

  test("TC-HU15-06: Manejo de catálogo desactivado y slug inexistente (vista no disponible y 404)", async ({
    browser,
    request,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat06";
    const disabledSlug = `inactivo-06-${ts}`;

    await createCatalogTenant({
      email: `owner_c06_${ts}@test360.com`,
      name: "Owner Cat 06",
      password: pass,
      companyName: "Empresa Inactiva 06",
      slug: disabledSlug,
      isCatalogActive: false,
    });

    // API pública retorna 404 para catálogo desactivado y para slug inexistente
    expect((await request.get(`/api/v1/public/catalog/${disabledSlug}`)).status()).toBe(404);
    expect((await request.get(`/api/v1/public/catalog/no-existe-${ts}`)).status()).toBe(404);

    // UI pública muestra public-catalog-not-found en ambos casos
    const anonCtx = await browser.newContext({ baseURL: "http://localhost:3100" });
    const page = await anonCtx.newPage();

    await page.goto(`/c/${disabledSlug}`);
    await expect(page.getByTestId("public-catalog-not-found")).toBeVisible({ timeout: 20000 });

    await page.goto(`/c/no-existe-${ts}`);
    await expect(page.getByTestId("public-catalog-not-found")).toBeVisible();

    await anonCtx.close();
  });

  test("TC-HU15-07: Operación del carrito público flotante y persistencia local en móvil 360px", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat07";
    const slug = `carrito-07-${ts}`;
    const { company } = await createCatalogTenant({
      email: `owner_c07_${ts}@test360.com`,
      name: "Owner Cat 07",
      password: pass,
      companyName: "Tienda Carrito 07",
      slug,
    });

    const skuA = `CART-A-${ts}`;
    const skuB = `CART-B-${ts}`;
    await prisma.product.createMany({
      data: [
        {
          companyId: company.id,
          type: "PRODUCT",
          name: "Bolsa Café 250g",
          sku: skuA,
          price: 15,
          cost: 6,
          trackStock: true,
          currentStock: 20,
          isPublished: true,
          isActive: true,
        },
        {
          companyId: company.id,
          type: "SERVICE",
          name: "Cata Privada",
          sku: skuB,
          price: 40,
          cost: 10,
          trackStock: false,
          currentStock: 0,
          isPublished: true,
          isActive: true,
        },
      ],
    });

    const mobileCtx = await browser.newContext({
      baseURL: "http://localhost:3100",
      viewport: { width: 360, height: 780 },
    });
    const page = await mobileCtx.newPage();
    await page.goto(`/c/${slug}`);

    await expect(page.getByTestId("public-cart-count")).toHaveText("0", { timeout: 20000 });

    // Añadir 2 unidades de skuA y 1 de skuB
    await page.getByTestId(`public-product-add-${skuA}`).click();
    await page.getByTestId(`public-product-add-${skuA}`).click();
    await page.getByTestId(`public-product-add-${skuB}`).click();
    await expect(page.getByTestId("public-cart-count")).toHaveText("3");

    // Abrir drawer del carrito y modificar cantidad
    await page.getByTestId("public-cart-fab").click();
    await expect(page.getByTestId(`public-cart-line-${skuA}`)).toBeVisible();
    await expect(page.getByTestId(`public-cart-line-${skuB}`)).toBeVisible();
    await expect(page.getByTestId("public-cart-total")).toContainText("70,00");

    // Incrementar skuA a 3 -> total 3*15 + 40 = 85,00
    await page.getByTestId(`public-cart-inc-${skuA}`).click();
    await expect(page.getByTestId("public-cart-count")).toHaveText("4");
    await expect(page.getByTestId("public-cart-total")).toContainText("85,00");

    // Recargar página y comprobar persistencia en localStorage
    await page.reload();
    await expect(page.getByTestId("public-cart-count")).toHaveText("4", { timeout: 15000 });
    await page.getByTestId("public-cart-fab").click();
    await expect(page.getByTestId(`public-cart-line-${skuA}`)).toBeVisible();
    await expect(page.getByTestId("public-cart-total")).toContainText("85,00");

    await mobileCtx.close();
  });
});
