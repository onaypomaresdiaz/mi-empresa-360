import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const rootDir = process.cwd();
const dbManager = path.join(rootDir, "scripts", "db-manager.mjs");

// 1. Asegurar que PostgreSQL portable esté activo
console.log("🔍 Verificando estado de PostgreSQL 16...");
const dbStart = spawnSync("node", [dbManager, "start"], { stdio: "inherit" });
if (dbStart.status !== 0) {
  console.error("⚠️ Advertencia: No se pudo verificar o iniciar PostgreSQL portable automáticamente.");
}

// 2. Iniciar una única instancia del servidor Next.js accesible en localhost y red local (Wi-Fi / QR)
console.log("🚀 Iniciando servidor de desarrollo Next.js en http://0.0.0.0:3000 (localhost y red local)...");
const isWindows = process.platform === "win32";
const nextCmd = isWindows ? "npx.cmd" : "npx";
const nextProcess = spawn(nextCmd, ["next", "dev", "-H", "0.0.0.0", "-p", "3000"], {
  stdio: "inherit",
  shell: true,
});

nextProcess.on("exit", (code) => {
  process.exit(code ?? 0);
});
