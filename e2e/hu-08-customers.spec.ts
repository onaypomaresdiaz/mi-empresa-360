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

test.describe("HU-08: Clientes e historial comercial", () => {
  test.beforeEach(async () => {
    test.setTimeout(60000);
  });

  test("TC-HU08-01: Alta de cliente y visualización en directorio", async ({ page }) => {
    const ts = Date.now();
    const pass = "Password123!Cust01";
    const { company, email } = await createTenantFixture({
      email: `seller_cust01_${ts}@test360.com`,
      name: "Vendedor Clientes 01",
      password: pass,
      companyName: "Empresa Clientes 01",
      slug: `cust-01-${ts}`,
      role: "SELLER",
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/clientes");
    await expect(page.getByTestId("customers-table")).toBeVisible({ timeout: 15000 });

    await page.getByTestId("customers-new-btn").click();
    const customerEmail = `maria.lopez_${ts}@cliente.com`;
    await page.getByTestId("customer-name-input").fill("María Fernanda López");
    await page.getByTestId("customer-email-input").fill(customerEmail);
    await page.getByTestId("customer-phone-input").fill("+57 310 555 0199");
    await page.getByTestId("customer-taxid-input").fill("900456789-2");
    await page.getByTestId("customer-address-input").fill("Av. Principal 123");
    await page.getByTestId("customer-notes-input").fill("Prefiere café de tueste medio");
    await page.getByTestId("customer-save-btn").click();

    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });

    const dbCustomer = await prisma.customer.findUnique({
      where: { companyId_email: { companyId: company.id, email: customerEmail } },
    });
    expect(dbCustomer).not.toBeNull();

    const row = page.getByTestId(`customer-row-${dbCustomer!.id}`);
    await expect(row).toBeVisible();
    await expect(row).toContainText("María Fernanda López");
    await expect(row).toContainText(customerEmail);
    await expect(row).toContainText("+57 310 555 0199");
  });

  test("TC-HU08-02: Unicidad de correo por empresa y soporte multitenant", async ({ page }) => {
    const ts = Date.now();
    const pass = "Password123!Cust02";
    const sharedEmail = `compartido_${ts}@cliente.com`;

    const tenantA = await createTenantFixture({
      email: `owner_c02a_${ts}@test360.com`,
      name: "Owner C02 A",
      password: pass,
      companyName: "Empresa C02 A",
      slug: `cust-02a-${ts}`,
    });

    const tenantB = await createTenantFixture({
      email: `owner_c02b_${ts}@test360.com`,
      name: "Owner C02 B",
      password: pass,
      companyName: "Empresa C02 B",
      slug: `cust-02b-${ts}`,
    });

    // 1. Empresa A crea cliente con sharedEmail -> 201
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(tenantA.email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const res1 = await page.request.post("/api/v1/customers", {
      data: { name: "Cliente Uno A", email: sharedEmail, phone: "3001112222" },
    });
    expect(res1.status()).toBe(201);

    // 2. Reutilizar mismo correo en Empresa A -> 409
    const resDup = await page.request.post("/api/v1/customers", {
      data: { name: "Cliente Duplicado A", email: sharedEmail },
    });
    expect(resDup.status()).toBe(409);

    // 3. Empresa B crea cliente con el mismo sharedEmail -> 201
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(tenantB.email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const resB = await page.request.post("/api/v1/customers", {
      data: { name: "Cliente Uno B", email: sharedEmail },
    });
    expect(resB.status()).toBe(201);
  });

  test("TC-HU08-03: Búsqueda paginada de clientes por nombre, teléfono y correo", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cust03";
    const { company, email } = await createTenantFixture({
      email: `owner_cust03_${ts}@test360.com`,
      name: "Owner Cust 03",
      password: pass,
      companyName: "Empresa Búsqueda 03",
      slug: `cust-03-${ts}`,
    });

    const c1 = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Andrés Villalobos",
        email: `andres_${ts}@alfa.com`,
        phone: "3159990001",
      },
    });

    const c2 = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Camila Restrepo",
        email: `camila_${ts}@beta.com`,
        phone: "3208887777",
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/clientes");
    await expect(page.getByTestId(`customer-row-${c1.id}`)).toBeVisible();
    await expect(page.getByTestId(`customer-row-${c2.id}`)).toBeVisible();

    // Buscar por teléfono de Camila
    await page.getByTestId("customers-search-input").fill("3208887777");
    await expect(page.getByTestId(`customer-row-${c2.id}`)).toBeVisible();
    await expect(page.getByTestId(`customer-row-${c1.id}`)).toHaveCount(0);

    // Buscar por correo de Andrés
    await page.getByTestId("customers-search-input").fill(`andres_${ts}@alfa.com`);
    await expect(page.getByTestId(`customer-row-${c1.id}`)).toBeVisible();
    await expect(page.getByTestId(`customer-row-${c2.id}`)).toHaveCount(0);
  });

  test("TC-HU08-04: Visualización de ficha de cliente con métricas y pestañas comerciales", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cust04";
    const { company, email } = await createTenantFixture({
      email: `owner_cust04_${ts}@test360.com`,
      name: "Owner Cust 04",
      password: pass,
      companyName: "Empresa Ficha 04",
      slug: `cust-04-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Restaurante El Mirador",
        email: `compras_${ts}@mirador.com`,
        phone: "+57 601 234 5678",
        taxId: "800987654-3",
        address: "Carrera 7 # 72-10",
        notes: "Cliente frecuente mayorista",
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto(`/app/clientes/${customer.id}`);
    await expect(page.getByTestId("customer-detail-metrics")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("customer-total-spent")).toContainText("0");
    await expect(page.getByTestId("customer-purchase-count")).toHaveText("0");

    // Verificar pestañas Ventas, Cotizaciones y Pedidos online con estado vacío
    await expect(page.getByTestId("customer-tab-sales")).toBeVisible();
    await expect(page.getByTestId("customer-history-empty")).toBeVisible();

    await page.getByTestId("customer-tab-quotes").click();
    await expect(page.getByTestId("customer-history-empty")).toContainText("cotizaciones");

    await page.getByTestId("customer-tab-orders").click();
    await expect(page.getByTestId("customer-history-empty")).toContainText("pedidos online");
  });

  test("TC-HU08-05: Desactivación lógica de cliente sin pérdida de histórico", async ({ page }) => {
    const ts = Date.now();
    const pass = "Password123!Cust05";
    const { company, email } = await createTenantFixture({
      email: `owner_cust05_${ts}@test360.com`,
      name: "Owner Cust 05",
      password: pass,
      companyName: "Empresa Desactivar Cliente 05",
      slug: `cust-05-${ts}`,
    });

    const customer = await prisma.customer.create({
      data: {
        companyId: company.id,
        name: "Cliente Temporal",
        email: `temp_${ts}@cliente.com`,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/clientes");
    const row = page.getByTestId(`customer-row-${customer.id}`);
    await expect(row).toBeVisible();

    await row.getByTestId("customer-deactivate-btn").click();
    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`customer-row-${customer.id}`)).toHaveCount(0);

    // Persiste en BD con isActive = false
    const dbCheck = await prisma.customer.findUnique({ where: { id: customer.id } });
    expect(dbCheck).not.toBeNull();
    expect(dbCheck?.isActive).toBe(false);
  });

  test("TC-HU08-06: Denegación de acceso a clientes para Almacén (403) y aislamiento cross-tenant (404)", async ({
    page,
  }) => {
    const ts = Date.now();
    const pass = "Password123!Cust06";

    const tenantA = await createTenantFixture({
      email: `wh_cust06_${ts}@test360.com`,
      name: "Almacén Restringido",
      password: pass,
      companyName: "Empresa Cust A",
      slug: `cust-06a-${ts}`,
      role: "WAREHOUSE",
    });

    const ownerAEmail = `owner_cust06a_${ts}@test360.com`;
    const ownerA = await prisma.user.create({
      data: {
        name: "Owner Cust A",
        email: ownerAEmail,
        accounts: {
          create: { accountId: ownerAEmail, providerId: "credentials", password: hashPassword(pass) },
        },
      },
    });
    await prisma.membership.create({
      data: { userId: ownerA.id, companyId: tenantA.company.id, role: "OWNER", status: "ACTIVE" },
    });

    const companyB = await prisma.company.create({
      data: { name: "Empresa Cust B", slug: `cust-06b-${ts}` },
    });
    const foreignCustomer = await prisma.customer.create({
      data: { companyId: companyB.id, name: "Cliente Secreto B", email: `sec_${ts}@b.com` },
    });

    // 1. Login como WAREHOUSE -> UI muestra forbidden-page y API responde 403
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(tenantA.email);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    await page.goto("/app/clientes");
    await expect(page.getByTestId("forbidden-page")).toBeVisible({ timeout: 15000 });

    const whGet = await page.request.get("/api/v1/customers");
    expect(whGet.status()).toBe(403);

    const whPost = await page.request.post("/api/v1/customers", {
      data: { name: "Intento Almacén" },
    });
    expect(whPost.status()).toBe(403);

    // 2. Login como OWNER de Empresa A -> acceso a cliente de Empresa B responde 404
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(ownerAEmail);
    await page.getByTestId("login-password-input").fill(pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });

    const getForeign = await page.request.get(`/api/v1/customers/${foreignCustomer.id}`);
    expect(getForeign.status()).toBe(404);

    const patchForeign = await page.request.patch(`/api/v1/customers/${foreignCustomer.id}`, {
      data: { name: "Hack" },
    });
    expect(patchForeign.status()).toBe(404);

    const delForeign = await page.request.delete(`/api/v1/customers/${foreignCustomer.id}`);
    expect(delForeign.status()).toBe(404);
  });
});
