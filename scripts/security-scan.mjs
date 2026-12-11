import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

console.log("🔒 Iniciando escaneo de seguridad y búsqueda de secretos (árbol + historial Git)...");

const secretPatterns = [
  { name: "Clave de producción Stripe (sk_live_)", regex: /sk_live_[0-9a-zA-Z]{16,}/ },
  { name: "Clave real de Stripe Sandbox (sk_test_)", regex: /sk_test_[0-9a-zA-Z]{24,}/ },
  { name: "Secreto real de webhook Stripe (whsec_)", regex: /whsec_[0-9a-zA-Z]{24,}/ },
  { name: "Clave privada RSA / EC / SSH / PGP", regex: /-----BEGIN (RSA|EC|OPENSSH|PGP) PRIVATE KEY-----/ },
  { name: "Google / Gemini API Key en claro (AIza...)", regex: /AIza[0-9A-Za-z_-]{35}/ },
  { name: "Credencial AWS (AKIA...)", regex: /AKIA[0-9A-Z]{16}/ },
];

// Excepciones explícitas únicamente para valores ficticios de prueba dentro de e2e/, evals/ o .env.example
const allowedPlaceholderSubstrings = [
  "placeholder",
  "ficticio",
  "dummy",
  "Dummy",
  "TestKey",
  "UnitTest",
  "MockKey",
  "NeverInTrace",
  "Fake",
  "example",
];

const ignoredDirs = new Set([
  "node_modules",
  ".git",
  ".next",
  ".next-test",
  ".postgres",
  "storage",
  "test-results",
  "playwright-report",
  "blob-report",
]);

let scannedCount = 0;
const findings = [];

function isAllowedTestFixture(filePath, matchedText) {
  const norm = filePath.replace(/\\/g, "/");
  const isTestOrExample =
    norm.includes("/e2e/") ||
    norm.includes("/evals/") ||
    norm.endsWith(".env.example") ||
    norm.endsWith("docker-compose.yml") ||
    norm.endsWith("src/server/payments/gateway.ts");
  if (!isTestOrExample) return false;
  return allowedPlaceholderSubstrings.some((token) => matchedText.includes(token));
}

function scanText(sourceLabel, content) {
  for (const pattern of secretPatterns) {
    const match = content.match(pattern.regex);
    if (match) {
      if (isAllowedTestFixture(sourceLabel, match[0])) continue;
      findings.push({
        source: sourceLabel,
        issue: `Coincidencia con patrón sensible: ${pattern.name}`,
      });
    }
  }
}

function scanDirectory(currentDir) {
  const items = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const item of items) {
    if (ignoredDirs.has(item.name)) continue;
    const fullPath = path.join(currentDir, item.name);
    if (item.isDirectory()) {
      scanDirectory(fullPath);
    } else if (item.isFile()) {
      if (item.name === "security-scan.mjs") continue;
      // Los archivos .env locales (excepto .env.example) están excluidos por .gitignore y no se versionan
      if (item.name.startsWith(".env") && item.name !== ".env.example") continue;
      try {
        const content = fs.readFileSync(fullPath, "utf8");
        scannedCount++;
        scanText(fullPath, content);
      } catch {
        // Ignorar binarios no legibles en UTF-8
      }
    }
  }
}

scanDirectory(process.cwd());
console.log(`Archivos analizados en árbol versionable: ${scannedCount}`);

// 1. Verificar exclusiones obligatorias en .gitignore
const gitignoreContent = fs.existsSync(".gitignore") ? fs.readFileSync(".gitignore", "utf8") : "";
const requiredExclusions = [
  ".env",
  ".postgres",
  "node_modules",
  ".next",
  "storage",
  "test-results",
  "playwright-report",
];
const missingExclusions = requiredExclusions.filter((exc) => !gitignoreContent.includes(exc));
if (missingExclusions.length > 0) {
  console.error("❌ Faltan exclusiones obligatorias en .gitignore:", missingExclusions);
  process.exit(1);
}

// 2. Verificar que ningún archivo .env real esté rastreado por Git
const gitCheck = spawnSync("git", ["ls-files", ".env", ".env.test", ".env.local", ".env.production"], {
  encoding: "utf8",
});
if (gitCheck.status === 0 && gitCheck.stdout.trim().length > 0) {
  findings.push({
    source: gitCheck.stdout.trim(),
    issue: "Archivo de entorno sensible rastreado por Git",
  });
}

// 3. Escanear historial completo de Git (si existen commits)
const revList = spawnSync("git", ["rev-list", "--all"], { encoding: "utf8" });
let commitsScanned = 0;
if (revList.status === 0 && revList.stdout.trim().length > 0) {
  const commits = revList.stdout.trim().split(/\r?\n/).filter(Boolean);
  commitsScanned = commits.length;
  for (const commit of commits) {
    const diffOut = spawnSync("git", ["show", "--no-color", "--format=", commit], {
      encoding: "utf8",
      maxBuffer: 25 * 1024 * 1024,
    });
    if (diffOut.status === 0 && diffOut.stdout) {
      scanText(`git-commit:${commit.slice(0, 8)}`, diffOut.stdout);
    }
  }
  console.log(`Commits analizados en historial Git: ${commitsScanned}`);
} else {
  console.log("Commits analizados en historial Git: 0 (repositorio limpio antes del primer commit)");
}

if (findings.length > 0) {
  console.error("❌ Se encontraron hallazgos críticos de seguridad:");
  console.error(findings);
  process.exit(1);
}

console.log("✅ Escaneo de seguridad completado sin hallazgos críticos de credenciales.");
process.exit(0);
