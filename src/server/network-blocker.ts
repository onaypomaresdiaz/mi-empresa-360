import { getEnv } from "./env";

interface OutgoingAttempt {
  url: string;
  timestamp: string;
  method?: string;
}

let outgoingAttemptsCount = 0;
const outgoingAttemptsLog: OutgoingAttempt[] = [];
let isBlockerInstalled = false;

export function installNetworkBlocker(): void {
  if (isBlockerInstalled) return;

  const env = getEnv();
  if (env.APP_ENV !== "test") {
    return;
  }

  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let urlString = "";
    if (typeof input === "string") {
      urlString = input;
    } else if (input instanceof URL) {
      urlString = input.toString();
    } else if (input && typeof input === "object" && "url" in input) {
      urlString = input.url;
    }

    // Permitir llamadas internas localhost o URLs relativas
    const isInternal =
      urlString.startsWith("/") ||
      urlString.startsWith("http://localhost") ||
      urlString.startsWith("http://127.0.0.1") ||
      urlString.startsWith("http://[::1]");

    if (!isInternal) {
      outgoingAttemptsCount++;
      outgoingAttemptsLog.push({
        url: urlString,
        timestamp: new Date().toISOString(),
        method: init?.method || "GET",
      });

      console.warn(`🛑 [NETWORK-BLOCKER] Petición externa BLOQUEADA en test: ${urlString}`);
      throw new Error(`[NETWORK-BLOCKER] Tráfico externo bloqueado en entorno de pruebas: ${urlString}`);
    }

    return originalFetch(input, init);
  };

  isBlockerInstalled = true;
  console.log("🔒 [NETWORK-BLOCKER] Bloqueador de tráfico externo activo para APP_ENV=test.");
}

export function getOutgoingAttemptsStats(): { count: number; log: OutgoingAttempt[] } {
  return {
    count: outgoingAttemptsCount,
    log: [...outgoingAttemptsLog],
  };
}

export function resetOutgoingAttemptsStats(): void {
  outgoingAttemptsCount = 0;
  outgoingAttemptsLog.length = 0;
}
