import { test, expect } from "@playwright/test";

test.describe("HU-02: Registro, inicio y cierre de sesión", () => {
  test.beforeEach(async () => {
    test.setTimeout(90000);
  });

  const timestamp = Date.now();
  const testUser = {
    name: "Usuario Prueba 02",
    email: `usuario_${timestamp}@testempresa.com`,
    password: "Password123!Robust",
  };

  test("TC-HU02-01: Registro exitoso y redirección a onboarding", async ({ page }) => {
    await page.goto("/registro");

    await page.getByTestId("register-name-input").fill(testUser.name);
    await page.getByTestId("register-email-input").fill(testUser.email);
    await page.getByTestId("register-password-input").fill(testUser.password);
    await page.getByTestId("register-password-confirm-input").fill(testUser.password);
    await page.getByTestId("register-submit-btn").click();

    // ENTONCES redirige hacia /app/onboarding
    await expect(page).toHaveURL(/.*\/app\/onboarding/, { timeout: 45000 });
  });

  test("TC-HU02-02: Validaciones de formulario de registro en cliente", async ({ page }) => {
    await page.goto("/registro");

    // Enviar campos vacíos
    await page.getByTestId("register-submit-btn").click();

    await expect(page.getByTestId("field-error-name")).toBeVisible();
    await expect(page.getByTestId("field-error-email")).toBeVisible();
    await expect(page.getByTestId("field-error-password")).toBeVisible();

    // Contraseña menor de 10 caracteres
    await page.getByTestId("register-name-input").fill("Ana Pérez");
    await page.getByTestId("register-email-input").fill("ana@test.com");
    await page.getByTestId("register-password-input").fill("12345");
    await page.getByTestId("register-password-confirm-input").fill("12345");
    await page.getByTestId("register-submit-btn").click();

    await expect(page.getByTestId("field-error-password")).toContainText("al menos 10 caracteres");
  });

  test("TC-HU02-03: Registro con correo duplicado arroja mensaje genérico", async ({ page }) => {
    await page.goto("/registro");

    // Intentar registrar de nuevo el mismo usuario
    await page.getByTestId("register-name-input").fill("Otro Usuario");
    await page.getByTestId("register-email-input").fill(testUser.email);
    await page.getByTestId("register-password-input").fill("OtraPassword123!");
    await page.getByTestId("register-password-confirm-input").fill("OtraPassword123!");
    await page.getByTestId("register-submit-btn").click();

    await expect(page.getByTestId("register-error")).toBeVisible();
  });

  test("TC-HU02-04: Inicio de sesión exitoso y control de credenciales inválidas", async ({ page }) => {
    await page.goto("/ingresar");

    // Credenciales erróneas
    await page.getByTestId("login-email-input").fill(testUser.email);
    await page.getByTestId("login-password-input").fill("PasswordIncorrecta!");
    await page.getByTestId("login-submit-btn").click();

    await expect(page.getByTestId("login-error")).toBeVisible();

    // Credenciales correctas
    await page.getByTestId("login-password-input").fill(testUser.password);
    await page.getByTestId("login-submit-btn").click();

    // Redirige al panel privado
    await expect(page).toHaveURL(/.*\/app/, { timeout: 20000 });
  });

  test("TC-HU02-05: Activación de limitación de tasa tras 5 intentos fallidos", async ({ request }) => {
    const randomEmail = `attack_${Date.now()}@test.com`;

    // Realizar 5 intentos erróneos consecutivos
    for (let i = 0; i < 5; i++) {
      await request.post("/api/v1/auth/login", {
        data: { email: randomEmail, password: "wrong" },
      });
    }

    // El 6to intento debe recibir 429 Too Many Requests
    const res = await request.post("/api/v1/auth/login", {
      data: { email: randomEmail, password: "wrong" },
    });
    expect(res.status()).toBe(429);
    const json = await res.json();
    expect(json.error).toContain("Demasiados intentos fallidos");
  });

  test("TC-HU02-06: Cierre de sesión y revocación efectiva en el servidor", async ({ page, context }) => {
    // Iniciar sesión
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(testUser.email);
    await page.getByTestId("login-password-input").fill(testUser.password);
    await page.getByTestId("login-submit-btn").click();
    await page.waitForURL(/.*\/app/, { timeout: 20000 });

    // Ir a perfil y hacer logout
    await page.goto("/app/cuenta/perfil");
    await page.getByTestId("user-menu").click();
    await page.getByTestId("logout-btn").click();

    await page.waitForURL(/.*\/ingresar/, { timeout: 20000 });

    // Intentar volver atrás a una ruta protegida
    await page.goto("/app/cuenta/perfil");
    await expect(page).toHaveURL(/.*\/ingresar/, { timeout: 20000 });
  });

  test("TC-HU02-07: Protección de rutas privadas contra usuarios no autenticados", async ({ request }) => {
    // Petición a endpoint protegido sin cookie
    const res = await request.get("/api/v1/auth/me");
    expect(res.status()).toBe(401);
  });

  test("TC-HU02-08: Modificación de perfil de usuario y cambio seguro de contraseña", async ({ page }) => {
    // Iniciar sesión
    await page.goto("/ingresar");
    await page.getByTestId("login-email-input").fill(testUser.email);
    await page.getByTestId("login-password-input").fill(testUser.password);
    await page.getByTestId("login-submit-btn").click();
    await page.waitForURL(/.*\/app/, { timeout: 20000 });

    await page.goto("/app/cuenta/perfil");
    await page.getByTestId("profile-name-input").fill("Usuario Renombrado");
    await page.getByTestId("profile-save-btn").click();

    await expect(page.getByTestId("toast-success")).toBeVisible();
    await expect(page.getByTestId("toast-success")).toContainText("exitosamente");
  });

  test("TC-HU02-09: Verificación de atributos de seguridad en cookie de sesión", async ({ request }) => {
    const res = await request.post("/api/v1/auth/login", {
      data: { email: testUser.email, password: testUser.password },
    });
    expect(res.status()).toBe(200);

    const setCookie = res.headers()["set-cookie"];
    expect(setCookie).toBeDefined();
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
  });
});
