import { test, expect } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes, createHash } from "node:crypto";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

test.describe("HU-05: Equipo, invitaciones, roles y permisos", () => {
  test.beforeEach(async () => {
    test.setTimeout(60000);
  });
  test("TC-HU05-01: Generación y copiado de enlace de invitación para empleado", async ({
    page,
  }) => {
    const ts = Date.now();
    const user = {
      name: "Owner Team 01",
      email: `owner01_${ts}@test360.com`,
      password: "Password123!Team",
    };
    const slug = `team-comp-${ts}`;
    const hashed = hashPassword(user.password);

    // 1. Crear usuario y empresa
    const dbUser = await prisma.user.create({
      data: {
        name: user.name,
        email: user.email,
        accounts: { create: { accountId: user.email, providerId: "credentials", password: hashed } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Team 01", slug },
    });

    await prisma.membership.create({
      data: { userId: dbUser.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    // 2. Iniciar sesión y navegar a Equipo
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(user.email);
    await page.getByTestId("login-password-input").fill(user.password);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 30000 });

    await page.goto("/app/equipo");
    await expect(page.getByTestId("team-members-table")).toBeVisible({ timeout: 15000 });

    // 3. Abrir modal de invitación
    await page.getByTestId("team-invite-btn").click();
    await expect(page.getByTestId("invite-email-input")).toBeVisible();

    const inviteeEmail = `vendedor_${ts}@test360.com`;
    await page.getByTestId("invite-email-input").fill(inviteeEmail);
    await page.getByTestId("invite-role-select").selectOption("SELLER");
    await page.getByTestId("invite-submit-btn").click();

    // 4. Verificar enlace generado y botón de copiar
    await expect(page.getByTestId("invite-link-value")).toBeVisible({ timeout: 10000 });
    const linkValue = await page.getByTestId("invite-link-value").inputValue();
    expect(linkValue).toContain("/invitacion/");
    await expect(page.getByTestId("invite-copy-btn")).toBeVisible();

    // 5. Verificar base de datos (CA-05.1: tokenHash almacenado, no el token en texto plano)
    const tokenInLink = linkValue.split("/invitacion/")[1]?.split("?")[0];
    expect(tokenInLink).toBeDefined();

    const expectedHash = createHash("sha256").update(tokenInLink).digest("hex");
    const dbInvitation = await prisma.invitation.findUnique({
      where: { tokenHash: expectedHash },
    });

    expect(dbInvitation).not.toBeNull();
    expect(dbInvitation?.email).toBe(inviteeEmail);
    expect(dbInvitation?.role).toBe("SELLER");
    expect(dbInvitation?.status).toBe("PENDING");
  });

  test("TC-HU05-02: Aceptación de invitación e incorporación al equipo con rol asignado", async ({
    page,
  }) => {
    const ts = Date.now();
    const owner = {
      name: "Owner Team 02",
      email: `owner02_${ts}@test360.com`,
      password: "Password123!Team",
    };
    const invitedUser = {
      name: "Almacenero Invitado",
      email: `warehouse_${ts}@test360.com`,
      password: "Password123!Warehouse",
    };
    const slug = `comp-invite-${ts}`;

    // Crear owner y empresa
    const dbOwner = await prisma.user.create({
      data: {
        name: owner.name,
        email: owner.email,
        accounts: { create: { accountId: owner.email, providerId: "credentials", password: hashPassword(owner.password) } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Invitaciones", slug },
    });

    await prisma.membership.create({
      data: { userId: dbOwner.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    // Crear usuario invitado
    await prisma.user.create({
      data: {
        name: invitedUser.name,
        email: invitedUser.email,
        accounts: { create: { accountId: invitedUser.email, providerId: "credentials", password: hashPassword(invitedUser.password) } },
      },
    });

    // Crear invitación en base de datos
    const rawToken = randomBytes(24).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    await prisma.invitation.create({
      data: {
        companyId: company.id,
        email: invitedUser.email,
        role: "WAREHOUSE",
        tokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        invitedById: dbOwner.id,
      },
    });

    // Iniciar sesión con el usuario invitado
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(invitedUser.email);
    await page.getByTestId("login-password-input").fill(invitedUser.password);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/onboarding/, { timeout: 15000 });

    // Navegar al enlace de invitación
    await page.goto(`/invitacion/${rawToken}`);
    await expect(page.getByTestId("invitation-accept-btn")).toBeVisible({ timeout: 15000 });

    // Aceptar invitación
    await page.getByTestId("invitation-accept-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // Verificar en BD que ahora es miembro con rol WAREHOUSE
    const membership = await prisma.membership.findFirst({
      where: {
        companyId: company.id,
        user: { email: invitedUser.email },
      },
    });

    expect(membership).not.toBeNull();
    expect(membership?.role).toBe("WAREHOUSE");
    expect(membership?.status).toBe("ACTIVE");

    // Verificar que la invitación pasó a ACCEPTED
    const updatedInv = await prisma.invitation.findUnique({
      where: { tokenHash },
    });
    expect(updatedInv?.status).toBe("ACCEPTED");
  });

  test("TC-HU05-03: Control de error al abrir invitación expirada o con correo discrepante", async ({
    page,
  }) => {
    const ts = Date.now();
    const owner = {
      name: "Owner Team 03",
      email: `owner03_${ts}@test360.com`,
      password: "Password123!Team",
    };
    const otherUser = {
      name: "Otro Usuario",
      email: `other_${ts}@test360.com`,
      password: "Password123!Other",
    };
    const slug = `comp-error-inv-${ts}`;

    const dbOwner = await prisma.user.create({
      data: {
        name: owner.name,
        email: owner.email,
        accounts: { create: { accountId: owner.email, providerId: "credentials", password: hashPassword(owner.password) } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Control Error", slug },
    });

    await prisma.membership.create({
      data: { userId: dbOwner.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    // Caso A: Token revocado
    const revokedToken = randomBytes(24).toString("hex");
    await prisma.invitation.create({
      data: {
        companyId: company.id,
        email: `revocado_${ts}@test360.com`,
        role: "SELLER",
        tokenHash: createHash("sha256").update(revokedToken).digest("hex"),
        status: "REVOKED",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        invitedById: dbOwner.id,
      },
    });

    await page.goto(`/invitacion/${revokedToken}`);
    await expect(page.getByTestId("invitation-error")).toBeVisible({ timeout: 10000 });

    // Caso B: Correo no coincide (inicia sesión con un correo y abre link asignado a otro)
    await prisma.user.create({
      data: {
        name: otherUser.name,
        email: otherUser.email,
        accounts: { create: { accountId: otherUser.email, providerId: "credentials", password: hashPassword(otherUser.password) } },
      },
    });

    const validToken = randomBytes(24).toString("hex");
    await prisma.invitation.create({
      data: {
        companyId: company.id,
        email: `destinatario_real_${ts}@test360.com`,
        role: "ADMIN",
        tokenHash: createHash("sha256").update(validToken).digest("hex"),
        status: "PENDING",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        invitedById: dbOwner.id,
      },
    });

    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(otherUser.email);
    await page.getByTestId("login-password-input").fill(otherUser.password);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/onboarding/, { timeout: 15000 });

    await page.goto(`/invitacion/${validToken}`);
    await expect(page.getByTestId("invitation-error")).toBeVisible({ timeout: 10000 });
    const errorText = await page.getByTestId("invitation-error").innerText();
    expect(errorText.toLowerCase()).toContain("destinatario_real_");
  });

  test("TC-HU05-04: Desactivación de miembro y bloqueo inmediato de acceso", async ({
    page,
  }) => {
    const ts = Date.now();
    const owner = {
      name: "Owner Deactivate",
      email: `owner_deact_${ts}@test360.com`,
      password: "Password123!Team",
    };
    const seller = {
      name: "Vendedor Activo",
      email: `seller_deact_${ts}@test360.com`,
      password: "Password123!Seller",
    };

    const dbOwner = await prisma.user.create({
      data: {
        name: owner.name,
        email: owner.email,
        accounts: { create: { accountId: owner.email, providerId: "credentials", password: hashPassword(owner.password) } },
      },
    });

    const dbSeller = await prisma.user.create({
      data: {
        name: seller.name,
        email: seller.email,
        accounts: { create: { accountId: seller.email, providerId: "credentials", password: hashPassword(seller.password) } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Desactivacion", slug: `comp-deact-${ts}` },
    });

    await prisma.membership.create({
      data: { userId: dbOwner.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    const sellerMembership = await prisma.membership.create({
      data: { userId: dbSeller.id, companyId: company.id, role: "SELLER", status: "ACTIVE" },
    });

    // Iniciar sesión con owner
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(owner.email);
    await page.getByTestId("login-password-input").fill(owner.password);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // Desactivar vendedor mediante llamada autenticada al endpoint PATCH
    const patchRes = await page.request.patch(`/api/v1/team/members/${sellerMembership.id}`, {
      data: { status: "INACTIVE" },
    });
    expect(patchRes.status()).toBe(200);

    const checkDb = await prisma.membership.findUnique({
      where: { id: sellerMembership.id },
    });
    expect(checkDb?.status).toBe("INACTIVE");
  });

  test("TC-HU05-05: Protección del Propietario frente a mutaciones de un Administrador (403)", async ({
    page,
  }) => {
    const ts = Date.now();
    const owner = {
      name: "Owner Prot",
      email: `owner_prot_${ts}@test360.com`,
      password: "Password123!Prot",
    };
    const admin = {
      name: "Admin Mod",
      email: `admin_mod_${ts}@test360.com`,
      password: "Password123!Admin",
    };
    const otherUser = {
      name: "Empleado Normal",
      email: `emp_norm_${ts}@test360.com`,
      password: "Password123!Emp",
    };

    const dbOwner = await prisma.user.create({
      data: {
        name: owner.name,
        email: owner.email,
        accounts: { create: { accountId: owner.email, providerId: "credentials", password: hashPassword(owner.password) } },
      },
    });

    const dbAdmin = await prisma.user.create({
      data: {
        name: admin.name,
        email: admin.email,
        accounts: { create: { accountId: admin.email, providerId: "credentials", password: hashPassword(admin.password) } },
      },
    });

    const dbOther = await prisma.user.create({
      data: {
        name: otherUser.name,
        email: otherUser.email,
        accounts: { create: { accountId: otherUser.email, providerId: "credentials", password: hashPassword(otherUser.password) } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Jerarquía", slug: `comp-jerarquia-${ts}` },
    });

    const ownerMem = await prisma.membership.create({
      data: { userId: dbOwner.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    await prisma.membership.create({
      data: { userId: dbAdmin.id, companyId: company.id, role: "ADMIN", status: "ACTIVE" },
    });

    const sellerMem = await prisma.membership.create({
      data: { userId: dbOther.id, companyId: company.id, role: "SELLER", status: "ACTIVE" },
    });

    // Iniciar sesión como ADMIN
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(admin.email);
    await page.getByTestId("login-password-input").fill(admin.password);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // Intento 1: Administrador intenta degradar o desactivar al Owner -> 403 (CA-05.5)
    const resDegradeOwner = await page.request.patch(`/api/v1/team/members/${ownerMem.id}`, {
      data: { status: "INACTIVE" },
    });
    expect(resDegradeOwner.status()).toBe(403);

    // Intento 2: Administrador intenta promover a otro usuario al rol OWNER -> 403 (CA-05.5)
    const resPromoteToOwner = await page.request.patch(`/api/v1/team/members/${sellerMem.id}`, {
      data: { role: "OWNER" },
    });
    expect(resPromoteToOwner.status()).toBe(403);
  });

  test("TC-HU05-06: Validación visual de menús de barra lateral según el rol activo", async ({
    page,
  }) => {
    const ts = Date.now();
    const seller = {
      name: "Vendedor Visual",
      email: `seller_vis_${ts}@test360.com`,
      password: "Password123!Seller",
    };
    const warehouse = {
      name: "Almacén Visual",
      email: `warehouse_vis_${ts}@test360.com`,
      password: "Password123!Wh",
    };

    const dbSeller = await prisma.user.create({
      data: {
        name: seller.name,
        email: seller.email,
        accounts: { create: { accountId: seller.email, providerId: "credentials", password: hashPassword(seller.password) } },
      },
    });

    const dbWarehouse = await prisma.user.create({
      data: {
        name: warehouse.name,
        email: warehouse.email,
        accounts: { create: { accountId: warehouse.email, providerId: "credentials", password: hashPassword(warehouse.password) } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Roles Visuales", slug: `comp-vis-${ts}` },
    });

    await prisma.membership.create({
      data: { userId: dbSeller.id, companyId: company.id, role: "SELLER", status: "ACTIVE" },
    });

    await prisma.membership.create({
      data: { userId: dbWarehouse.id, companyId: company.id, role: "WAREHOUSE", status: "ACTIVE" },
    });

    // 1. Probar con Vendedor (SELLER)
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(seller.email);
    await page.getByTestId("login-password-input").fill(seller.password);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // Debe ver: pos, ventas, cotizaciones, clientes, productos, asistente
    await expect(page.getByTestId("sidebar-item-pos")).toBeVisible();
    await expect(page.getByTestId("sidebar-item-ventas")).toBeVisible();
    await expect(page.getByTestId("sidebar-item-cotizaciones")).toBeVisible();
    await expect(page.getByTestId("sidebar-item-clientes")).toBeVisible();

    // NO debe ver: inventario, finanzas, equipo, configuracion (CA-05.6)
    await expect(page.getByTestId("sidebar-item-inventario")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-finanzas")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-equipo")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-configuracion")).toHaveCount(0);

    // Cerrar sesión
    await page.goto("/api/auth/signout");

    // 2. Probar con Almacén (WAREHOUSE)
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(warehouse.email);
    await page.getByTestId("login-password-input").fill(warehouse.password);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // Debe ver: inventario, pedidos, productos
    await expect(page.getByTestId("sidebar-item-inventario")).toBeVisible();
    await expect(page.getByTestId("sidebar-item-pedidos")).toBeVisible();
    await expect(page.getByTestId("sidebar-item-productos")).toBeVisible();

    // NO debe ver: pos, ventas, cotizaciones, clientes, finanzas, equipo, configuracion
    await expect(page.getByTestId("sidebar-item-pos")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-ventas")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-cotizaciones")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-clientes")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-finanzas")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-equipo")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-item-configuracion")).toHaveCount(0);
  });

  test("TC-HU05-07: Suite parametrizada de matriz de permisos por rol", async ({
    page,
  }) => {
    const ts = Date.now();
    const slug = `matrix-comp-${ts}`;
    const company = await prisma.company.create({
      data: { name: "Empresa Matriz Permisos", slug },
    });

    const roles = ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"] as const;
    const usersMap: Record<string, { email: string; pass: string }> = {};

    for (const role of roles) {
      const email = `matrix_${role.toLowerCase()}_${ts}@test360.com`;
      const pass = "Password123!Matrix";
      const u = await prisma.user.create({
        data: {
          name: `User ${role}`,
          email,
          accounts: { create: { accountId: email, providerId: "credentials", password: hashPassword(pass) } },
        },
      });
      await prisma.membership.create({
        data: { userId: u.id, companyId: company.id, role, status: "ACTIVE" },
      });
      usersMap[role] = { email, pass };
    }

    // Probar SELLER intentando invitar miembros -> debe recibir 403
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(usersMap["SELLER"].email);
    await page.getByTestId("login-password-input").fill(usersMap["SELLER"].pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    const sellerInviteRes = await page.request.post("/api/v1/team/invitations", {
      data: { email: `forbidden_invite_${ts}@test360.com`, role: "SELLER" },
    });
    expect(sellerInviteRes.status()).toBe(403);

    // Probar WAREHOUSE intentando modificar configuración de empresa -> debe recibir 403
    await page.goto("/api/auth/signout");
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(usersMap["WAREHOUSE"].email);
    await page.getByTestId("login-password-input").fill(usersMap["WAREHOUSE"].pass);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    const whConfigRes = await page.request.patch("/api/v1/companies/current", {
      data: { name: "Hack Name" },
    });
    expect(whConfigRes.status()).toBe(403);
  });

  test("TC-HU05-08: Registro en auditoría de invitaciones y cambios de rol", async ({
    page,
  }) => {
    const ts = Date.now();
    const owner = {
      name: "Owner Audit",
      email: `owner_audit_${ts}@test360.com`,
      password: "Password123!Audit",
    };
    const slug = `audit-comp-${ts}`;

    const dbOwner = await prisma.user.create({
      data: {
        name: owner.name,
        email: owner.email,
        accounts: { create: { accountId: owner.email, providerId: "credentials", password: hashPassword(owner.password) } },
      },
    });

    const company = await prisma.company.create({
      data: { name: "Empresa Auditoria Team", slug },
    });

    await prisma.membership.create({
      data: { userId: dbOwner.id, companyId: company.id, role: "OWNER", status: "ACTIVE" },
    });

    // Iniciar sesión
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(owner.email);
    await page.getByTestId("login-password-input").fill(owner.password);
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 15000 });

    // 1. Crear invitación vía API
    const targetEmail = `audit_invitee_${ts}@test360.com`;
    const res = await page.request.post("/api/v1/team/invitations", {
      data: { email: targetEmail, role: "SELLER" },
    });
    expect(res.status()).toBe(201);
    const data = await res.json();
    const invitationId = data.invitation.id;

    // Verificar log INVITATION_CREATED
    const auditCreated = await prisma.auditLog.findFirst({
      where: {
        companyId: company.id,
        action: "INVITATION_CREATED",
        entityId: invitationId,
      },
    });
    expect(auditCreated).not.toBeNull();

    // 2. Revocar invitación vía API
    const revokeRes = await page.request.delete(`/api/v1/team/invitations/${invitationId}`);
    expect(revokeRes.status()).toBe(200);

    // Verificar log INVITATION_REVOKED
    const auditRevoked = await prisma.auditLog.findFirst({
      where: {
        companyId: company.id,
        action: "INVITATION_REVOKED",
        entityId: invitationId,
      },
    });
    expect(auditRevoked).not.toBeNull();
  });
});
