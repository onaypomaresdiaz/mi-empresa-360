import { test, expect } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

test.describe("HU-03: Creación de empresa, empresa activa y aislamiento", () => {
  test("TC-HU03-01: Flujo de onboarding completo y llegada al dashboard vacío guiado", async ({
    page,
  }) => {
    const ts = Date.now();
    const user = {
      name: "Fundador Alfa 01",
      email: `alfa01_${ts}@test360.com`,
      password: "Password123!Empresa",
    };
    const slug = `alfa-tech-${ts}`;

    // 1. Registrar usuario
    await page.goto("/registro");
    await page.getByTestId("register-name-input").fill(user.name);
    await page.getByTestId("register-email-input").fill(user.email);
    await page.getByTestId("register-password-input").fill(user.password);
    await page.getByTestId("register-password-confirm-input").fill(user.password);
    await page.getByTestId("register-submit-btn").click();

    // Redirige hacia onboarding
    await expect(page).toHaveURL(/.*\/app\/onboarding/, { timeout: 15000 });

    // 2. Llenar formulario de onboarding
    await page.getByTestId("onboarding-name-input").fill("Alfa Tech");
    await page.getByTestId("onboarding-slug-input").fill(slug);
    await page.getByTestId("onboarding-submit-btn").click();

    // 3. ENTONCES redirige hacia /app/dashboard
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // 4. Verificar elementos requeridos
    await expect(page.getByTestId("dashboard-empty-state")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("sidebar-nav")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("header-company-name")).toHaveText("Alfa Tech", { timeout: 15000 });
  });

  test("TC-HU03-02: Validación de slug único para el catálogo público", async ({ page }) => {
    const ts = Date.now();
    // 1. Crear una empresa previa en la base de datos con un slug determinado
    const existingSlug = `empresa-existente-${ts}`;
    await prisma.company.create({
      data: {
        name: "Empresa Existente",
        slug: existingSlug,
        currency: "USD",
        timezone: "America/Bogota",
      },
    });

    const user = {
      name: "Fundador Beta 02",
      email: `beta02_${ts}@test360.com`,
      password: "Password123!Empresa",
    };

    // 2. Registrar nuevo usuario y llegar a onboarding
    await page.goto("/registro");
    await page.getByTestId("register-name-input").fill(user.name);
    await page.getByTestId("register-email-input").fill(user.email);
    await page.getByTestId("register-password-input").fill(user.password);
    await page.getByTestId("register-password-confirm-input").fill(user.password);
    await page.getByTestId("register-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/onboarding/, { timeout: 15000 });

    // 3. Intentar registrar con el slug ya existente
    await page.getByTestId("onboarding-name-input").fill("Empresa Con Slug Duplicado");
    await page.getByTestId("onboarding-slug-input").fill(existingSlug);
    await page.getByTestId("onboarding-submit-btn").click();

    // 4. ENTONCES se visualiza error de slug duplicado
    await expect(page.getByTestId("onboarding-slug-error")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("onboarding-slug-error")).toContainText("identificador ya ha sido registrado");
  });

  test("TC-HU03-03: Alternancia de empresa activa desde company-switcher", async ({ page }) => {
    const ts = Date.now();
    const user = {
      name: "Fundador Multi 03",
      email: `multi03_${ts}@test360.com`,
      password: "Password123!Empresa",
    };
    const slug1 = `empresa-uno-${ts}`;
    const slug2 = `empresa-dos-${ts}`;

    // 1. Registrar usuario
    await page.goto("/registro");
    await page.getByTestId("register-name-input").fill(user.name);
    await page.getByTestId("register-email-input").fill(user.email);
    await page.getByTestId("register-password-input").fill(user.password);
    await page.getByTestId("register-password-confirm-input").fill(user.password);
    await page.getByTestId("register-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/onboarding/, { timeout: 15000 });

    // 2. Crear primera empresa
    await page.getByTestId("onboarding-name-input").fill("Empresa Uno");
    await page.getByTestId("onboarding-slug-input").fill(slug1);
    await page.getByTestId("onboarding-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });
    await expect(page.getByTestId("header-company-name")).toHaveText("Empresa Uno", { timeout: 15000 });

    // 3. Crear segunda empresa para el mismo usuario
    await page.goto("/app/onboarding");
    await page.getByTestId("onboarding-name-input").fill("Empresa Dos");
    await page.getByTestId("onboarding-slug-input").fill(slug2);
    await page.getByTestId("onboarding-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });
    await expect(page.getByTestId("header-company-name")).toHaveText("Empresa Dos", { timeout: 15000 });

    // 4. Abrir el selector de empresas
    await page.getByTestId("company-switcher").click();

    // 5. Debe aparecer la opción de Empresa Uno
    const optionUno = page.getByTestId(`company-switcher-option-${slug1}`);
    await expect(optionUno).toBeVisible({ timeout: 15000 });

    // 6. Conmutar a Empresa Uno
    await optionUno.click();

    // 7. ENTONCES la cabecera actualiza la empresa activa
    await expect(page.getByTestId("header-company-name")).toHaveText("Empresa Uno", { timeout: 15000 });
  });

  test("TC-HU03-04: Intento de activación forzada de empresa ajena por cookie/API (404)", async ({
    request,
  }) => {
    const ts = Date.now();
    const userEmailA = `aisl_a_${ts}@test360.com`;
    const userEmailB = `aisl_b_${ts}@test360.com`;
    const password = "Password123!Empresa";
    const hashed = hashPassword(password);

    // Crear Empresa A y Usuario A
    const userA = await prisma.user.create({
      data: {
        name: "Usuario Aislado A",
        email: userEmailA,
        accounts: { create: { accountId: userEmailA, providerId: "credentials", password: hashed } },
      },
    });

    const companyA = await prisma.company.create({
      data: { name: "Empresa Aislada A", slug: `aisl-a-${ts}` },
    });

    await prisma.membership.create({
      data: { userId: userA.id, companyId: companyA.id, role: "OWNER", status: "ACTIVE" },
    });

    // Crear Empresa B y Usuario B
    const userB = await prisma.user.create({
      data: {
        name: "Usuario Aislado B",
        email: userEmailB,
        accounts: { create: { accountId: userEmailB, providerId: "credentials", password: hashed } },
      },
    });

    const companyB = await prisma.company.create({
      data: { name: "Empresa Aislada B", slug: `aisl-b-${ts}` },
    });

    await prisma.membership.create({
      data: { userId: userB.id, companyId: companyB.id, role: "OWNER", status: "ACTIVE" },
    });

    // 1. Iniciar sesión vía API como Usuario A
    const loginRes = await request.post("/api/v1/auth/login", {
      data: { email: userEmailA, password },
    });
    expect(loginRes.status()).toBe(200);

    // 2. Intentar activar Empresa B (de la cual no es miembro)
    const activeRes = await request.post("/api/v1/companies/active", {
      data: { companyId: companyB.id },
    });

    // ENTONCES responde 404 (aislamiento)
    expect(activeRes.status()).toBe(404);

    // 3. Comprobar registro de auditoría
    const auditRecord = await prisma.auditLog.findFirst({
      where: {
        companyId: companyB.id,
        action: "UNAUTHORIZED_ACCESS_ATTEMPT",
      },
    });
    expect(auditRecord).not.toBeNull();
    expect(auditRecord?.entity).toBe("Company");
  });

  test("TC-HU03-05: Intento de lectura de recursos de empresa B por usuario de empresa A (404)", async ({
    request,
  }) => {
    const ts = Date.now();
    const userEmailA = `read_a_${ts}@test360.com`;
    const password = "Password123!Empresa";
    const hashed = hashPassword(password);

    // Crear Usuario A
    await prisma.user.create({
      data: {
        name: "Usuario Lector A",
        email: userEmailA,
        accounts: { create: { accountId: userEmailA, providerId: "credentials", password: hashed } },
      },
    });

    // Crear Empresa B ajena
    const companyB = await prisma.company.create({
      data: { name: "Empresa Externa B", slug: `externa-b-${ts}` },
    });

    // 1. Iniciar sesión como Usuario A
    const loginRes = await request.post("/api/v1/auth/login", {
      data: { email: userEmailA, password },
    });
    expect(loginRes.status()).toBe(200);

    // 2. Solicitar por API la Empresa B ajena
    const getRes = await request.get(`/api/v1/companies/${companyB.id}`);

    // ENTONCES responde 404
    expect(getRes.status()).toBe(404);
  });

  test("TC-HU03-06: Asiento de auditoría generado tras la creación de la empresa", async ({
    request,
  }) => {
    const ts = Date.now();
    const userEmail = `audit_${ts}@test360.com`;
    const password = "Password123!Empresa";
    const slug = `audit-comp-${ts}`;

    // 1. Iniciar sesión creando usuario vía API
    const regRes = await request.post("/api/v1/auth/register", {
      data: {
        name: "Usuario Auditoría",
        email: userEmail,
        password,
        confirmPassword: password,
      },
    });
    expect(regRes.status()).toBe(201);

    // 2. Crear empresa vía API
    const compRes = await request.post("/api/v1/companies", {
      data: {
        name: "Empresa Auditoría",
        slug,
        currency: "USD",
        timezone: "America/Bogota",
      },
    });
    expect(compRes.status()).toBe(201);
    const compData = await compRes.json();
    const companyId = compData.company.id;

    // 3. Comprobar registro de auditoría en base de datos
    const auditRecord = await prisma.auditLog.findFirst({
      where: {
        companyId,
        action: "COMPANY_CREATED",
      },
    });

    expect(auditRecord).not.toBeNull();
    expect(auditRecord?.entity).toBe("Company");
    expect(auditRecord?.entityId).toBe(companyId);

    // 4. Comprobar que se crearon categorías financieras del sistema
    const categories = await prisma.financialCategory.findMany({
      where: { companyId },
    });
    expect(categories.length).toBeGreaterThanOrEqual(4);
  });
});
