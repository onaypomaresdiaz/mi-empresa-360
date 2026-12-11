import { test, expect, Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { prisma } from "../src/server/db";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/ingresar");
  await page.getByTestId("login-email-input").fill(email);
  await page.getByTestId("login-password-input").fill(password);
  await page.getByTestId("login-submit-btn").click();
  await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });
}

test.describe("HU-21: Auditoría de seguridad, regresión y publicación", () => {
  test.beforeEach(async () => {
    test.setTimeout(120000);
  });

  test("TC-HU21-02: Barrido transversal de aislamiento multiempresa (404) y matriz completa rol × endpoint", async ({
    browser,
  }) => {
    const ts = Date.now();
    const pass = "Pass123!Audit21";

    // Crear Empresa A (con 4 roles: OWNER, ADMIN, SELLER, WAREHOUSE) y Empresa B (con recursos en todos los módulos)
    const compA = await prisma.company.create({
      data: {
        name: `Audit Comp A ${ts}`,
        slug: `audit-a-${ts}`,
        currency: "USD",
      },
    });
    const compB = await prisma.company.create({
      data: {
        name: `Audit Comp B ${ts}`,
        slug: `audit-b-${ts}`,
        currency: "USD",
      },
    });

    const makeUser = async (role: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE", companyId: string, tag: string) => {
      const email = `audit_${tag}_${ts}@test360.com`;
      const user = await prisma.user.create({
        data: {
          name: `Audit ${tag}`,
          email,
          accounts: {
            create: { accountId: email, providerId: "credentials", password: hashPassword(pass) },
          },
          memberships: {
            create: { companyId, role, status: "ACTIVE" },
          },
        },
      });
      return { user, email };
    };

    const ownerA = await makeUser("OWNER", compA.id, "owner_a");
    const adminA = await makeUser("ADMIN", compA.id, "admin_a");
    const sellerA = await makeUser("SELLER", compA.id, "seller_a");
    const warehouseA = await makeUser("WAREHOUSE", compA.id, "warehouse_a");
    const ownerB = await makeUser("OWNER", compB.id, "owner_b");

    // Crear recursos completos en Empresa B
    const catFinB = await prisma.financialCategory.create({
      data: { companyId: compB.id, name: "Ventas B", type: "INCOME", nature: "OPERATING", isSystem: true },
    });
    const prodB = await prisma.product.create({
      data: {
        companyId: compB.id,
        type: "PRODUCT",
        name: "Producto B Confidencial",
        sku: `SKU-B-${ts}`,
        price: 100,
        cost: 40,
        currentStock: 10,
        minStock: 2,
      },
    });
    const custB = await prisma.customer.create({
      data: {
        companyId: compB.id,
        name: "Cliente B Confidencial",
        email: `cust_b_${ts}@privado.com`,
      },
    });
    const saleB = await prisma.sale.create({
      data: {
        companyId: compB.id,
        customerId: custB.id,
        userId: ownerB.user.id,
        saleNumber: `VTA-B-${ts}`,
        channel: "POS",
        status: "CONFIRMED",
        idempotencyKey: `audit-sale-b-${ts}`,
        subtotal: 100,
        discountTotal: 0,
        taxBaseTotal: 86.21,
        taxTotal: 13.79,
        total: 100,
        items: {
          create: {
            productId: prodB.id,
            productName: prodB.name,
            productSku: prodB.sku,
            quantity: 1,
            unitPrice: 100,
            unitCost: 40,
            taxRate: 0.16,
            grossTotal: 100,
            netTotal: 100,
            taxBase: 86.21,
            taxAmount: 13.79,
          },
        },
      },
    });
    const quoteB = await prisma.quote.create({
      data: {
        companyId: compB.id,
        customerId: custB.id,
        userId: ownerB.user.id,
        quoteNumber: `COT-B-${ts}`,
        status: "SENT",
        validUntil: new Date(Date.now() + 86400000),
        subtotal: 100,
        discountTotal: 0,
        taxBaseTotal: 86.21,
        taxTotal: 13.79,
        total: 100,
        items: {
          create: {
            productId: prodB.id,
            productName: prodB.name,
            productSku: prodB.sku,
            quantity: 1,
            unitPrice: 100,
            taxRate: 0.16,
            grossTotal: 100,
            netTotal: 100,
            taxBase: 86.21,
            taxAmount: 13.79,
          },
        },
      },
    });
    const orderB = await prisma.onlineOrder.create({
      data: {
        companyId: compB.id,
        customerId: custB.id,
        orderNumber: `PED-B-${ts}`,
        trackingToken: `tok_audit_b_${ts}`,
        status: "RECEIVED",
        deliveryType: "PICKUP",
        customerName: custB.name,
        customerPhone: "+573001119999",
        paymentMode: "ON_DELIVERY",
        paymentStatus: "PENDING",
        subtotal: 100,
        taxBaseTotal: 86.21,
        taxTotal: 13.79,
        total: 100,
      },
    });
    const txB = await prisma.financialTransaction.create({
      data: {
        companyId: compB.id,
        categoryId: catFinB.id,
        userId: ownerB.user.id,
        type: "INCOME",
        origin: "MANUAL",
        amount: 200,
        description: "Ingreso B",
      },
    });
    const convB = await prisma.aIConversation.create({
      data: {
        companyId: compB.id,
        userId: ownerB.user.id,
        title: "Conversación privada B",
      },
    });

    // 1. Barrido transversal multiempresa: Propietario de Empresa A intenta acceder a recursos de Empresa B -> 100% 404
    const ctxOwnerA = await browser.newContext();
    const pageOwnerA = await ctxOwnerA.newPage();
    await loginAs(pageOwnerA, ownerA.email, pass);

    const crossTenantGets = [
      `/api/v1/companies/${compB.id}`,
      `/api/v1/products/${prodB.id}`,
      `/api/v1/customers/${custB.id}`,
      `/api/v1/sales/${saleB.id}`,
      `/api/v1/quotes/${quoteB.id}`,
      `/api/v1/orders/${orderB.id}`,
      `/api/v1/assistant/conversations/${convB.id}`,
    ];
    for (const url of crossTenantGets) {
      const res = await pageOwnerA.request.get(url);
      expect(res.status(), `GET ${url} debe responder 404 por aislamiento multiempresa`).toBe(404);
    }

    const crossTenantSwitch = await pageOwnerA.request.post("/api/v1/companies/active", {
      data: { companyId: compB.id },
    });
    expect(crossTenantSwitch.status()).toBe(404);

    const crossTenantDelTx = await pageOwnerA.request.delete(`/api/v1/finance/transactions/${txB.id}`);
    expect(crossTenantDelTx.status()).toBe(404);

    // 2. Matriz completa de permisos rol × endpoint en Empresa A
    const ctxAdminA = await browser.newContext();
    const pageAdminA = await ctxAdminA.newPage();
    await loginAs(pageAdminA, adminA.email, pass);

    const ctxSellerA = await browser.newContext();
    const pageSellerA = await ctxSellerA.newPage();
    await loginAs(pageSellerA, sellerA.email, pass);

    const ctxWhA = await browser.newContext();
    const pageWhA = await ctxWhA.newPage();
    await loginAs(pageWhA, warehouseA.email, pass);

    // ADMIN puede ver finanzas y auditoría IA (200), pero NO puede cambiar aiRealModeAllowed (403)
    expect((await pageAdminA.request.get("/api/v1/finance/results")).status()).toBe(200);
    expect((await pageAdminA.request.get("/api/v1/audit/ai-activity")).status()).toBe(200);
    expect(
      (
        await pageAdminA.request.patch("/api/v1/companies/current", {
          data: { aiRealModeAllowed: true },
        })
      ).status()
    ).toBe(403);

    // SELLER puede consultar ventas y clientes (200), pero NO finanzas, auditoría IA, equipo ni configurar empresa (403)
    expect((await pageSellerA.request.get("/api/v1/sales")).status()).toBe(200);
    expect((await pageSellerA.request.get("/api/v1/customers")).status()).toBe(200);
    expect((await pageSellerA.request.get("/api/v1/finance/results")).status()).toBe(403);
    expect((await pageSellerA.request.get("/api/v1/audit/ai-activity")).status()).toBe(403);
    expect((await pageSellerA.request.get("/api/v1/team")).status()).toBe(403);
    expect(
      (
        await pageSellerA.request.patch("/api/v1/companies/current", {
          data: { name: "Intento Vendedor" },
        })
      ).status()
    ).toBe(403);

    // WAREHOUSE puede ver inventario y pedidos (200), pero NO finanzas, ventas, auditoría IA ni equipo (403)
    expect((await pageWhA.request.get("/api/v1/inventory")).status()).toBe(200);
    expect((await pageWhA.request.get("/api/v1/orders")).status()).toBe(200);
    expect((await pageWhA.request.get("/api/v1/finance/results")).status()).toBe(403);
    expect((await pageWhA.request.get("/api/v1/sales")).status()).toBe(403);
    expect((await pageWhA.request.get("/api/v1/audit/ai-activity")).status()).toBe(403);
    expect((await pageWhA.request.get("/api/v1/team")).status()).toBe(403);

    await ctxOwnerA.close();
    await ctxAdminA.close();
    await ctxSellerA.close();
    await ctxWhA.close();
  });

  test("TC-HU21-03: Verificación de cabeceras de seguridad HTTP (CSP, HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy)", async ({
    request,
  }) => {
    for (const endpoint of ["/", "/ingresar", "/api/health"]) {
      const res = await request.get(endpoint);
      expect(res.status()).toBe(200);
      const headers = res.headers();

      expect(headers["content-security-policy"], `CSP ausente en ${endpoint}`).toContain(
        "default-src 'self'"
      );
      expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(headers["strict-transport-security"], `HSTS ausente en ${endpoint}`).toContain(
        "max-age="
      );
      expect(headers["x-content-type-options"], `X-Content-Type-Options en ${endpoint}`).toBe(
        "nosniff"
      );
      expect(headers["x-frame-options"], `X-Frame-Options en ${endpoint}`).toBe("DENY");
      expect(headers["referrer-policy"], `Referrer-Policy en ${endpoint}`).toBe(
        "strict-origin-when-cross-origin"
      );
      expect(headers["permissions-policy"], `Permissions-Policy en ${endpoint}`).toContain(
        "camera=()"
      );
      expect(headers["x-powered-by"]).toBeUndefined();
    }
  });

  test("TC-HU21-04: Escaneo automatizado de secretos sobre árbol versionable e historial Git sin hallazgos", async () => {
    const scan = spawnSync(process.execPath, ["scripts/security-scan.mjs"], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    expect(scan.status, `security-scan falló: ${scan.stderr || scan.stdout}`).toBe(0);
    expect(scan.stdout).toContain("Escaneo de seguridad completado sin hallazgos críticos");
  });

  test("TC-HU21-05: Verificación de .env.example, .gitignore, .dockerignore, Dockerfile no-root, README y guía de despliegue", async () => {
    const root = process.cwd();

    // 1. .env.example sin credenciales reales y con instrucciones de generación
    const envExample = fs.readFileSync(path.join(root, ".env.example"), "utf8");
    const envActiveLines = envExample
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0 && !line.trim().startsWith("#"))
      .join("\n");
    expect(envExample).toContain("BETTER_AUTH_SECRET=");
    expect(envExample).toContain("AI_KEYS_ENCRYPTION_KEY=");
    expect(envExample).toContain("APP_URL=");
    expect(envExample).toContain("randomBytes(32)");
    expect(envActiveLines).not.toMatch(/sk_live_/);
    expect(envExample).not.toMatch(/sk_live_[0-9a-zA-Z]{8,}/);
    expect(envExample).not.toMatch(/AIza[0-9A-Za-z_-]{35}/);
    expect(envExample).not.toMatch(/192\.168\.1\.148/);

    // 2. .gitignore y .dockerignore excluyen datos sensibles y locales
    const gitignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
    for (const pattern of [".env", ".postgres/", "storage/", "node_modules/", ".next/", "test-results/", "playwright-report/", "*.tsbuildinfo"]) {
      expect(gitignore).toContain(pattern);
    }

    const dockerignore = fs.readFileSync(path.join(root, ".dockerignore"), "utf8");
    for (const pattern of [".env", ".git", ".postgres", "storage", "node_modules", ".next"]) {
      expect(dockerignore).toContain(pattern);
    }

    // 3. Dockerfile multi-stage con usuario no root y HEALTHCHECK /api/health
    const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
    expect(dockerfile).toContain("USER nextjs");
    expect(dockerfile).toContain(".next/standalone");
    expect(dockerfile).toContain("/api/health");
    expect(dockerfile).not.toMatch(/sk_live_|sk_test_|AIza/);

    // 4. README.md y docs/guia-despliegue.md completos
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    expect(readme).toContain(".env.example");
    expect(readme).toContain("npm run dev");
    expect(readme).toContain("npm run test:e2e");
    expect(readme).toContain("npm run test:evals");
    expect(readme).toContain("docker compose --profile app up --build");

    const deployGuide = fs.readFileSync(path.join(root, "docs", "guia-despliegue.md"), "utf8");
    for (const section of [
      "Infraestructura",
      "PostgreSQL 16",
      "Docker",
      "Variables de Entorno",
      "HTTPS",
      "Seguridad",
      "Copias de Seguridad",
      "Actualizaciones",
      "Costes",
    ]) {
      expect(deployGuide).toContain(section);
    }
  });

  test("TC-HU21-09: Prohibición absoluta de siembra de datos de demostración en APP_ENV=production", async () => {
    const resAppProd = spawnSync(process.execPath, ["scripts/seed-demo.mjs"], {
      cwd: process.cwd(),
      env: { ...process.env, APP_ENV: "production", NODE_ENV: "development" },
      encoding: "utf8",
    });
    expect(resAppProd.status).not.toBe(0);
    expect(resAppProd.stderr + resAppProd.stdout).toContain("Prohibido cargar datos de demostración");

    const resNodeProd = spawnSync(process.execPath, ["scripts/seed-demo.mjs"], {
      cwd: process.cwd(),
      env: { ...process.env, APP_ENV: "development", NODE_ENV: "production" },
      encoding: "utf8",
    });
    expect(resNodeProd.status).not.toBe(0);
    expect(resNodeProd.stderr + resNodeProd.stdout).toContain("Prohibido cargar datos de demostración");
  });
});
