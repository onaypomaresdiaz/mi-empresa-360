import { test, expect } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

// PNG válido mínimo 1x1 píxel (magic bytes 89 50 4E 47)
const VALID_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

async function createCompanyWithUser(opts: {
  email: string;
  name: string;
  password: string;
  companyName: string;
  slug: string;
  role?: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE";
}) {
  const normalizedEmail = opts.email.toLowerCase().trim();
  const dbUser = await prisma.user.create({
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
      userId: dbUser.id,
      companyId: company.id,
      role: opts.role || "OWNER",
      status: "ACTIVE",
    },
  });

  return { dbUser, company };
}

test.describe("HU-06: Catálogo de productos y servicios", () => {
  test.beforeEach(async () => {
    test.setTimeout(60000);
  });

  test("TC-HU06-01: Alta de producto con imagen y comprobación en listado con stock inicial 0", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat01";
    const email = `owner_cat01_${ts}@test360.com`;

    const { company } = await createCompanyWithUser({
      email,
      name: "Owner Cat 01",
      password: pass,
      companyName: "Empresa Catálogo 01",
      slug: `cat-01-${ts}`,
    });

    const cat = await prisma.productCategory.create({
      data: { companyId: company.id, name: "Bebidas Calientes" },
    });

    // Iniciar sesión
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/productos");
    await expect(page.getByTestId("products-table")).toBeVisible({ timeout: 15000 });

    // Abrir modal y crear producto con imagen PNG válida
    await page.getByTestId("products-new-btn").click();
    await page.getByTestId("product-type-select").selectOption("PRODUCT");
    await page.getByTestId("product-name-input").fill("Café Espresso Premium");
    await page.getByTestId("product-sku-input").fill(`CAF-ESP-${ts}`);
    await page.getByTestId("product-category-select").selectOption(cat.id);
    await page.getByTestId("product-description-input").fill("Tueste medio 100% arábica");
    await page.getByTestId("product-price-input").fill("14.50");
    await page.getByTestId("product-cost-input").fill("6.25");
    await page.getByTestId("product-tax-input").fill("16");
    await page.getByTestId("product-min-stock-input").fill("10");

    await page.getByTestId("product-image-upload").setInputFiles({
      name: "cafe.png",
      mimeType: "image/png",
      buffer: VALID_PNG_BUFFER,
    });
    await expect(page.getByTestId("product-image-preview")).toBeVisible({ timeout: 25000 });

    await page.getByTestId("product-save-btn").click();
    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });

    const row = page.getByTestId(`product-row-CAF-ESP-${ts}`);
    await expect(row).toBeVisible();
    await expect(row).toContainText("Café Espresso Premium");
    await expect(row).toContainText("0 u.");

    // Comprobar persistencia en BD con stock inicial 0
    const dbProduct = await prisma.product.findUnique({
      where: { companyId_sku: { companyId: company.id, sku: `CAF-ESP-${ts}` } },
    });
    expect(dbProduct).not.toBeNull();
    expect(dbProduct?.currentStock).toBe(0);
    expect(dbProduct?.trackStock).toBe(true);
    expect(dbProduct?.minStock).toBe(10);
    expect(dbProduct?.imageUrl).toContain(`/api/v1/storage/products/${company.id}/`);
  });

  test("TC-HU06-02: Creación de servicio y comprobación de exclusión de stock", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat02";
    const email = `owner_cat02_${ts}@test360.com`;

    const { company } = await createCompanyWithUser({
      email,
      name: "Owner Cat 02",
      password: pass,
      companyName: "Empresa Servicios 02",
      slug: `cat-02-${ts}`,
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/productos");
    await page.getByTestId("products-new-btn").click();

    await page.getByTestId("product-type-select").selectOption("SERVICE");
    // Al elegir SERVICE no se muestra el toggle de control de stock
    await expect(page.getByTestId("product-track-stock-toggle")).toHaveCount(0);

    await page.getByTestId("product-name-input").fill("Cata Privada de Café");
    await page.getByTestId("product-sku-input").fill(`SRV-CATA-${ts}`);
    await page.getByTestId("product-price-input").fill("45.00");
    await page.getByTestId("product-cost-input").fill("10.00");
    await page.getByTestId("product-save-btn").click();

    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });

    const row = page.getByTestId(`product-row-SRV-CATA-${ts}`);
    await expect(row).toBeVisible();
    await expect(row).toContainText("Servicio");
    await expect(row).toContainText("Sin control");

    const dbService = await prisma.product.findUnique({
      where: { companyId_sku: { companyId: company.id, sku: `SRV-CATA-${ts}` } },
    });
    expect(dbService?.type).toBe("SERVICE");
    expect(dbService?.trackStock).toBe(false);
    expect(dbService?.currentStock).toBe(0);
    expect(dbService?.minStock).toBe(0);
  });

  test("TC-HU06-03: Unicidad de SKU por empresa y coexistencia en empresas distintas", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat03";
    const sharedSku = `SKU-SHARED-${ts}`;

    const emailA = `owner_skuA_${ts}@test360.com`;
    const emailB = `owner_skuB_${ts}@test360.com`;

    await createCompanyWithUser({
      email: emailA,
      name: "Owner SKU A",
      password: pass,
      companyName: "Empresa A SKU",
      slug: `sku-a-${ts}`,
    });

    await createCompanyWithUser({
      email: emailB,
      name: "Owner SKU B",
      password: pass,
      companyName: "Empresa B SKU",
      slug: `sku-b-${ts}`,
    });

    // 1. Login Empresa A -> crear SKU funciona (201)
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(emailA);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const resCreate1 = await page.request.post("/api/v1/products", {
      data: { name: "Producto A1", sku: sharedSku, price: 20, cost: 8 },
    });
    expect(resCreate1.status()).toBe(201);

    // 2. Intentar reutilizar el mismo SKU en Empresa A -> rechazado (409)
    const resDuplicate = await page.request.post("/api/v1/products", {
      data: { name: "Producto A2 Duplicado", sku: sharedSku, price: 25, cost: 10 },
    });
    expect(resDuplicate.status()).toBe(409);

    // 3. Cerrar sesión e iniciar en Empresa B -> mismo SKU permitido (201)
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(emailB);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const resCompanyB = await page.request.post("/api/v1/products", {
      data: { name: "Producto B1 Mismo SKU", sku: sharedSku, price: 30, cost: 12 },
    });
    expect(resCompanyB.status()).toBe(201);
  });

  test("TC-HU06-04: Validación de campos obligatorios, valores negativos e imagen SVG inválida", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat04";
    const email = `owner_cat04_${ts}@test360.com`;

    await createCompanyWithUser({
      email,
      name: "Owner Cat 04",
      password: pass,
      companyName: "Empresa Validaciones 04",
      slug: `cat-04-${ts}`,
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/productos");
    await page.getByTestId("products-new-btn").click();

    // Guardar vacío -> errores de campos obligatorios
    await page.getByTestId("product-save-btn").click();
    await expect(page.getByTestId("product-field-error-name")).toBeVisible();
    await expect(page.getByTestId("product-field-error-sku")).toBeVisible();
    await expect(page.getByTestId("product-field-error-price")).toBeVisible();

    // Valores monetarios negativos
    await page.getByTestId("product-name-input").fill("Producto Negativo");
    await page.getByTestId("product-sku-input").fill(`NEG-${ts}`);
    await page.getByTestId("product-price-input").fill("-10");
    await page.getByTestId("product-cost-input").fill("-5");
    await page.getByTestId("product-save-btn").click();
    await expect(page.getByTestId("product-field-error-price")).toBeVisible();
    await expect(page.getByTestId("product-field-error-cost")).toBeVisible();

    // Subir archivo SVG -> rechazado con mensaje explicativo
    await page.getByTestId("product-image-upload").setInputFiles({
      name: "malicious.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"),
    });
    await expect(page.getByTestId("product-image-error")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("product-image-error")).toContainText("SVG");

    // Verificar también validación estricta en servidor (API rechaza precio negativo -> 400)
    const badApi = await page.request.post("/api/v1/products", {
      data: { name: "Test API", sku: `BAD-${ts}`, price: -5, cost: -1 },
    });
    expect(badApi.status()).toBe(400);
  });

  test("TC-HU06-05: Filtro por categorías, tipo y búsqueda de catálogo", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat05";
    const email = `owner_cat05_${ts}@test360.com`;

    const { company } = await createCompanyWithUser({
      email,
      name: "Owner Cat 05",
      password: pass,
      companyName: "Empresa Filtros 05",
      slug: `cat-05-${ts}`,
    });

    const catGrano = await prisma.productCategory.create({
      data: { companyId: company.id, name: "Café en Grano" },
    });
    const catCursos = await prisma.productCategory.create({
      data: { companyId: company.id, name: "Talleres" },
    });

    await prisma.product.createMany({
      data: [
        {
          companyId: company.id,
          categoryId: catGrano.id,
          type: "PRODUCT",
          name: "Grano Huila 500g",
          sku: `HUILA-${ts}`,
          price: 18,
          cost: 9,
        },
        {
          companyId: company.id,
          categoryId: catCursos.id,
          type: "SERVICE",
          name: "Taller Barismo Inicial",
          sku: `BARISMO-${ts}`,
          price: 60,
          cost: 15,
          trackStock: false,
        },
      ],
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/productos");
    await expect(page.getByTestId(`product-row-HUILA-${ts}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-BARISMO-${ts}`)).toBeVisible();

    // Filtrar por tipo SERVICE
    await page.getByTestId("products-filter-type").selectOption("SERVICE");
    await expect(page.getByTestId(`product-row-BARISMO-${ts}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-HUILA-${ts}`)).toHaveCount(0);

    // Restablecer tipo y filtrar por categoría Café en Grano
    await page.getByTestId("products-filter-type").selectOption("ALL");
    await page.getByTestId("products-filter-category").selectOption(catGrano.id);
    await expect(page.getByTestId(`product-row-HUILA-${ts}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-BARISMO-${ts}`)).toHaveCount(0);

    // Restablecer categoría y buscar por SKU
    await page.getByTestId("products-filter-category").selectOption("ALL");
    await page.getByTestId("products-search-input").fill(`BARISMO-${ts}`);
    await expect(page.getByTestId(`product-row-BARISMO-${ts}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-HUILA-${ts}`)).toHaveCount(0);
  });

  test("TC-HU06-06: Desactivación lógica de producto y desaparición del catálogo activo", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat06";
    const email = `owner_cat06_${ts}@test360.com`;

    const { company } = await createCompanyWithUser({
      email,
      name: "Owner Cat 06",
      password: pass,
      companyName: "Empresa Desactivar 06",
      slug: `cat-06-${ts}`,
    });

    const sku = `DEACT-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Taza Cerámica Edición Limitada",
        sku,
        price: 12,
        cost: 4,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/productos");
    const row = page.getByTestId(`product-row-${sku}`);
    await expect(row).toBeVisible();

    // Desactivar lógicamente
    await row.getByTestId("product-deactivate-btn").click();
    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`product-row-${sku}`)).toHaveCount(0);

    // Confirmar que permanece en BD con isActive = false (no borrado físico)
    const dbCheck = await prisma.product.findUnique({ where: { id: prod.id } });
    expect(dbCheck).not.toBeNull();
    expect(dbCheck?.isActive).toBe(false);
  });

  test("TC-HU06-07: Ocultamiento estricto de costos al rol Vendedor y solo lectura para Almacén (403)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat07";
    const sellerEmail = `seller_cat07_${ts}@test360.com`;
    const whEmail = `warehouse_cat07_${ts}@test360.com`;

    const company = await prisma.company.create({
      data: { name: "Empresa Permisos Catálogo", slug: `cat-perm-${ts}` },
    });

    const seller = await prisma.user.create({
      data: {
        name: "Vendedor Cat",
        email: sellerEmail,
        accounts: { create: { accountId: sellerEmail, providerId: "credentials", password: hashPassword(pass) } },
      },
    });
    const warehouse = await prisma.user.create({
      data: {
        name: "Almacén Cat",
        email: whEmail,
        accounts: { create: { accountId: whEmail, providerId: "credentials", password: hashPassword(pass) } },
      },
    });

    await prisma.membership.createMany({
      data: [
        { userId: seller.id, companyId: company.id, role: "SELLER", status: "ACTIVE" },
        { userId: warehouse.id, companyId: company.id, role: "WAREHOUSE", status: "ACTIVE" },
      ],
    });

    const sku = `COST-SEC-${ts}`;
    const prod = await prisma.product.create({
      data: {
        companyId: company.id,
        type: "PRODUCT",
        name: "Molinillo Profesional",
        sku,
        price: 120,
        cost: 55.5,
      },
    });

    // 1. Login como SELLER
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(sellerEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/productos");
    await expect(page.getByTestId(`product-row-${sku}`)).toBeVisible();
    // UI: NO existe ninguna celda product-cost-cell ni botón de crear
    await expect(page.getByTestId("product-cost-cell")).toHaveCount(0);
    await expect(page.getByTestId("products-new-btn")).toHaveCount(0);

    // API lista: NO debe contener el campo `cost`
    const sellerListRes = await page.request.get("/api/v1/products");
    expect(sellerListRes.status()).toBe(200);
    const sellerListJson = await sellerListRes.json();
    expect(sellerListJson.products.length).toBeGreaterThan(0);
    expect("cost" in sellerListJson.products[0]).toBe(false);

    // API detalle: NO debe contener el campo `cost`
    const sellerDetailRes = await page.request.get(`/api/v1/products/${prod.id}`);
    expect(sellerDetailRes.status()).toBe(200);
    const sellerDetailJson = await sellerDetailRes.json();
    expect("cost" in sellerDetailJson.product).toBe(false);

    // SELLER intentando crear producto -> 403
    const sellerPostRes = await page.request.post("/api/v1/products", {
      data: { name: "Ilegal", sku: `IL-${ts}`, price: 10 },
    });
    expect(sellerPostRes.status()).toBe(403);

    // 2. Login como WAREHOUSE
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(whEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/productos");
    await expect(page.getByTestId(`product-row-${sku}`)).toBeVisible();
    // Almacén SÍ ve la columna de costos, pero NO puede crear/editar
    await expect(page.getByTestId("product-cost-cell")).toBeVisible();
    await expect(page.getByTestId("products-new-btn")).toHaveCount(0);

    const whDetailRes = await page.request.get(`/api/v1/products/${prod.id}`);
    const whDetailJson = await whDetailRes.json();
    expect(whDetailJson.product.cost).toBe(55.5);

    const whPostRes = await page.request.post("/api/v1/products", {
      data: { name: "Ilegal WH", sku: `WH-${ts}`, price: 10 },
    });
    expect(whPostRes.status()).toBe(403);

    const whPatchRes = await page.request.patch(`/api/v1/products/${prod.id}`, {
      data: { price: 99 },
    });
    expect(whPatchRes.status()).toBe(403);
  });

  test("TC-HU06-08: Consulta, edición o uso de imagen de producto de otra empresa retorna 404", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat08";
    const emailA = `owner_isoA_${ts}@test360.com`;
    const emailB = `owner_isoB_${ts}@test360.com`;

    await createCompanyWithUser({
      email: emailA,
      name: "Owner Iso A",
      password: pass,
      companyName: "Empresa Iso A",
      slug: `iso-a-${ts}`,
    });

    await createCompanyWithUser({
      email: emailB,
      name: "Owner Iso B",
      password: pass,
      companyName: "Empresa Iso B",
      slug: `iso-b-${ts}`,
    });

    // 1. Login Empresa B, subir imagen y crear producto en Empresa B
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(emailB);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const uploadRes = await page.request.post("/api/v1/products/image", {
      multipart: {
        image: {
          name: "secret-b.png",
          mimeType: "image/png",
          buffer: VALID_PNG_BUFFER,
        },
      },
    });
    expect(uploadRes.status()).toBe(200);
    const { imageUrl: imageUrlB } = await uploadRes.json();

    const prodBRes = await page.request.post("/api/v1/products", {
      data: {
        name: "Producto Confidencial B",
        sku: `CONF-B-${ts}`,
        price: 50,
        cost: 20,
        imageUrl: imageUrlB,
      },
    });
    expect(prodBRes.status()).toBe(201);
    const { product: prodB } = await prodBRes.json();

    // 2. Login como Empresa A -> intentar acceder al producto B y su imagen -> 404
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(emailA);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const getForeign = await page.request.get(`/api/v1/products/${prodB.id}`);
    expect(getForeign.status()).toBe(404);

    const patchForeign = await page.request.patch(`/api/v1/products/${prodB.id}`, {
      data: { name: "Hackeado" },
    });
    expect(patchForeign.status()).toBe(404);

    const deleteForeign = await page.request.delete(`/api/v1/products/${prodB.id}`);
    expect(deleteForeign.status()).toBe(404);

    const imgForeign = await page.request.get(imageUrlB);
    expect(imgForeign.status()).toBe(404);

    const useForeignImg = await page.request.post("/api/v1/products", {
      data: {
        name: "Intento Robar Imagen",
        sku: `ROB-${ts}`,
        price: 15,
        imageUrl: imageUrlB,
      },
    });
    expect(useForeignImg.status()).toBe(404);
  });

  test("TC-HU06-09: Creación y asignación de categorías de catálogo", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cat09";
    const email = `owner_cat09_${ts}@test360.com`;

    await createCompanyWithUser({
      email,
      name: "Owner Cat 09",
      password: pass,
      companyName: "Empresa Categorías 09",
      slug: `cat-09-${ts}`,
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/productos");
    await page.getByTestId("categories-manage-btn").click();

    const newCatName = `Repostería ${ts}`;
    await page.getByTestId("category-name-input").fill(newCatName);
    await page.getByTestId("category-save-btn").click();
    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });

    // Verificar que aparece en el filtro de categorías
    await expect(page.getByTestId("products-filter-category")).toContainText(newCatName);
  });
});
