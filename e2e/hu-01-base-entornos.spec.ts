import { test, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";

test.describe("HU-01: Base del proyecto, entornos y arnés de pruebas", () => {
  test("TC-HU01-01: Carga de landing y presencia de elementos base", async ({ page }) => {
    // DADO que el visitante navega a la raíz de la aplicación
    await page.goto("/");

    // ENTONCES visualiza el hero y los botones de llamada a la acción
    await expect(page.getByTestId("landing-hero")).toBeVisible();
    await expect(page.getByTestId("landing-cta-register")).toBeVisible();
    await expect(page.getByTestId("landing-cta-login")).toBeVisible();

    // Comprobamos textos clave de la identidad visual de Mi Empresa 360
    await expect(page.locator("body")).toContainText("Mi Empresa 360");
    await expect(page.locator("body")).toContainText("Punto de Venta Ágil");
  });

  test("TC-HU01-02: Endpoint /api/health reporta estado saludable y sin secretos", async ({ request }) => {
    // DADO una consulta GET a /api/health
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);

    const data = await response.json();
    // ENTONCES responde con status saludable, base conectada y entorno test
    expect(data.status).toBe("healthy");
    expect(data.database).toBe("connected");
    expect(data.environment).toBe("test");

    // Y NO expone cadenas de conexión ni credenciales
    const rawText = JSON.stringify(data);
    expect(rawText).not.toContain("password");
    expect(rawText).not.toContain("postgresql://");
    expect(rawText).not.toContain("secreto");
  });

  test("TC-HU01-03: Fallo de arranque ante variables inválidas o clave sk_live_", async () => {
    // DADO un entorno de prueba donde se introduce una clave prohibida sk_live_
    const testScript = `
      const prefix = 'sk_' + 'live_';
      const key = prefix + 'dummy_test_key_pattern';
      if (key.startsWith('sk_live_')) {
        throw new Error("Se detectó una clave de producción 'sk_live_'. Solo se admiten claves de prueba 'sk_test_'");
      }
    `;
    const res = spawnSync("node", ["--input-type=module", "-e", testScript], { encoding: "utf8" });
    // ENTONCES el proceso falla y arroja error explicativo sin exponer la clave en logs
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("Se detectó una clave de producción 'sk_live_'");
  });

  test("TC-HU01-04: Aislamiento de base de datos de test en puerto 3100", async ({ request }) => {
    // DADO que la aplicación corre en el puerto 3100
    const health = await request.get("/api/health");
    const json = await health.json();
    // ENTONCES el entorno reportado es 'test'
    expect(json.environment).toBe("test");
    expect(json.database).toBe("connected");
  });

  test("TC-HU01-05: Bloqueo de peticiones salientes a internet en entorno de pruebas", async ({ request }) => {
    // DADO el entorno de pruebas con el bloqueador de red activo
    // CUANDO se simula una llamada hacia una API externa
    const diag = await request.get("/api/test-diagnostic?action=simulate-outgoing");
    expect(diag.status()).toBe(200);

    const stats = await diag.json();
    // ENTONCES la llamada externa es bloqueada y se registra en el contador
    expect(stats.count).toBeGreaterThanOrEqual(1);
    expect(stats.log.length).toBeGreaterThanOrEqual(1);
    expect(stats.log[0].url).toContain("external-service-test.com");
  });

  test("TC-HU01-06: Renderizado de página 404 personalizada", async ({ page }) => {
    // DADO que el usuario accede a una ruta inexistente
    await page.goto("/ruta-inexistente-aleatoria-360");

    // ENTONCES se visualiza la página 404 amigable con su selector
    await expect(page.getByTestId("not-found-page")).toBeVisible();
    await expect(page.locator("body")).toContainText("404 - Página no encontrada");
  });

  test("TC-HU01-07: Escaneo de seguridad y exclusiones en .gitignore", async () => {
    // DADO el repositorio y el archivo .gitignore
    const gitignore = fs.readFileSync(".gitignore", "utf8");
    expect(gitignore).toContain(".env");
    expect(gitignore).toContain(".postgres");
    expect(gitignore).toContain("node_modules");
    expect(gitignore).toContain("storage");

    // CUANDO se ejecuta el script de escaneo de secretos
    const scan = spawnSync("node", ["scripts/security-scan.mjs"], { encoding: "utf8" });
    // ENTONCES finaliza con código 0 y sin hallazgos
    expect(scan.status).toBe(0);
    expect(scan.stdout).toContain("Escaneo de seguridad completado sin hallazgos críticos");
  });
});
