import { defineConfig, devices } from "@playwright/test";
import dotenv from "dotenv";
import path from "node:path";

// Cargar variables de test explícitas
dotenv.config({ path: path.resolve(process.cwd(), ".env.test") });

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3100",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testDir: "./e2e",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "evals",
      testDir: "./evals",
      testMatch: /.*\.eval\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npx next dev -p 3100",
    url: "http://localhost:3100/api/health",
    reuseExistingServer: true,
    timeout: 120000,
    env: {
      ...process.env,
      APP_ENV: "test",
      PORT: "3100",
      DATABASE_URL: "postgresql://postgres@localhost:5432/mi_empresa_360_test?schema=public",
      STORAGE_DIR: "storage/test",
      BETTER_AUTH_SECRET: "secreto_pruebas_antigravity_curso_360_test_key",
      AI_KEYS_ENCRYPTION_KEY: "MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTI=",
    },
  },
});
