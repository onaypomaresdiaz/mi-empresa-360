import { test, expect } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

test.describe("HU-04: Configuración e identidad visual de la empresa", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });
  test("TC-HU04-01: Modificación de parámetros generales de la empresa y persistencia", async ({
    page,
  }) => {
    const ts = Date.now();
    const user = {
      name: "Propietario Config 01",
      email: `owner01_${ts}@test360.com`,
      password: "Password123!Config",
    };
    const slug = `comp-config-${ts}`;
    const hashed = hashPassword(user.password);

    // 1. Crear usuario y empresa directamente
    const dbUser = await prisma.user.create({
      data: {
        name: user.name,
        email: user.email,
        accounts: { create: { accountId: user.email, providerId: "credentials", password: hashed } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Config Test", slug },
    });

    await prisma.membership.create({
      data: { userId: dbUser.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    // 2. Iniciar sesión y llegar al dashboard
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(user.email);
    await page.getByTestId("login-password-input").fill(user.password);
    await page.getByTestId("login-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // 3. Navegar a Configuración de Empresa
    await page.goto("/app/configuracion/empresa");
    await expect(page.getByTestId("settings-company-form")).toBeVisible({ timeout: 15000 });

    // 4. Modificar parámetros generales
    await page.getByTestId("settings-name-input").fill("Empresa Config Actualizada");
    await page.getByTestId("settings-tax-input").fill("19");
    await page.getByTestId("settings-max-discount-input").fill("15");
    await page.getByTestId("settings-quote-validity-input").fill("20");
    await page.getByTestId("settings-ticket-footer-input").fill("Mensaje de prueba actualizado");

    // 5. Guardar cambios
    await page.getByTestId("settings-save-btn").click();

    // 6. ENTONCES se muestra confirmación de éxito
    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 15000 });

    // 7. Recargar y verificar persistencia
    await page.reload();
    await expect(page.getByTestId("settings-name-input")).toHaveValue("Empresa Config Actualizada");
    await expect(page.getByTestId("settings-tax-input")).toHaveValue("19");
    await expect(page.getByTestId("settings-max-discount-input")).toHaveValue("15");
    await expect(page.getByTestId("settings-quote-validity-input")).toHaveValue("20");
    await expect(page.getByTestId("settings-ticket-footer-input")).toHaveValue("Mensaje de prueba actualizado");
  });

  test("TC-HU04-02: Carga de logotipo válido y visualización en cabecera", async ({ page }) => {
    const ts = Date.now();
    const user = {
      name: "Propietario Logo 02",
      email: `owner02_${ts}@test360.com`,
      password: "Password123!Config",
    };
    const slug = `comp-logo-${ts}`;

    // Registrar y crear empresa
    await page.goto("/registro");
    await page.getByTestId("register-name-input").fill(user.name);
    await page.getByTestId("register-email-input").fill(user.email);
    await page.getByTestId("register-password-input").fill(user.password);
    await page.getByTestId("register-password-confirm-input").fill(user.password);
    await page.getByTestId("register-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/onboarding/, { timeout: 15000 });
    await page.getByTestId("onboarding-name-input").fill("Logo Test S.A.");
    await page.getByTestId("onboarding-slug-input").fill(slug);
    await page.getByTestId("onboarding-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // Navegar a Configuración
    await page.goto("/app/configuracion/empresa");

    // Subir imagen PNG válida de 1x1 píxel
    const validPngBuffer = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64"
    );

    await page.getByTestId("settings-logo-upload").setInputFiles({
      name: "test-logo.png",
      mimeType: "image/png",
      buffer: validPngBuffer,
    });

    // ENTONCES se muestra confirmación y aparece en la vista previa y en la cabecera
    await expect(page.getByTestId("toast-success")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("settings-logo-preview")).toBeVisible();
    await expect(page.getByTestId("header-company-logo")).toBeVisible({ timeout: 15000 });
  });

  test("TC-HU04-03: Rechazo de archivo SVG o >2 MB al intentar cargar logo", async ({
    request,
  }) => {
    const ts = Date.now();
    const email = `owner03_${ts}@test360.com`;
    const password = "Password123!Config";
    const hashed = hashPassword(password);

    const user = await prisma.user.create({
      data: {
        name: "Propietario Logo Reject",
        email,
        accounts: { create: { accountId: email, providerId: "credentials", password: hashed } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Rechazo Logo", slug: `logo-reject-${ts}` },
    });

    await prisma.membership.create({
      data: { userId: user.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    // Iniciar sesión
    const loginRes = await request.post("/api/v1/auth/login", {
      data: { email, password },
    });
    expect(loginRes.status()).toBe(200);

    // 1. Intento con archivo SVG (CA-04.3)
    const svgContent = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><circle r='10'/></svg>");
    const svgRes = await request.post("/api/v1/companies/current/logo", {
      multipart: {
        logo: {
          name: "malicious.svg",
          mimeType: "image/svg+xml",
          buffer: svgContent,
        },
      },
    });

    expect(svgRes.status()).toBe(400);
    const svgData = await svgRes.json();
    expect(svgData.error).toContain("SVG");

    // 2. Intento con archivo mayor a 2 MB (CA-04.3)
    const oversized = Buffer.alloc(2.5 * 1024 * 1024); // 2.5 MB
    const overRes = await request.post("/api/v1/companies/current/logo", {
      multipart: {
        logo: {
          name: "oversized.png",
          mimeType: "image/png",
          buffer: oversized,
        },
      },
    });

    expect(overRes.status()).toBe(400);
    const overData = await overRes.json();
    expect(overData.error).toContain("2 MB");
  });

  test("TC-HU04-04: Vista previa de colores de marca y cálculo de contraste en vivo", async ({
    page,
  }) => {
    const ts = Date.now();
    const user = {
      name: "Propietario Colores 04",
      email: `owner04_${ts}@test360.com`,
      password: "Password123!Config",
    };
    const slug = `comp-color-${ts}`;

    await page.goto("/registro");
    await page.getByTestId("register-name-input").fill(user.name);
    await page.getByTestId("register-email-input").fill(user.email);
    await page.getByTestId("register-password-input").fill(user.password);
    await page.getByTestId("register-password-confirm-input").fill(user.password);
    await page.getByTestId("register-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/onboarding/, { timeout: 15000 });
    await page.getByTestId("onboarding-name-input").fill("Color Test S.A.");
    await page.getByTestId("onboarding-slug-input").fill(slug);
    await page.getByTestId("onboarding-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });
    await page.goto("/app/configuracion/empresa");

    // Comprobar que existe la vista previa en vivo
    await expect(page.getByTestId("settings-brand-preview")).toBeVisible({ timeout: 15000 });

    // Modificar color primario a un color claro de bajo contraste con blanco (ej. amarillo #ffff00)
    await page.getByTestId("settings-primary-color-input").fill("#ffff00");

    // ENTONCES se visualiza la advertencia de contraste insuficiente (CA-04.4)
    await expect(page.getByTestId("settings-contrast-warning")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("settings-contrast-warning")).toContainText("4.5:1");
  });

  test("TC-HU04-05: Denegación de acceso a configuración para rol Vendedor o Almacén (403)", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const sellerEmail = `vendedor05_${ts}@test360.com`;
    const password = "Password123!Config";
    const hashed = hashPassword(password);

    // Crear Empresa y Usuario con rol SELLER (Vendedor)
    const user = await prisma.user.create({
      data: {
        name: "Vendedor Sin Permiso",
        email: sellerEmail,
        accounts: { create: { accountId: sellerEmail, providerId: "credentials", password: hashed } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Vendedor Test", slug: `vendedor-test-${ts}` },
    });

    await prisma.membership.create({
      data: { userId: user.id, companyId: company.id, role: "SELLER", status: "ACTIVE" },
    });

    // 1. UI: Iniciar sesión y navegar a configuración
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(sellerEmail);
    await page.getByTestId("login-password-input").fill(password);
    await page.getByTestId("login-submit-btn").click();

    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // Intentar acceder directamente a la URL de configuración
    await page.goto("/app/configuracion/empresa");

    // ENTONCES se visualiza la pantalla de acceso restringido (CA-04.5)
    await expect(page.getByTestId("forbidden-page")).toBeVisible({ timeout: 15000 });

    // 2. API: Petición directa PATCH debe responder 403 (autenticado como Vendedor)
    const patchRes = await page.request.patch("/api/v1/companies/current", {
      data: { name: "Intento de Modificación No Autorizado" },
    });
    expect(patchRes.status()).toBe(403);
  });

  test("TC-HU04-06: Restricción de cambio de política de IA exclusiva al Propietario", async ({
    request,
  }) => {
    const ts = Date.now();
    const adminEmail = `admin06_${ts}@test360.com`;
    const ownerEmail = `owner06_${ts}@test360.com`;
    const password = "Password123!Config";
    const hashed = hashPassword(password);

    const owner = await prisma.user.create({
      data: {
        name: "Propietario IA",
        email: ownerEmail,
        accounts: { create: { accountId: ownerEmail, providerId: "credentials", password: hashed } },
      },
    });

    const admin = await prisma.user.create({
      data: {
        name: "Administrador IA",
        email: adminEmail,
        accounts: { create: { accountId: adminEmail, providerId: "credentials", password: hashed } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Política IA", slug: `ia-policy-${ts}`, aiRealModeAllowed: false },
    });

    await prisma.membership.create({
      data: { userId: owner.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    await prisma.membership.create({
      data: { userId: admin.id, companyId: company.id, role: "ADMIN", status: "ACTIVE" },
    });

    // 1. Iniciar sesión como ADMIN
    const adminLogin = await request.post("/api/v1/auth/login", {
      data: { email: adminEmail, password },
    });
    expect(adminLogin.status()).toBe(200);

    // ADMIN intenta modificar aiRealModeAllowed
    const adminPatch = await request.patch("/api/v1/companies/current", {
      data: { aiRealModeAllowed: true },
    });

    // ENTONCES responde 403 Forbidden (CA-04.6)
    expect(adminPatch.status()).toBe(403);

    // 2. Iniciar sesión como OWNER
    const ownerLogin = await request.post("/api/v1/auth/login", {
      data: { email: ownerEmail, password },
    });
    expect(ownerLogin.status()).toBe(200);

    // OWNER modifica aiRealModeAllowed
    const ownerPatch = await request.patch("/api/v1/companies/current", {
      data: { aiRealModeAllowed: true },
    });

    // ENTONCES responde 200 OK y se actualiza
    expect(ownerPatch.status()).toBe(200);
    const updated = await ownerPatch.json();
    expect(updated.company.aiRealModeAllowed).toBe(true);
  });

  test("TC-HU04-07: Asientos de auditoría generados por cada modificación de parámetros e identidad", async ({
    request,
  }) => {
    const ts = Date.now();
    const ownerEmail = `owner07_${ts}@test360.com`;
    const password = "Password123!Config";
    const hashed = hashPassword(password);

    const owner = await prisma.user.create({
      data: {
        name: "Propietario Auditoría",
        email: ownerEmail,
        accounts: { create: { accountId: ownerEmail, providerId: "credentials", password: hashed } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Auditoría Settings", slug: `audit-settings-${ts}` },
    });

    await prisma.membership.create({
      data: { userId: owner.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    // Iniciar sesión
    const loginRes = await request.post("/api/v1/auth/login", {
      data: { email: ownerEmail, password },
    });
    expect(loginRes.status()).toBe(200);

    // Modificar parámetros generales
    const patchRes = await request.patch("/api/v1/companies/current", {
      data: {
        ticketFooter: "Nuevo Pie Auditado",
        maxSellerDiscount: 12,
      },
    });
    expect(patchRes.status()).toBe(200);

    // ENTONCES se encuentra el asiento en AuditLog (CA-04.7)
    const auditRecord = await prisma.auditLog.findFirst({
      where: {
        companyId: company.id,
        action: "COMPANY_SETTINGS_UPDATED",
      },
    });

    expect(auditRecord).not.toBeNull();
    expect(auditRecord?.entity).toBe("Company");
    expect(auditRecord?.userId).toBe(owner.id);
  });
});
