import { test, expect, Page } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";
import { encryptSecret, decryptSecret } from "../src/server/crypto";
import { redactString, redactValue } from "../src/server/logger";
import {
  classifyGeminiApiError,
  fetchPaginatedGeminiModels,
  filterCompatibleAssistantModels,
  GOOGLE_AI_STUDIO_USAGE_URL,
  isValidGeminiModelId,
} from "../src/server/ai/models";

// CA-18.9: Las pruebas que escriben claves desactivan trazas y capturas de Playwright
test.use({ trace: "off", screenshot: "off" });

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function createAITestUser(opts: {
  ts: number;
  suffix: string;
  aiRealModeAllowed?: boolean;
  role?: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE";
}) {
  const pass = `Pass123!AI${opts.suffix}`;
  const slug = `empresa-ai-${opts.suffix.toLowerCase()}-${opts.ts}`;
  const company = await prisma.company.create({
    data: {
      name: `Empresa IA ${opts.suffix}`,
      slug,
      currency: "USD",
      primaryColor: "#7c2d12",
      secondaryColor: "#d97706",
      aiRealModeAllowed: opts.aiRealModeAllowed ?? false,
    },
  });

  const email = `user_ai_${opts.suffix.toLowerCase()}_${opts.ts}@test360.com`;
  const user = await prisma.user.create({
    data: {
      name: `Usuario IA ${opts.suffix}`,
      email,
      accounts: {
        create: {
          accountId: email,
          providerId: "credentials",
          password: hashPassword(pass),
        },
      },
      memberships: {
        create: {
          companyId: company.id,
          role: opts.role ?? "OWNER",
          status: "ACTIVE",
        },
      },
    },
  });

  return { company, user, email, pass };
}

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/ingresar");
  await page.getByTestId("login-email-input").fill(email);
  await page.getByTestId("login-password-input").fill(password);
  await page.getByTestId("login-submit-btn").click();
  await expect(page).toHaveURL(/.*\/app\/dashboard/, { timeout: 25000 });
}

test.describe("HU-18: Configuración personal de IA (Catálogo Dinámico)", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  test("TC-HU18-01: Estado inicial del panel de IA en modo simulado predeterminado y enlace a Google AI Studio", async ({
    page,
  }) => {
    const ts = Date.now();
    const { email, pass } = await createAITestUser({
      ts,
      suffix: "01",
      aiRealModeAllowed: false,
    });

    await loginAs(page, email, pass);
    await page.goto("/app/cuenta/ia");

    await expect(page.getByTestId("ai-settings-status-card")).toBeVisible();
    await expect(page.getByTestId("ai-settings-mode-value")).toHaveText("Simulado");
    await expect(page.getByTestId("ai-settings-key-status")).toHaveText("No configurada");
    await expect(page.getByTestId("ai-settings-mode-toggle")).toBeDisabled();
    await expect(page.getByTestId("ai-settings-mode-disabled-reason")).toBeVisible();
    await expect(page.getByTestId("ai-settings-cost-warning")).toBeVisible();
    await expect(page.getByTestId("ai-settings-test-env-notice")).toBeVisible();

    // Botón de consulta dinámica deshabilitado sin clave + enlace a Google AI Studio
    await expect(page.getByTestId("ai-settings-fetch-models-btn")).toBeDisabled();
    const limitsLink = page.getByTestId("ai-settings-aistudio-limits-link");
    await expect(limitsLink).toBeVisible();
    await expect(limitsLink).toHaveAttribute("href", GOOGLE_AI_STUDIO_USAGE_URL);
    await expect(limitsLink).toHaveAttribute("target", "_blank");
  });

  test("TC-HU18-02: Cifrado simétrico AES-256-GCM en base de datos, IV único y retorno seguro de máscara", async ({
    page,
  }) => {
    const ts = Date.now();
    const { user, email, pass } = await createAITestUser({
      ts,
      suffix: "02",
      aiRealModeAllowed: true,
    });
    const fakeKey = `AIzaSyDummyVaultTestKey${ts}9876`;

    await loginAs(page, email, pass);

    // Primer guardado
    const res1 = await page.request.put("/api/v1/account/ai", {
      data: { model: "gemini-2.5-flash", apiKey: fakeKey },
    });
    expect(res1.status()).toBe(200);
    const json1 = await res1.json();
    expect(json1.settings.keyStatus).toBe("CONFIGURED");
    expect(json1.settings.keyLast4).toBe("9876");
    expect(JSON.stringify(json1)).not.toContain(fakeKey);

    const row1 = await prisma.userAISettings.findUnique({ where: { userId: user.id } });
    expect(row1).toBeTruthy();
    expect(row1!.encryptedKey).toBeTruthy();
    expect(row1!.iv).toBeTruthy();
    expect(row1!.authTag).toBeTruthy();
    expect(row1!.keyVersion).toBe("v1");
    expect(row1!.keyLast4).toBe("9876");
    expect(JSON.stringify(row1)).not.toContain(fakeKey);

    // Segundo guardado de la MISMA clave -> debe producir IV y cifrado distintos
    const res2 = await page.request.put("/api/v1/account/ai", {
      data: { model: "gemini-2.5-flash", apiKey: fakeKey },
    });
    expect(res2.status()).toBe(200);

    const row2 = await prisma.userAISettings.findUnique({ where: { userId: user.id } });
    expect(row2!.iv).not.toBe(row1!.iv);
    expect(row2!.encryptedKey).not.toBe(row1!.encryptedKey);
    expect(row2!.authTag).not.toBe(row1!.authTag);
  });

  test("TC-HU18-03: Consulta dinámica paginada, búsqueda, selección y cero filtración de clave al navegador", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { email, pass } = await createAITestUser({
      ts,
      suffix: "03",
      aiRealModeAllowed: true,
    });
    const fakeKey = `AIzaSyNoBrowserLeakTest${ts}4321`;

    await request.get("/api/test-diagnostic?action=reset");
    await loginAs(page, email, pass);
    await page.goto("/app/cuenta/ia");

    // 1. Ingresar clave personal y consultar catálogo dinámico (simulado 2 páginas, 0 red externa)
    await page.getByTestId("ai-settings-key-input").fill(fakeKey);
    await expect(page.getByTestId("ai-settings-fetch-models-btn")).toBeEnabled();
    await page.getByTestId("ai-settings-fetch-models-btn").click();

    await expect(page.getByTestId("ai-settings-model-list")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("ai-settings-models-meta")).toContainText("2 páginas");

    // Verificar que se muestran nombre comercial + identificador técnico y se filtran modelos incompatibles
    const flashOption = page.getByTestId("ai-settings-model-option-gemini-2.5-flash");
    await expect(flashOption).toBeVisible();
    await expect(flashOption).toContainText("Gemini 2.5 Flash");
    await expect(flashOption).toContainText("gemini-2.5-flash");
    await expect(page.getByTestId("ai-settings-model-option-gemini-3-flash-preview")).toBeVisible();
    await expect(page.getByTestId("ai-settings-model-option-text-embedding-004")).toHaveCount(0);
    await expect(page.getByTestId("ai-settings-model-option-imagen-3.0-generate-002")).toHaveCount(0);
    await expect(page.getByTestId("ai-settings-model-option-veo-2.0-generate-001")).toHaveCount(0);
    await expect(page.getByTestId("ai-settings-model-option-gemini-2.5-flash-preview-tts")).toHaveCount(0);

    // 2. Buscar dentro del listado y seleccionar un modelo
    await page.getByTestId("ai-settings-model-search").fill("lite");
    await expect(page.getByTestId("ai-settings-model-option-gemini-2.5-flash-lite")).toBeVisible();
    await expect(page.getByTestId("ai-settings-model-option-gemini-2.5-pro")).toHaveCount(0);

    await page.getByTestId("ai-settings-model-option-gemini-2.5-flash-lite").click();
    await expect(page.getByTestId("ai-settings-selected-model-id")).toHaveText("gemini-2.5-flash-lite");

    // 3. Guardar configuración
    await page.getByTestId("ai-settings-save-btn").click();
    await expect(page.getByTestId("ai-settings-key-status")).toHaveText("Configurada", {
      timeout: 15000,
    });
    await expect(page.getByTestId("ai-settings-key-last4")).toContainText("4321");

    // 4. Inspeccionar GET API: nunca contiene la clave ni campos cifrados
    const getRes = await page.request.get("/api/v1/account/ai");
    expect(getRes.status()).toBe(200);
    const getRaw = await getRes.text();
    expect(getRaw).not.toContain(fakeKey);
    expect(getRaw).not.toContain("encryptedKey");
    expect(getRaw).not.toContain("authTag");

    // 5. Recargar página: comprobar storage y cookies sin clave y campo de reemplazo vacío
    await page.reload();
    await expect(page.getByTestId("ai-settings-key-status")).toHaveText("Configurada");
    await expect(page.getByTestId("ai-settings-key-last4")).toContainText("4321");
    await expect(page.getByTestId("ai-settings-selected-model-id")).toHaveText("gemini-2.5-flash-lite");

    await page.getByTestId("ai-settings-replace-key-btn").click();
    await expect(page.getByTestId("ai-settings-key-input")).toHaveValue("");

    const browserStorageDump = await page.evaluate(() => {
      const ls = JSON.stringify(window.localStorage);
      const ss = JSON.stringify(window.sessionStorage);
      const ck = document.cookie;
      return `${ls}|${ss}|${ck}`;
    });
    expect(browserStorageDump).not.toContain(fakeKey);
    expect(browserStorageDump).not.toContain("AIzaSyNoBrowserLeakTest");

    // Confirmar 0 llamadas salientes a googleapis.com
    const diagRes = await request.get("/api/test-diagnostic");
    const diagJson = await diagRes.json();
    const geminiCalls = (diagJson.log || []).filter((entry: { url?: string }) =>
      String(entry.url || "").includes("googleapis.com")
    );
    expect(geminiCalls).toHaveLength(0);
  });

  test("TC-HU18-04: Validación de modelos compatibles, rechazo de incompatibles (400) y paginación multipágina", async ({
    page,
  }) => {
    const ts = Date.now();
    const { email, pass } = await createAITestUser({ ts, suffix: "04" });
    await loginAs(page, email, pass);

    // 1. API rechaza proveedores ajenos, modalidades no textuales e identificadores maliciosos
    for (const forbiddenModel of [
      "gpt-4o",
      "claude-3-5-sonnet",
      "text-embedding-004",
      "imagen-3.0-generate-002",
      "gemini-2.5-flash-preview-tts",
      "gemini-2.0-flash-exp-image-generation",
      "../etc/passwd",
    ]) {
      const res = await page.request.put("/api/v1/account/ai", {
        data: { model: forbiddenModel },
      });
      expect(res.status()).toBe(400);
      const json = await res.json();
      expect(json.code).toBe("INVALID_MODEL");
    }

    // 2. Acepta modelos futuros compatibles de Gemini descubiertos dinámicamente sin cambiar código
    expect(isValidGeminiModelId("gemini-4.0-flash")).toBe(true);
    expect(isValidGeminiModelId("models/gemini-3.5-pro-preview")).toBe(true);
    const futureRes = await page.request.put("/api/v1/account/ai", {
      data: { model: "models/gemini-4.0-flash" },
    });
    expect(futureRes.status()).toBe(200);
    const futureJson = await futureRes.json();
    expect(futureJson.settings.model).toBe("gemini-4.0-flash");

    // 3. Prueba unitaria de paginación (nextPageToken) y filtrado estricto con fetch inyectado
    const seenUrls: string[] = [];
    let seenApiKeyHeader = "";
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(input);
      seenUrls.push(urlStr);
      const headers = (init?.headers || {}) as Record<string, string>;
      seenApiKeyHeader = headers["x-goog-api-key"] || "";
      const parsed = new URL(urlStr);
      // Nunca enviar la clave en la query string
      expect(parsed.searchParams.get("key")).toBeNull();
      const token = parsed.searchParams.get("pageToken");
      if (!token) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: "models/gemini-3.0-flash",
                displayName: "Gemini 3.0 Flash",
                supportedGenerationMethods: ["generateContent", "countTokens"],
                inputTokenLimit: 1000000,
                outputTokenLimit: 65536,
              },
              {
                name: "models/text-embedding-004",
                displayName: "Text Embedding 004",
                supportedGenerationMethods: ["embedContent"],
              },
            ],
            nextPageToken: "tok-page-2",
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          models: [
            {
              name: "models/gemini-3.0-pro",
              displayName: "Gemini 3.0 Pro",
              supportedGenerationMethods: ["generateContent"],
              inputTokenLimit: 2000000,
              outputTokenLimit: 65536,
            },
            {
              name: "models/veo-3.0-generate-001",
              displayName: "Veo 3",
              supportedGenerationMethods: ["predictLongRunning"],
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const catalog = await fetchPaginatedGeminiModels("AIzaSyUnitPaginationKey1234", mockFetch);
    expect(catalog.ok).toBe(true);
    if (catalog.ok) {
      expect(catalog.pagesFetched).toBe(2);
      expect(catalog.totalRawModels).toBe(4);
      expect(catalog.models.map((m) => m.id)).toEqual(["gemini-3.0-flash", "gemini-3.0-pro"]);
      expect(catalog.models[0].displayName).toBe("Gemini 3.0 Flash");
      expect(catalog.models[0].name).toBe("models/gemini-3.0-flash");
    }
    expect(seenApiKeyHeader).toBe("AIzaSyUnitPaginationKey1234");
    expect(seenUrls).toHaveLength(2);
    expect(seenUrls[1]).toContain("pageToken=tok-page-2");

    // 4. Filtro deduplica y descarta modelos sin generateContent o con límite de salida diminuto
    const filtered = filterCompatibleAssistantModels([
      {
        name: "models/gemini-2.5-flash",
        displayName: "Gemini 2.5 Flash",
        supportedGenerationMethods: ["generateContent"],
        outputTokenLimit: 8192,
      },
      {
        name: "models/gemini-2.5-flash",
        displayName: "Duplicado",
        supportedGenerationMethods: ["generateContent"],
        outputTokenLimit: 8192,
      },
      {
        name: "models/gemini-2.5-tiny-stub",
        displayName: "Stub",
        supportedGenerationMethods: ["generateContent"],
        outputTokenLimit: 64,
      },
      {
        name: "models/gemini-2.5-count-only",
        displayName: "Solo conteo",
        supportedGenerationMethods: ["countTokens"],
      },
    ]);
    expect(filtered.map((m) => m.id)).toEqual(["gemini-2.5-flash"]);
  });

  test("TC-HU18-05: Conmutación a modo real condicionada a clave personal, modelo, política de empresa y advertencia", async ({
    page,
  }) => {
    const ts = Date.now();
    const { company, email, pass } = await createAITestUser({
      ts,
      suffix: "05",
      aiRealModeAllowed: false,
    });
    const fakeKey = `AIzaSyPolicyModeTestKey${ts}5555`;

    await loginAs(page, email, pass);

    // 1. Sin clave -> rechaza modo real (400)
    const noKeyRes = await page.request.put("/api/v1/account/ai", {
      data: { mode: "REAL", costWarningAccepted: true },
    });
    expect(noKeyRes.status()).toBe(400);

    // 2. Guardar clave y modelo, pero política de empresa = false -> rechaza modo real (403)
    expect(
      (
        await page.request.put("/api/v1/account/ai", {
          data: { model: "gemini-2.5-flash", apiKey: fakeKey },
        })
      ).status()
    ).toBe(200);

    const blockedByPolicy = await page.request.put("/api/v1/account/ai", {
      data: { mode: "REAL", costWarningAccepted: true },
    });
    expect(blockedByPolicy.status()).toBe(403);

    await page.goto("/app/cuenta/ia");
    await expect(page.getByTestId("ai-settings-mode-toggle")).toBeDisabled();
    await expect(page.getByTestId("ai-settings-mode-disabled-reason")).toBeVisible();

    // 3. Habilitar política de empresa -> sin costWarningAccepted rechaza (400); desde UI muestra advertencia y activa
    await prisma.company.update({
      where: { id: company.id },
      data: { aiRealModeAllowed: true },
    });

    const missingWarning = await page.request.put("/api/v1/account/ai", {
      data: { mode: "REAL" },
    });
    expect(missingWarning.status()).toBe(400);

    await page.reload();
    await expect(page.getByTestId("ai-settings-cost-warning")).toBeVisible();
    await expect(page.getByTestId("ai-settings-mode-toggle")).toBeEnabled();

    await page.getByTestId("ai-settings-mode-toggle").click();
    await expect(page.getByTestId("ai-settings-mode-confirm-btn")).toBeVisible();
    await page.getByTestId("ai-settings-mode-confirm-btn").click();

    await expect(page.getByTestId("ai-settings-mode-value")).toHaveText("Real", {
      timeout: 15000,
    });
  });

  test("TC-HU18-06: Verificación definitiva en test (0 llamadas), errores diferenciados y prohibición de sustitución automática", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { user, email, pass } = await createAITestUser({
      ts,
      suffix: "06",
      aiRealModeAllowed: true,
    });
    const fakeKey = `AIzaSyVerifySimTestKey${ts}6666`;

    await loginAs(page, email, pass);
    // Guardar un modelo que NO aparece en el catálogo simulado para verificar que jamás se sustituye automáticamente
    const customModel = "gemini-2.5-custom-unlisted";
    expect(
      (
        await page.request.put("/api/v1/account/ai", {
          data: { model: customModel, apiKey: fakeKey },
        })
      ).status()
    ).toBe(200);

    await request.get("/api/test-diagnostic?action=reset");

    // 1. Verificar diferenciación de los 4 errores en /api/v1/account/ai/verify y no sustitución del modelo
    const scenarios = [
      { testScenario: "INVALID_KEY", expectedStatus: "INVALID_KEY" },
      { testScenario: "MODEL_UNAVAILABLE", expectedStatus: "MODEL_UNAVAILABLE" },
      { testScenario: "NO_QUOTA", expectedStatus: "NO_QUOTA" },
      { testScenario: "NETWORK_ERROR", expectedStatus: "NETWORK_ERROR" },
    ] as const;

    for (const sc of scenarios) {
      const res = await page.request.post("/api/v1/account/ai/verify", {
        data: { confirmWarning: true, testScenario: sc.testScenario },
      });
      expect(res.status()).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(false);
      expect(body.simulated).toBe(true);
      expect(body.status).toBe(sc.expectedStatus);
      expect(body.errorTitle).toBeTruthy();
      expect(body.verifiedModel).toBe(customModel);
      // Nunca se sustituye automáticamente el modelo del usuario
      expect(body.settings.model).toBe(customModel);
    }

    // 2. Comprobar que en UI aparece el aviso si el modelo guardado no está en el catálogo devuelto (sin sustituirlo)
    await page.goto("/app/cuenta/ia");
    await expect(page.getByTestId("ai-settings-selected-model-id")).toHaveText(customModel);
    await page.getByTestId("ai-settings-fetch-models-btn").click();
    await expect(page.getByTestId("ai-settings-model-list")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("ai-settings-model-not-in-catalog-notice")).toBeVisible();
    await expect(page.getByTestId("ai-settings-selected-model-id")).toHaveText(customModel);

    // 3. Verificación simulada exitosa desde UI
    await expect(page.getByTestId("ai-settings-test-env-notice")).toBeVisible();
    await page.getByTestId("ai-settings-verify-btn").click();
    await expect(page.getByTestId("ai-settings-verify-confirm-btn")).toBeVisible();
    await page.getByTestId("ai-settings-verify-confirm-btn").click();

    await expect(page.getByTestId("ai-settings-verify-result")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("ai-settings-verify-result")).toContainText(
      "Modo simulado forzado por el entorno de pruebas"
    );

    const finalRow = await prisma.userAISettings.findUnique({ where: { userId: user.id } });
    expect(finalRow?.model).toBe(customModel);

    // 4. Confirmar errores diferenciados en /api/v1/account/ai/models también sin red externa
    for (const sc of ["INVALID_KEY", "NO_QUOTA", "NETWORK_ERROR"] as const) {
      const catErr = await page.request.post("/api/v1/account/ai/models", {
        data: { testScenario: sc },
      });
      const catJson = await catErr.json();
      expect(catJson.ok).toBe(false);
      expect(catJson.simulated).toBe(true);
      expect(catJson.errorCategory).toBe(sc);
    }

    // 5. Confirmar estrictamente 0 llamadas salientes a generativelanguage.googleapis.com
    const diagRes = await request.get("/api/test-diagnostic");
    const diagJson = await diagRes.json();
    const geminiCalls = (diagJson.log || []).filter((entry: { url?: string }) =>
      String(entry.url || "").includes("googleapis.com")
    );
    expect(geminiCalls).toHaveLength(0);
  });

  test("TC-HU18-07: Sustitución y eliminación de API Key personal con retorno automático a modo Simulado", async ({
    page,
  }) => {
    const ts = Date.now();
    const { user, email, pass } = await createAITestUser({
      ts,
      suffix: "07",
      aiRealModeAllowed: true,
    });
    const firstKey = `AIzaSyFirstReplaceKey${ts}1111`;
    const secondKey = `AIzaSySecondReplaceKey${ts}2222`;

    await loginAs(page, email, pass);
    expect(
      (
        await page.request.put("/api/v1/account/ai", {
          data: {
            model: "gemini-2.5-flash",
            apiKey: firstKey,
            mode: "REAL",
            costWarningAccepted: true,
          },
        })
      ).status()
    ).toBe(200);

    const beforeRow = await prisma.userAISettings.findUnique({ where: { userId: user.id } });
    expect(beforeRow?.mode).toBe("REAL");
    expect(beforeRow?.keyLast4).toBe("1111");

    await page.goto("/app/cuenta/ia");
    await expect(page.getByTestId("ai-settings-mode-value")).toHaveText("Real");
    await expect(page.getByTestId("ai-settings-key-last4")).toContainText("1111");

    // 1. Sustituir clave
    await page.getByTestId("ai-settings-replace-key-btn").click();
    await page.getByTestId("ai-settings-key-input").fill(secondKey);
    await page.getByTestId("ai-settings-save-btn").click();
    await expect(page.getByTestId("ai-settings-key-last4")).toContainText("2222", {
      timeout: 15000,
    });

    const replacedRow = await prisma.userAISettings.findUnique({ where: { userId: user.id } });
    expect(replacedRow?.encryptedKey).not.toBe(beforeRow?.encryptedKey);
    expect(replacedRow?.keyLast4).toBe("2222");

    // 2. Eliminar clave con confirmación -> borra cifrado y revierte a modo Simulado
    await page.getByTestId("ai-settings-delete-key-btn").click();
    await expect(page.getByTestId("ai-settings-delete-confirm-btn")).toBeVisible();
    await page.getByTestId("ai-settings-delete-confirm-btn").click();

    await expect(page.getByTestId("ai-settings-key-status")).toHaveText("No configurada", {
      timeout: 15000,
    });
    await expect(page.getByTestId("ai-settings-mode-value")).toHaveText("Simulado");

    const deletedRow = await prisma.userAISettings.findUnique({ where: { userId: user.id } });
    expect(deletedRow?.encryptedKey).toBeNull();
    expect(deletedRow?.iv).toBeNull();
    expect(deletedRow?.authTag).toBeNull();
    expect(deletedRow?.keyLast4).toBeNull();
    expect(deletedRow?.mode).toBe("SIMULATED");
  });

  test("TC-HU18-08: Aislamiento estricto de configuraciones de IA y consulta de modelos entre usuarios", async ({
    browser,
  }) => {
    const ts = Date.now();
    const userA = await createAITestUser({ ts, suffix: "08A", aiRealModeAllowed: true });
    const userB = await createAITestUser({ ts, suffix: "08B", aiRealModeAllowed: true });

    const ctxA = await browser.newContext();
    const pageA = await ctxA.newPage();
    await loginAs(pageA, userA.email, userA.pass);

    const keyA = `AIzaSyUserAPrivateKey${ts}AAAA`;
    expect(
      (
        await pageA.request.put("/api/v1/account/ai", {
          data: { model: "gemini-2.5-pro", apiKey: keyA },
        })
      ).status()
    ).toBe(200);

    const rowABefore = await prisma.userAISettings.findUnique({ where: { userId: userA.user.id } });

    // Usuario B intenta leer, consultar catálogo sin clave propia, sobrescribir y borrar enviando el userId de Usuario A
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    await loginAs(pageB, userB.email, userB.pass);

    const getAsB = await pageB.request.get(`/api/v1/account/ai?userId=${userA.user.id}`);
    expect(getAsB.status()).toBe(200);
    const getBJson = await getAsB.json();
    expect(getBJson.settings.hasApiKey).toBe(false);
    expect(getBJson.settings.keyLast4).toBeNull();

    // Usuario B no puede consultar modelos usando la clave de Usuario A
    const modelsAsB = await pageB.request.post(`/api/v1/account/ai/models?userId=${userA.user.id}`, {
      data: { userId: userA.user.id },
    });
    expect(modelsAsB.status()).toBe(400);

    const putAsB = await pageB.request.put("/api/v1/account/ai", {
      data: {
        userId: userA.user.id,
        model: "gemini-flash-latest",
        apiKey: `AIzaSyUserBKey${ts}BBBB`,
      },
    });
    expect(putAsB.status()).toBe(200);

    const delAsB = await pageB.request.delete(`/api/v1/account/ai/key?userId=${userA.user.id}`);
    expect(delAsB.status()).toBe(200);

    // Confirmar que la configuración de Usuario A no sufrió ningún cambio
    const rowAAfter = await prisma.userAISettings.findUnique({ where: { userId: userA.user.id } });
    expect(rowAAfter?.model).toBe("gemini-2.5-pro");
    expect(rowAAfter?.keyLast4).toBe("AAAA");
    expect(rowAAfter?.encryptedKey).toBe(rowABefore?.encryptedKey);

    await ctxA.close();
    await ctxB.close();
  });

  test("TC-HU18-09: Redacción automática de patrones de claves en logs del servidor y registros de auditoría", async ({
    page,
    request,
  }) => {
    const ts = Date.now();
    const { company, email, pass } = await createAITestUser({
      ts,
      suffix: "09",
      aiRealModeAllowed: true,
    });
    const secretPattern = `AIzaSyLogRedactionCheck${ts}7777`;

    await request.get("/api/test-diagnostic?action=reset-logs");
    await loginAs(page, email, pass);

    // 1. Provocar error de modelo inválido enviando la clave en el payload
    const badModel = await page.request.put("/api/v1/account/ai", {
      data: { model: "modelo-invalido-log-test", apiKey: secretPattern },
    });
    expect(badModel.status()).toBe(400);

    // 2. Consultar modelos enviando la clave en el cuerpo (y provocar escenario de error)
    await page.request.post("/api/v1/account/ai/models", {
      data: { apiKey: secretPattern, testScenario: "INVALID_KEY" },
    });

    // 3. Guardar clave válida
    const goodSave = await page.request.put("/api/v1/account/ai", {
      data: { model: "gemini-2.5-flash", apiKey: secretPattern },
    });
    expect(goodSave.status()).toBe(200);

    // 4. Inspeccionar logs del servidor en memoria y AuditLog en BD
    const logsRes = await request.get("/api/test-diagnostic?action=logs");
    expect(logsRes.status()).toBe(200);
    const logsText = await logsRes.text();
    expect(logsText).not.toContain(secretPattern);
    expect(logsText).not.toContain("AIzaSyLogRedactionCheck");

    const audits = await prisma.auditLog.findMany({ where: { companyId: company.id } });
    expect(JSON.stringify(audits)).not.toContain(secretPattern);

    // 5. Verificación directa de las funciones de redacción del logger
    expect(redactString(`Fallo con clave ${secretPattern} y sk_test_1234567890`)).not.toContain(
      secretPattern
    );
    expect(redactString(`Fallo con clave ${secretPattern}`)).toContain("[REDACTED_GEMINI_KEY]");
    const redactedObj = redactValue({
      apiKey: secretPattern,
      password: "mi-password",
      authorization: "Bearer secreto123456",
      nested: { detail: `Error usando ${secretPattern}` },
    }) as Record<string, unknown>;
    expect(redactedObj.apiKey).toBe("[REDACTED]");
    expect(redactedObj.password).toBe("[REDACTED]");
    expect(redactedObj.authorization).toBe("[REDACTED]");
    expect(JSON.stringify(redactedObj)).not.toContain(secretPattern);
  });

  test("TC-HU18-10: Pruebas unitarias de cifrado AES-256-GCM, rotación y clasificación de errores Gemini", async () => {
    const keyV1 = randomBytes(32).toString("base64");
    const keyV2 = randomBytes(32).toString("base64");
    const sampleSecret = "AIzaSyUnitTestCryptoAES256GCM9999";

    // 1. Cifrado y descifrado exacto + versión de clave
    const enc1 = encryptSecret(sampleSecret, { masterKeyBase64: keyV1, keyVersion: "v1" });
    expect(enc1.keyVersion).toBe("v1");
    expect(enc1.encryptedKey).not.toContain(sampleSecret);
    expect(decryptSecret(enc1, { masterKeyBase64: keyV1 })).toBe(sampleSecret);

    // 2. Dos cifrados de la misma clave producen IV y texto cifrado distintos
    const enc2 = encryptSecret(sampleSecret, { masterKeyBase64: keyV1, keyVersion: "v1" });
    expect(enc2.iv).not.toBe(enc1.iv);
    expect(enc2.encryptedKey).not.toBe(enc1.encryptedKey);

    // 3. Manipulación del authTag -> falla autenticación GCM
    const badAuthTagBuf = Buffer.from(enc1.authTag, "base64");
    badAuthTagBuf[0] ^= 0xff;
    expect(() =>
      decryptSecret(
        { ...enc1, authTag: badAuthTagBuf.toString("base64") },
        { masterKeyBase64: keyV1 }
      )
    ).toThrow(/Fallo de autenticación criptográfica/);

    // 4. Manipulación del texto cifrado -> falla autenticación GCM
    const badCipherBuf = Buffer.from(enc1.encryptedKey, "base64");
    badCipherBuf[0] ^= 0x01;
    expect(() =>
      decryptSecret(
        { ...enc1, encryptedKey: badCipherBuf.toString("base64") },
        { masterKeyBase64: keyV1 }
      )
    ).toThrow(/Fallo de autenticación criptográfica/);

    // 5. Manipulación de keyVersion (AAD) -> falla autenticación GCM
    expect(() =>
      decryptSecret({ ...enc1, keyVersion: "v2" }, { masterKeyBase64: keyV1 })
    ).toThrow(/Fallo de autenticación criptográfica/);

    // 6. Clave maestra distinta -> falla autenticación
    expect(() => decryptSecret(enc1, { masterKeyBase64: keyV2 })).toThrow(
      /Fallo de autenticación criptográfica/
    );

    // 7. Rotación de clave maestra v1 -> v2
    const plainFromV1 = decryptSecret(enc1, { masterKeyBase64: keyV1 });
    const rotatedV2 = encryptSecret(plainFromV1, { masterKeyBase64: keyV2, keyVersion: "v2" });
    expect(rotatedV2.keyVersion).toBe("v2");
    expect(decryptSecret(rotatedV2, { masterKeyBase64: keyV2 })).toBe(sampleSecret);
    expect(() => decryptSecret(rotatedV2, { masterKeyBase64: keyV1 })).toThrow(
      /Fallo de autenticación criptográfica/
    );

    // 8. Clasificación unitaria de errores Gemini (credenciales, modelo no disponible, cuota, conexión)
    expect(
      classifyGeminiApiError({
        status: 400,
        body: {
          error: {
            status: "INVALID_ARGUMENT",
            message: "API key not valid. Please pass a valid API key.",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
        operation: "verify_connection",
        modelId: "gemini-2.5-flash",
      }).category
    ).toBe("INVALID_KEY");

    expect(
      classifyGeminiApiError({
        status: 404,
        body: { error: { status: "NOT_FOUND", message: "models/gemini-2.5-flash is not found" } },
        operation: "verify_connection",
        modelId: "gemini-2.5-flash",
      }).category
    ).toBe("MODEL_UNAVAILABLE");

    expect(
      classifyGeminiApiError({
        status: 429,
        body: { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded limit: 0" } },
        operation: "verify_connection",
        modelId: "gemini-2.5-flash",
      }).category
    ).toBe("NO_QUOTA");

    expect(
      classifyGeminiApiError({
        status: 503,
        body: { error: { status: "UNAVAILABLE", message: "Service unavailable" } },
        operation: "verify_connection",
        modelId: "gemini-2.5-flash",
      }).category
    ).toBe("NETWORK_ERROR");

    expect(
      classifyGeminiApiError({
        error: new DOMException("The operation was aborted.", "AbortError"),
        operation: "list_models",
      }).category
    ).toBe("NETWORK_ERROR");
  });
});
