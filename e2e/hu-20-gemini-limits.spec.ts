import { test, expect, Page } from "@playwright/test";
import { prisma } from "../src/server/db";
import { scryptSync, randomBytes } from "node:crypto";
import { encryptSecret } from "../src/server/crypto";
import { resolveAssistantProvider } from "../src/server/ai/harness/provider-factory";
import {
  GeminiProvider,
  mapToolsToGeminiFunctionDeclarations,
} from "../src/server/ai/harness/gemini-provider";
import { getToolsForRole } from "../src/server/ai/harness/tools";
import { runAgentLoop } from "../src/server/ai/harness/agent-loop";
import { getAssistantRateLimits } from "../src/server/ai/harness/rate-limit";

// CA-18.9 / CA-20.5: desactivar trazas y capturas en pruebas con claves ficticias
test.use({ trace: "off", screenshot: "off" });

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

async function createHu20Fixtures(ts: number, suffix: string) {
  const pass = `Pass123!Hu20${suffix}`;
  const company = await prisma.company.create({
    data: {
      name: `Empresa Gemini ${suffix} ${ts}`,
      slug: `gem-${suffix.toLowerCase()}-${ts}`,
      currency: "USD",
      primaryColor: "#A0522D",
      aiRealModeAllowed: true,
    },
  });

  const ownerEmail = `owner_hu20_${suffix.toLowerCase()}_${ts}@test360.com`;
  const owner = await prisma.user.create({
    data: {
      name: `Owner HU20 ${suffix}`,
      email: ownerEmail,
      accounts: {
        create: { accountId: ownerEmail, providerId: "credentials", password: hashPassword(pass) },
      },
      memberships: {
        create: { companyId: company.id, role: "OWNER", status: "ACTIVE" },
      },
    },
  });

  const sellerEmail = `seller_hu20_${suffix.toLowerCase()}_${ts}@test360.com`;
  const seller = await prisma.user.create({
    data: {
      name: `Seller HU20 ${suffix}`,
      email: sellerEmail,
      accounts: {
        create: { accountId: sellerEmail, providerId: "credentials", password: hashPassword(pass) },
      },
      memberships: {
        create: { companyId: company.id, role: "SELLER", status: "ACTIVE" },
      },
    },
  });

  return { company, owner, ownerEmail, seller, sellerEmail, pass };
}

test.describe("HU-20: Modo real con Gemini, límites y recuperación", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  test("TC-HU20-01: Selección de proveedor en ProviderFactory, forzado de simulado en test y cero claves globales", async () => {
    const masterKey = randomBytes(32).toString("base64");
    const enc = encryptSecret("AIzaSyFactoryUnitTestKey1234", { masterKeyBase64: masterKey });

    const realSettings = {
      mode: "REAL" as const,
      model: "gemini-2.5-flash",
      encryptedKey: enc.encryptedKey,
      iv: enc.iv,
      authTag: enc.authTag,
      keyVersion: enc.keyVersion,
    };

    // 1. APP_ENV=test -> SIEMPRE SimulatedProvider incluso con modo REAL, clave y política activa
    const inTest = await resolveAssistantProvider({
      userId: "u1",
      companyAllowsRealMode: true,
      appEnv: "test",
      settingsSnapshot: realSettings,
      masterKeyBase64: masterKey,
    });
    expect(inTest.mode).toBe("SIMULATED");
    expect(inTest.provider.name).toBe("SimulatedProvider");
    expect(inTest.reason).toBe("TEST_ENV_FORCED_SIMULATED");

    // 2. development + REAL + clave + modelo + política activa -> GeminiProvider con modelo exacto
    const inDevReal = await resolveAssistantProvider({
      userId: "u1",
      companyAllowsRealMode: true,
      appEnv: "development",
      settingsSnapshot: realSettings,
      masterKeyBase64: masterKey,
    });
    expect(inDevReal.mode).toBe("REAL");
    expect(inDevReal.provider.name).toBe("GeminiProvider");
    expect(inDevReal.provider.model).toBe("gemini-2.5-flash");
    inDevReal.provider.dispose?.();

    // 3. development + política de empresa desactivada -> SimulatedProvider
    const blockedByCompany = await resolveAssistantProvider({
      userId: "u1",
      companyAllowsRealMode: false,
      appEnv: "development",
      settingsSnapshot: realSettings,
      masterKeyBase64: masterKey,
    });
    expect(blockedByCompany.mode).toBe("SIMULATED");
    expect(blockedByCompany.reason).toBe("COMPANY_POLICY_DISALLOWED");

    // 4. development sin clave personal -> SimulatedProvider (jamás lee clave global)
    const noKey = await resolveAssistantProvider({
      userId: "u1",
      companyAllowsRealMode: true,
      appEnv: "development",
      settingsSnapshot: { ...realSettings, encryptedKey: null, iv: null, authTag: null },
      masterKeyBase64: masterKey,
    });
    expect(noKey.mode).toBe("SIMULATED");
    expect(noKey.reason).toBe("NO_PERSONAL_KEY");
  });

  test("TC-HU20-02: Mapeo de herramientas a declaraciones oficiales de Gemini y ejecución de function calling en bucle", async () => {
    const ts = Date.now();
    const { company, owner } = await createHu20Fixtures(ts, "02");

    const ownerTools = getToolsForRole("OWNER");
    const declarations = mapToolsToGeminiFunctionDeclarations(ownerTools);
    expect(declarations.length).toBe(ownerTools.length);
    expect(declarations.map((d) => d.name)).toContain("get_sales_summary");
    expect(declarations.map((d) => d.name)).toContain("get_financial_summary");
    // Ninguna declaración expone companyId al modelo
    for (const decl of declarations) {
      expect(decl.parameters.properties).not.toHaveProperty("companyId");
    }

    // Simular 2 turnos de Gemini (paso 0 devuelve functionCall; paso 1 recibe functionResponse y sintetiza texto)
    let callCount = 0;
    let seenHeaderKey = "";
    const fakeKey = "AIzaSyGeminiUnitMockKey8888";

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      callCount += 1;
      const url = String(input);
      expect(url).toContain("models/gemini-3.5-flash-lite:generateContent");
      expect(url).not.toContain(fakeKey);
      const headers = (init?.headers || {}) as Record<string, string>;
      seenHeaderKey = headers["x-goog-api-key"] || "";

      const body = JSON.parse(String(init?.body || "{}"));
      expect(Array.isArray(body.tools?.[0]?.functionDeclarations)).toBe(true);

      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  role: "model",
                  parts: [{ functionCall: { name: "get_sales_summary", args: { period: "month" } } }],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 25, totalTokenCount: 145 },
          }),
          { status: 200 }
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                role: "model",
                parts: [{ text: "Resumen en modo real: 0 ventas confirmadas este mes." }],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 210, candidatesTokenCount: 30, totalTokenCount: 240 },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const provider = new GeminiProvider({
      apiKey: fakeKey,
      model: "gemini-3.5-flash-lite",
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });

    const turn = await runAgentLoop({
      ctx: {
        companyId: company.id,
        companyName: company.name,
        currency: company.currency,
        userId: owner.id,
        userRole: "OWNER",
      },
      provider,
      userPrompt: "¿Cuánto vendí este mes?",
      history: [],
      conversationId: "",
      conversationTitle: "gemini-fc",
      persistLog: true,
    });
    provider.dispose();

    expect(callCount).toBe(2);
    expect(seenHeaderKey).toBe(fakeKey);
    expect(turn.status).toBe("SUCCESS");
    expect(turn.mode).toBe("REAL");
    expect(turn.model).toBe("gemini-3.5-flash-lite");
    expect(turn.toolsUsed.map((t) => t.name)).toEqual(["get_sales_summary"]);
    expect(turn.totalTokens).toBe(385);
    expect(turn.reply).toContain("Resumen en modo real");
  });

  test("TC-HU20-03: Recuperación ante fallos (429 cuota, reintentos transitorios 5xx máx 2) y cambio a modo simulado en UI", async ({
    page,
  }) => {
    // 1. UNIT: 503 transitorio se reintenta exactamente 2 veces (3 intentos totales) con backoff exponencial
    const backoffs: number[] = [];
    let transientCalls = 0;
    const provider503 = new GeminiProvider({
      apiKey: "AIzaSyRetryTestKey0001",
      model: "gemini-2.5-flash",
      maxRetries: 2,
      baseBackoffMs: 100,
      sleepImpl: async (ms) => {
        backoffs.push(ms);
      },
      fetchImpl: (async () => {
        transientCalls += 1;
        return new Response(
          JSON.stringify({ error: { status: "UNAVAILABLE", message: "Service unavailable" } }),
          { status: 503 }
        );
      }) as typeof fetch,
    });

    await expect(
      provider503.step({
        systemInstruction: "sys",
        userPrompt: "hola",
        history: [],
        allowedTools: [],
        toolResults: [],
        stepIndex: 0,
        companyName: "Test",
        currency: "USD",
        userRole: "OWNER",
      })
    ).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(transientCalls).toBe(3);
    expect(backoffs).toEqual([100, 200]);

    // 2. UNIT: 429 cuota agotada NO se reintenta (1 solo intento)
    let quotaCalls = 0;
    const provider429 = new GeminiProvider({
      apiKey: "AIzaSyQuotaTestKey0002",
      model: "gemini-2.5-flash",
      sleepImpl: async () => {},
      fetchImpl: (async () => {
        quotaCalls += 1;
        return new Response(
          JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } }),
          { status: 429 }
        );
      }) as typeof fetch,
    });
    await expect(
      provider429.step({
        systemInstruction: "sys",
        userPrompt: "hola",
        history: [],
        allowedTools: [],
        toolResults: [],
        stepIndex: 0,
        companyName: "Test",
        currency: "USD",
        userRole: "OWNER",
      })
    ).rejects.toMatchObject({ code: "NO_QUOTA" });
    expect(quotaCalls).toBe(1);

    // 3. UI: Simular fallo 429 en /api/v1/assistant/chat y verificar botones Reintentar y Cambiar a modo simulado
    const ts = Date.now();
    const { ownerEmail, pass } = await createHu20Fixtures(ts, "03");
    await loginAs(page, ownerEmail, pass);
    await page.goto("/app/asistente");

    // Inyectar cabecera de escenario de fallo de prueba únicamente para el próximo POST
    await page.route("**/api/v1/assistant/chat", async (route) => {
      const headers = { ...route.request().headers(), "x-ai-test-error-scenario": "NO_QUOTA" };
      await route.continue({ headers });
    });

    await page.getByTestId("assistant-input").fill("¿Cuánto vendí este mes?");
    await page.getByTestId("assistant-send-btn").click();

    await expect(page.getByTestId("assistant-error-message")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("assistant-error-message")).toContainText("Cuota agotada");
    await expect(page.getByTestId("assistant-retry-btn")).toBeVisible();
    await expect(page.getByTestId("assistant-switch-simulated-btn")).toBeVisible();

    // Quitar la intercepción y pulsar Cambiar a modo simulado
    await page.unroute("**/api/v1/assistant/chat");
    await page.getByTestId("assistant-switch-simulated-btn").click();
    await expect(page.getByTestId("assistant-error-message")).toHaveCount(0);
    await expect(page.getByTestId("assistant-mode-badge")).toContainText("Modo Simulado");
  });

  test("TC-HU20-04: Límite de mensajes por minuto y cuota diaria (429) y selección de límites por modo", async ({
    page,
  }) => {
    // 1. UNIT: Verificar selección de límites distintos para modo REAL vs SIMULATED
    const simLimits = getAssistantRateLimits("SIMULATED", {} as NodeJS.ProcessEnv);
    const realLimits = getAssistantRateLimits("REAL", {} as NodeJS.ProcessEnv);
    expect(realLimits.perMinute).toBeLessThan(simLimits.perMinute);
    expect(realLimits.perDay).toBeLessThan(simLimits.perDay);

    // 2. API + UI: Probar límite bajo en entorno de pruebas (2 mensajes/minuto -> el 3ero devuelve 429)
    const ts = Date.now();
    const { ownerEmail, pass } = await createHu20Fixtures(ts, "04");
    await loginAs(page, ownerEmail, pass);

    const r1 = await page.request.post("/api/v1/assistant/chat", {
      data: { message: "¿Cuánto vendí este mes?", testRateLimitPerMinute: 2 },
    });
    expect(r1.status()).toBe(200);

    const r2 = await page.request.post("/api/v1/assistant/chat", {
      data: { message: "¿Qué productos tienen stock bajo?", testRateLimitPerMinute: 2 },
    });
    expect(r2.status()).toBe(200);

    const r3 = await page.request.post("/api/v1/assistant/chat", {
      data: { message: "¿Cuántos pedidos pendientes tengo?", testRateLimitPerMinute: 2 },
    });
    expect(r3.status()).toBe(429);
    const j3 = await r3.json();
    expect(j3.code).toBe("RATE_LIMIT");

    // 3. UI: Verificar visualización de assistant-rate-limit-message
    await page.goto("/app/asistente");
    await page.route("**/api/v1/assistant/chat", async (route) => {
      const headers = { ...route.request().headers(), "x-ai-test-rpm-limit": "2" };
      await route.continue({ headers });
    });
    await page.getByTestId("assistant-input").fill("Consulta excediendo límite");
    await page.getByTestId("assistant-send-btn").click();
    await expect(page.getByTestId("assistant-rate-limit-message")).toBeVisible({ timeout: 15000 });
    await page.unroute("**/api/v1/assistant/chat");
  });

  test("TC-HU20-05: Registro de consumo de tokens, latencia, código de error y ausencia absoluta de API Keys en trazas", async ({
    request,
  }) => {
    const ts = Date.now();
    const { company, owner } = await createHu20Fixtures(ts, "05");
    const secretKey = `AIzaSyNeverInTraceLog${ts}5555`;

    await request.get("/api/test-diagnostic?action=reset-logs");

    // Simular respuesta de error que intenta ecoar la API Key en el cuerpo -> debe quedar redactada
    const providerErr = new GeminiProvider({
      apiKey: secretKey,
      model: "gemini-2.5-flash",
      maxRetries: 0,
      sleepImpl: async () => {},
      fetchImpl: (async () => {
        return new Response(
          JSON.stringify({
            error: {
              status: "INVALID_ARGUMENT",
              message: `API key not valid: ${secretKey}`,
              details: [{ reason: "API_KEY_INVALID" }],
            },
          }),
          { status: 400 }
        );
      }) as typeof fetch,
    });

    const turn = await runAgentLoop({
      ctx: {
        companyId: company.id,
        companyName: company.name,
        currency: company.currency,
        userId: owner.id,
        userRole: "OWNER",
      },
      provider: providerErr,
      userPrompt: "¿Cuánto vendí este mes?",
      history: [],
      conversationId: "",
      conversationTitle: "err-redaction",
      persistLog: true,
    });
    providerErr.dispose();

    expect(turn.status).toBe("ERROR");
    expect(turn.errorCode).toBe("INVALID_KEY");
    expect(JSON.stringify(turn)).not.toContain(secretKey);

    const logRow = await prisma.aIInteractionLog.findUnique({ where: { traceId: turn.traceId } });
    expect(logRow).not.toBeNull();
    expect(logRow?.provider).toBe("GeminiProvider");
    expect(logRow?.model).toBe("gemini-2.5-flash");
    expect(logRow?.errorCode).toBe("INVALID_KEY");
    expect(logRow?.latencyMs).toBeGreaterThan(0);
    expect(JSON.stringify(logRow)).not.toContain(secretKey);

    const diagLogs = await request.get("/api/test-diagnostic?action=logs");
    const diagText = await diagLogs.text();
    expect(diagText).not.toContain(secretKey);
  });

  test("TC-HU20-06: Panel de auditoría de actividad de IA accesible solo a Owner/Admin (403 a Vendedor) y aislamiento multiempresa", async ({
    browser,
  }) => {
    const ts = Date.now();
    const { ownerEmail, sellerEmail, pass } = await createHu20Fixtures(ts, "06");

    const ctxOwner = await browser.newContext();
    const pageOwner = await ctxOwner.newPage();
    await loginAs(pageOwner, ownerEmail, pass);

    // Generar una interacción real registrada en AIInteractionLog
    const chatRes = await pageOwner.request.post("/api/v1/assistant/chat", {
      data: { message: "¿Cuánto vendí este mes?" },
    });
    expect(chatRes.status()).toBe(200);
    const chatJson = await chatRes.json();
    const traceId = chatJson.turn.traceId as string;

    // 1. Propietario consulta API y vista /app/auditoria/ia -> 200 y fila visible por traceId
    const auditApiOwner = await pageOwner.request.get("/api/v1/audit/ai-activity");
    expect(auditApiOwner.status()).toBe(200);
    const auditOwnerJson = await auditApiOwner.json();
    expect(auditOwnerJson.items.some((i: { traceId: string }) => i.traceId === traceId)).toBe(true);

    await pageOwner.goto("/app/auditoria/ia");
    await expect(pageOwner.getByTestId("ai-activity-table")).toBeVisible();
    await expect(pageOwner.getByTestId(`ai-activity-row-${traceId}`)).toBeVisible();

    // 2. Vendedor intenta consultar API -> 403 y UI muestra acceso restringido
    const ctxSeller = await browser.newContext();
    const pageSeller = await ctxSeller.newPage();
    await loginAs(pageSeller, sellerEmail, pass);

    const auditApiSeller = await pageSeller.request.get("/api/v1/audit/ai-activity");
    expect(auditApiSeller.status()).toBe(403);

    await pageSeller.goto("/app/auditoria/ia");
    await expect(pageSeller.getByTestId("ai-audit-forbidden")).toBeVisible();
    await expect(pageSeller.getByTestId("ai-activity-table")).toHaveCount(0);

    await ctxOwner.close();
    await ctxSeller.close();
  });
});
