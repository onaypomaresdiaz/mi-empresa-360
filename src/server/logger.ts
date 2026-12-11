/**
 * Logger estructurado con redacción automática de credenciales (CA-18.9 / RNF-SEG-19).
 * - Redacta claves por nombre de campo (apiKey, password, token, secret, authorization, etc.).
 * - Redacta patrones sensibles en cadenas, trazas y mensajes de error (AIza..., sk_test_..., sk_live_..., whsec_..., Bearer ...).
 * - Mantiene un búfer circular saneado en memoria para diagnóstico y verificación QA.
 */

const SENSITIVE_FIELD_RE =
  /^(api[-_]?key|gemini[-_]?key|encrypted[-_]?key|password|passwd|secret|token|authorization|cookie|set-cookie|auth[-_]?tag|stripe[-_]?secret[-_]?key|stripe[-_]?webhook[-_]?secret|master[-_]?key|private[-_]?key)$/i;

const SECRET_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  { regex: /AIza[0-9A-Za-z_-]{8,}/g, replacement: "[REDACTED_GEMINI_KEY]" },
  { regex: /sk_live_[0-9A-Za-z_-]{6,}/g, replacement: "[REDACTED_STRIPE_LIVE_KEY]" },
  { regex: /sk_test_[0-9A-Za-z_-]{6,}/g, replacement: "[REDACTED_STRIPE_TEST_KEY]" },
  { regex: /whsec_[0-9A-Za-z_-]{6,}/g, replacement: "[REDACTED_WEBHOOK_SECRET]" },
  { regex: /Bearer\s+[0-9A-Za-z._~+/-]+=*/gi, replacement: "Bearer [REDACTED]" },
  { regex: /x-goog-api-key['":=\s]+[0-9A-Za-z_-]{8,}/gi, replacement: "x-goog-api-key: [REDACTED]" },
];

export function redactString(input: string): string {
  let out = input;
  for (const { regex, replacement } of SECRET_PATTERNS) {
    out = out.replace(regex, replacement);
  }
  return out;
}

export function redactValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (depth > 8) return "[MAX_DEPTH]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message || ""),
      ...(value.stack ? { stack: redactString(value.stack) } : {}),
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1, seen));
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (seen.has(obj)) return "[CIRCULAR]";
    seen.add(obj);

    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SENSITIVE_FIELD_RE.test(k)) {
        sanitized[k] = "[REDACTED]";
      } else {
        sanitized[k] = redactValue(v, depth + 1, seen);
      }
    }
    return sanitized;
  }

  return redactString(String(value));
}

export interface SanitizedLogEntry {
  timestamp: string;
  level: "info" | "warn" | "error";
  event: string;
  context?: unknown;
}

const MAX_LOG_BUFFER = 200;
const globalForLogger = globalThis as unknown as {
  __miEmpresa360LogBuffer?: SanitizedLogEntry[];
};
const logBuffer = (globalForLogger.__miEmpresa360LogBuffer ??= []);

function pushSanitizedLog(level: "info" | "warn" | "error", event: string, context?: unknown) {
  const entry: SanitizedLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    event: redactString(event),
    ...(context !== undefined ? { context: redactValue(context) } : {}),
  };

  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOG_BUFFER) {
    logBuffer.splice(0, logBuffer.length - MAX_LOG_BUFFER);
  }

  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
  return entry;
}

export function safeLogInfo(event: string, context?: unknown) {
  return pushSanitizedLog("info", event, context);
}

export function safeLogWarn(event: string, context?: unknown) {
  return pushSanitizedLog("warn", event, context);
}

export function safeLogError(event: string, context?: unknown) {
  return pushSanitizedLog("error", event, context);
}

export function getRecentSanitizedLogs(): SanitizedLogEntry[] {
  return [...logBuffer];
}

export function clearSanitizedLogs(): void {
  logBuffer.length = 0;
}
