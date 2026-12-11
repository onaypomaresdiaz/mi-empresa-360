import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const pgDir = path.join(rootDir, ".postgres", "pgsql", "bin");
const dataDir = path.join(rootDir, ".postgres", "data");
const logFile = path.join(rootDir, ".postgres", "pg.log");

const postgresBin = path.join(pgDir, "postgres.exe");
const pgCtlBin = path.join(pgDir, "pg_ctl.exe");
const pgIsReadyBin = path.join(pgDir, "pg_isready.exe");

const action = process.argv[2] || "status";

function checkIsReady() {
  if (!fs.existsSync(pgIsReadyBin)) {
    return false;
  }
  const result = spawnSync(pgIsReadyBin, ["-h", "127.0.0.1", "-p", "5432", "-U", "postgres"], {
    encoding: "utf8",
  });
  return result.status === 0;
}

if (action === "status") {
  if (checkIsReady()) {
    console.log("✅ PostgreSQL 16 portable está ACTIVO y aceptando conexiones en 127.0.0.1:5432");
    process.exit(0);
  } else {
    console.log("⚪ PostgreSQL 16 portable está DETENIDO.");
    process.exit(1);
  }
}

if (action === "start") {
  if (checkIsReady()) {
    console.log("✅ PostgreSQL ya se encuentra en ejecución en 127.0.0.1:5432.");
    process.exit(0);
  }

  if (!fs.existsSync(postgresBin) || !fs.existsSync(dataDir)) {
    console.error("❌ No se encontró el clúster local de PostgreSQL en .postgres/data o los binarios.");
    process.exit(1);
  }

  console.log("Iniciando PostgreSQL 16 portable en segundo plano...");
  const child = spawn(postgresBin, ["-D", dataDir], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();

  let ready = false;
  for (let i = 0; i < 20; i++) {
    spawnSync("powershell", ["-Command", "Start-Sleep -Milliseconds 500"]);
    if (checkIsReady()) {
      ready = true;
      break;
    }
  }

  if (ready) {
    console.log("✅ PostgreSQL 16 portable iniciado correctamente en 127.0.0.1:5432.");
    process.exit(0);
  } else {
    console.error("❌ Tiempo de espera agotado al iniciar PostgreSQL.");
    process.exit(1);
  }
}

if (action === "stop") {
  if (!checkIsReady()) {
    console.log("PostgreSQL ya está detenido.");
    process.exit(0);
  }
  console.log("Deteniendo PostgreSQL 16...");
  spawnSync(pgCtlBin, ["-D", dataDir, "stop", "-m", "fast"]);
  console.log("PostgreSQL detenido.");
  process.exit(0);
}
