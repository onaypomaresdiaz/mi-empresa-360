import { redactString } from "@/server/logger";

/**
 * Catálogo dinámico de modelos de Google Gemini (HU-18).
 * - Consulta en tiempo real el endpoint oficial `GET https://generativelanguage.googleapis.com/v1beta/models`
 *   con soporte completo de paginación (`pageSize` + `pageToken`).
 * - Filtra únicamente modelos compatibles con generación de texto y capacidades requeridas por el
 *   futuro asistente empresarial (function calling / herramientas sobre `generateContent`).
 * - Nunca sustituye automáticamente un modelo seleccionado por el usuario.
 */

export const GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
export const GOOGLE_AI_STUDIO_USAGE_URL = "https://aistudio.google.com/usage";
export const MODEL_CATALOG_PAGE_SIZE = 100;
export const MAX_MODEL_CATALOG_PAGES = 10;

export type GeminiErrorCategory =
  | "INVALID_KEY"
  | "MODEL_UNAVAILABLE"
  | "NO_QUOTA"
  | "NETWORK_ERROR";

export interface RawGeminiModel {
  name?: string;
  baseModelId?: string;
  version?: string;
  displayName?: string;
  description?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  supportedGenerationMethods?: string[];
}

export interface DynamicGeminiModel {
  id: string;
  name: string;
  displayName: string;
  description: string;
  version: string | null;
  inputTokenLimit: number | null;
  outputTokenLimit: number | null;
  supportedGenerationMethods: string[];
}

export interface ClassifiedGeminiError {
  category: GeminiErrorCategory;
  httpStatus: number;
  title: string;
  message: string;
  retryable: boolean;
}

export type FetchGeminiCatalogResult =
  | {
      ok: true;
      simulated: boolean;
      models: DynamicGeminiModel[];
      totalRawModels: number;
      pagesFetched: number;
      fetchedAt: string;
    }
  | {
      ok: false;
      simulated: boolean;
      errorCategory: GeminiErrorCategory;
      title: string;
      message: string;
      httpStatus: number;
    };

// Modalidades y familias no aptas para un asistente conversacional de texto con herramientas
const INCOMPATIBLE_MODEL_ID_PATTERN =
  /(embedding|imagen|veo|lyria|aqa|tts|native-audio|audio-dialog|audio-preview|image-generation|-image\b|vision\b|robotics|computer-use|deep-research|medlm|learnlm|gemma|bison|gecko|gemini-1\.0|gemini-pro$)/i;

const INCOMPATIBLE_DISPLAY_PATTERN =
  /(embedding|imagen|veo|lyria|text-to-speech|native audio|image generation|attributed question answering|robotics|computer use|deep research)/i;

const VALID_GEMINI_ID_REGEX = /^gemini-[a-z0-9][a-z0-9._-]{1,78}$/;

/**
 * Normaliza un identificador técnico de modelo Gemini eliminando el prefijo `models/`.
 */
export function normalizeGeminiModelId(raw: string): string {
  const trimmed = (raw || "").trim();
  const withoutPrefix = trimmed.replace(/^models\//i, "");
  return withoutPrefix.toLowerCase();
}

/**
 * Valida que el identificador técnico corresponda a un modelo Gemini compatible
 * (sin permitir proveedores ajenos, rutas maliciosas ni modalidades no textuales).
 */
export function isValidGeminiModelId(modelId: string): boolean {
  const normalized = normalizeGeminiModelId(modelId);
  if (!normalized || !VALID_GEMINI_ID_REGEX.test(normalized)) {
    return false;
  }
  if (INCOMPATIBLE_MODEL_ID_PATTERN.test(normalized)) {
    return false;
  }
  return true;
}

/**
 * Evalúa si un registro crudo de `v1beta/models` es compatible con la generación de texto
 * y las capacidades del asistente empresarial (incluyendo `generateContent`).
 */
export function isCompatibleAssistantRawModel(raw: RawGeminiModel): boolean {
  const rawName = String(raw.name || raw.baseModelId || "").trim();
  if (!rawName) return false;

  const id = normalizeGeminiModelId(rawName);
  if (!isValidGeminiModelId(id)) {
    return false;
  }

  const methods = Array.isArray(raw.supportedGenerationMethods)
    ? raw.supportedGenerationMethods.map((m) => String(m))
    : [];
  if (!methods.includes("generateContent")) {
    return false;
  }

  const displayName = String(raw.displayName || "").trim();
  const description = String(raw.description || "").trim();
  if (
    INCOMPATIBLE_DISPLAY_PATTERN.test(displayName) ||
    /text-to-speech|image generation|generate images|video generation/i.test(description)
  ) {
    return false;
  }

  if (typeof raw.outputTokenLimit === "number" && raw.outputTokenLimit < 512) {
    return false;
  }

  return true;
}

function parseModelRank(id: string): [number, number, number, string] {
  const isExperimental = /(exp|preview|alpha|beta)/i.test(id) ? 1 : 0;
  const versionMatch = id.match(/^gemini-(\d+)(?:\.(\d+))?/i);
  const major = versionMatch ? parseInt(versionMatch[1], 10) : 0;
  const minor = versionMatch && versionMatch[2] ? parseInt(versionMatch[2], 10) : 0;
  const versionScore = major * 100 + minor;
  const isFlash = /flash/i.test(id) ? 0 : 1;
  return [isExperimental, -versionScore, isFlash, id];
}

/**
 * Filtra, normaliza, deduplica y ordena los modelos devueltos por `v1beta/models`.
 */
export function filterCompatibleAssistantModels(rawModels: RawGeminiModel[]): DynamicGeminiModel[] {
  const byId = new Map<string, DynamicGeminiModel>();

  for (const raw of rawModels) {
    if (!isCompatibleAssistantRawModel(raw)) continue;

    const rawName = String(raw.name || raw.baseModelId || "").trim();
    const id = normalizeGeminiModelId(rawName);
    if (byId.has(id)) continue;

    const fullName = rawName.startsWith("models/") ? rawName : `models/${id}`;
    const displayName = String(raw.displayName || id).trim();
    const description = String(raw.description || "").trim();

    byId.set(id, {
      id,
      name: fullName,
      displayName,
      description,
      version: raw.version ? String(raw.version) : null,
      inputTokenLimit: typeof raw.inputTokenLimit === "number" ? raw.inputTokenLimit : null,
      outputTokenLimit: typeof raw.outputTokenLimit === "number" ? raw.outputTokenLimit : null,
      supportedGenerationMethods: Array.isArray(raw.supportedGenerationMethods)
        ? raw.supportedGenerationMethods.map((m) => String(m))
        : ["generateContent"],
    });
  }

  return Array.from(byId.values()).sort((a, b) => {
    const rankA = parseModelRank(a.id);
    const rankB = parseModelRank(b.id);
    for (let i = 0; i < 3; i++) {
      if (rankA[i] !== rankB[i]) {
        return (rankA[i] as number) - (rankB[i] as number);
      }
    }
    return a.id.localeCompare(b.id);
  });
}

function extractGeminiErrorInfo(body: unknown): {
  apiStatus: string;
  apiMessage: string;
  reasons: string[];
} {
  if (!body || typeof body !== "object") {
    return { apiStatus: "", apiMessage: "", reasons: [] };
  }
  const errObj = (body as { error?: Record<string, unknown> }).error;
  if (!errObj || typeof errObj !== "object") {
    return { apiStatus: "", apiMessage: "", reasons: [] };
  }
  const apiStatus = String(errObj.status || "").trim().toUpperCase();
  const apiMessage = redactString(String(errObj.message || "").trim());
  const details = Array.isArray(errObj.details) ? errObj.details : [];
  const reasons: string[] = [];
  for (const d of details) {
    if (d && typeof d === "object" && "reason" in d) {
      reasons.push(String((d as { reason?: unknown }).reason || "").toUpperCase());
    }
  }
  return { apiStatus, apiMessage, reasons };
}

/**
 * Clasifica de forma inequívoca los errores devueltos por la API de Google Gemini en 4 categorías:
 * - `INVALID_KEY`: credenciales inválidas, expiradas o sin permisos.
 * - `MODEL_UNAVAILABLE`: modelo no encontrado, retirado o no habilitado para esta cuenta/API.
 * - `NO_QUOTA`: cuota agotada o límite de uso (RPM/TPM/RPD/limit:0) alcanzado (HTTP 429).
 * - `NETWORK_ERROR`: timeout, falta de conectividad o indisponibilidad temporal del proveedor (5xx).
 */
export function classifyGeminiApiError(opts: {
  status?: number;
  body?: unknown;
  error?: unknown;
  modelId?: string;
  operation: "list_models" | "verify_connection";
}): ClassifiedGeminiError {
  const { status, body, error, modelId, operation } = opts;
  const modelLabel = modelId ? `«${modelId}»` : "seleccionado";

  // 1. Errores de transporte / red / timeout
  if (error || status === undefined) {
    const isAbort =
      error instanceof Error &&
      (error.name === "AbortError" || /aborted|timeout/i.test(error.message));
    return {
      category: "NETWORK_ERROR",
      httpStatus: 503,
      title: "Error de conexión con Gemini",
      message: isAbort
        ? "Tiempo de espera agotado al conectar con la API de Google Gemini. Verifica tu conexión a internet e intenta nuevamente."
        : "No se pudo establecer conexión con la API de Google Gemini. Comprueba tu red o intenta más tarde.",
      retryable: true,
    };
  }

  const { apiStatus, apiMessage, reasons } = extractGeminiErrorInfo(body);
  const combined = `${apiStatus} ${reasons.join(" ")} ${apiMessage}`.toLowerCase();

  // 2. Cuota agotada / límite de uso (HTTP 429 o RESOURCE_EXHAUSTED)
  if (
    status === 429 ||
    apiStatus === "RESOURCE_EXHAUSTED" ||
    /resource_exhausted|rate.?limit|quota|limit:\s*0|too many requests/i.test(combined)
  ) {
    return {
      category: "NO_QUOTA",
      httpStatus: 429,
      title: "Cuota agotada o límite de uso alcanzado",
      message:
        operation === "verify_connection"
          ? `Tu proyecto de Google AI Studio no tiene cuota disponible para el modelo ${modelLabel} (HTTP 429). Consulta los límites de uso de tu proyecto en Google AI Studio o elige otro modelo sin perder tu configuración actual.`
          : "Se alcanzó el límite de cuota o velocidad de tu proyecto en Google AI Studio (HTTP 429). Consulta los límites de uso o intenta nuevamente en unos momentos.",
      retryable: true,
    };
  }

  // 3. Credenciales inválidas o sin permisos (401, 403 de clave, 400 API_KEY_INVALID)
  const isExplicitKeyError =
    reasons.includes("API_KEY_INVALID") ||
    reasons.includes("API_KEY_EXPIRED") ||
    reasons.includes("API_KEY_HTTP_REFERRER_BLOCKED") ||
    reasons.includes("API_KEY_SERVICE_BLOCKED") ||
    /api.?key.*(not valid|invalid|expired|missing)|invalid.?api.?key|unauthenticated|authentication/i.test(
      combined
    );

  if (status === 401 || isExplicitKeyError) {
    return {
      category: "INVALID_KEY",
      httpStatus: 401,
      title: "Credenciales inválidas o sin permisos",
      message:
        "La API Key de Google Gemini es inválida, expiró o no tiene permisos activos. Verifica tu clave en Google AI Studio o sustitúyela por una válida.",
      retryable: false,
    };
  }

  // 4. Modelo no disponible / no encontrado / no soportado
  const isModelAccessOrMissing =
    status === 404 ||
    apiStatus === "NOT_FOUND" ||
    /not found|not supported|deprecated|no longer available|unsupported model|model.*not available|does not have access to model|is not found for api version/i.test(
      combined
    );

  if (isModelAccessOrMissing) {
    return {
      category: "MODEL_UNAVAILABLE",
      httpStatus: 404,
      title: "Modelo no disponible",
      message:
        operation === "verify_connection"
          ? `El modelo ${modelLabel} no está disponible o no soporta generación de texto para tu proyecto actual. Pulsa «Consultar modelos disponibles» para revisar el catálogo actual y seleccionar otro modelo si lo deseas.`
          : "No se encontraron modelos disponibles para esta consulta en la API de Gemini.",
      retryable: false,
    };
  }

  // 5. HTTP 403 restante -> permisos de API Key / proyecto
  if (status === 403 || apiStatus === "PERMISSION_DENIED") {
    return {
      category: "INVALID_KEY",
      httpStatus: 403,
      title: "Credenciales sin permisos suficientes",
      message:
        "Tu API Key o proyecto de Google AI Studio no tiene permisos para acceder a este recurso (HTTP 403). Revisa las restricciones de la clave y los límites del proyecto.",
      retryable: false,
    };
  }

  // 6. Errores 5xx del proveedor
  if (status >= 500) {
    return {
      category: "NETWORK_ERROR",
      httpStatus: status,
      title: "Servicio de Gemini temporalmente no disponible",
      message: `El servidor de Google Gemini devolvió un error temporal (HTTP ${status}). Intenta nuevamente en unos segundos.`,
      retryable: true,
    };
  }

  // 7. Otros 400 específicos de modelo o solicitud
  if (status === 400) {
    return {
      category: operation === "verify_connection" ? "MODEL_UNAVAILABLE" : "INVALID_KEY",
      httpStatus: 400,
      title:
        operation === "verify_connection"
          ? "Modelo no compatible o solicitud rechazada"
          : "Solicitud rechazada por el proveedor",
      message:
        operation === "verify_connection"
          ? `El modelo ${modelLabel} rechazó la comprobación de generación de texto (HTTP 400). Revisa el catálogo disponible o prueba con otro modelo.`
          : "Google Gemini rechazó la solicitud (HTTP 400). Verifica que tu API Key sea correcta.",
      retryable: false,
    };
  }

  return {
    category: "NETWORK_ERROR",
    httpStatus: status,
    title: "Error de conexión con Gemini",
    message: `No se pudo completar la operación con Google Gemini (HTTP ${status}).`,
    retryable: true,
  };
}

/**
 * Consulta paginada al endpoint oficial `GET https://generativelanguage.googleapis.com/v1beta/models`
 * enviando la API Key exclusivamente por cabecera `x-goog-api-key`.
 */
export async function fetchPaginatedGeminiModels(
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<FetchGeminiCatalogResult> {
  const rawModels: RawGeminiModel[] = [];
  const seenTokens = new Set<string>();
  let pageToken: string | undefined;
  let pagesFetched = 0;

  try {
    while (pagesFetched < MAX_MODEL_CATALOG_PAGES) {
      const url = new URL(`${GEMINI_API_BASE_URL}/models`);
      url.searchParams.set("pageSize", String(MODEL_CATALOG_PAGE_SIZE));
      if (pageToken) {
        url.searchParams.set("pageToken", pageToken);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);

      let res: Response;
      try {
        res = await fetchImpl(url.toString(), {
          method: "GET",
          headers: {
            "x-goog-api-key": apiKey,
          },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }

      if (!res.ok) {
        const classified = classifyGeminiApiError({
          status: res.status,
          body,
          operation: "list_models",
        });
        return {
          ok: false,
          simulated: false,
          errorCategory: classified.category,
          title: classified.title,
          message: classified.message,
          httpStatus: classified.httpStatus,
        };
      }

      pagesFetched += 1;
      const pageObj = (body || {}) as {
        models?: RawGeminiModel[];
        nextPageToken?: string;
      };
      if (Array.isArray(pageObj.models)) {
        rawModels.push(...pageObj.models);
      }

      const nextToken =
        typeof pageObj.nextPageToken === "string" && pageObj.nextPageToken.trim().length > 0
          ? pageObj.nextPageToken.trim()
          : undefined;

      if (!nextToken || seenTokens.has(nextToken)) {
        break;
      }
      seenTokens.add(nextToken);
      pageToken = nextToken;
    }

    const compatible = filterCompatibleAssistantModels(rawModels);
    return {
      ok: true,
      simulated: false,
      models: compatible,
      totalRawModels: rawModels.length,
      pagesFetched,
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    const classified = classifyGeminiApiError({
      error: err,
      operation: "list_models",
    });
    return {
      ok: false,
      simulated: false,
      errorCategory: classified.category,
      title: classified.title,
      message: classified.message,
      httpStatus: classified.httpStatus,
    };
  }
}

/**
 * Fixture determinista multipágina para entorno de pruebas (`APP_ENV=test`),
 * ejercitando la misma lógica real de paginación y filtrado sin tráfico externo.
 */
export function createSimulatedGeminiCatalogFetch(): typeof fetch {
  const page1 = {
    models: [
      {
        name: "models/gemini-2.5-flash",
        version: "001",
        displayName: "Gemini 2.5 Flash",
        description: "Modelo rápido y equilibrado para generación de texto y herramientas.",
        inputTokenLimit: 1048576,
        outputTokenLimit: 65536,
        supportedGenerationMethods: ["generateContent", "countTokens"],
      },
      {
        name: "models/gemini-2.5-flash-lite",
        version: "001",
        displayName: "Gemini 2.5 Flash-Lite",
        description: "Modelo ligero y eficiente de baja latencia para respuestas rápidas.",
        inputTokenLimit: 1048576,
        outputTokenLimit: 65536,
        supportedGenerationMethods: ["generateContent", "countTokens"],
      },
      {
        name: "models/text-embedding-004",
        version: "004",
        displayName: "Text Embedding 004",
        description: "Modelo de embeddings vectoriales.",
        inputTokenLimit: 2048,
        outputTokenLimit: 768,
        supportedGenerationMethods: ["embedContent"],
      },
      {
        name: "models/imagen-3.0-generate-002",
        version: "002",
        displayName: "Imagen 3",
        description: "Modelo de generación de imágenes.",
        supportedGenerationMethods: ["predict"],
      },
      {
        name: "models/gemini-2.5-flash-preview-tts",
        version: "preview",
        displayName: "Gemini 2.5 Flash Preview TTS",
        description: "Síntesis de texto a voz (text-to-speech).",
        supportedGenerationMethods: ["generateContent"],
      },
      {
        name: "models/aqa",
        version: "001",
        displayName: "Model that performs Attributed Question Answering.",
        description: "AQA especializado.",
        supportedGenerationMethods: ["generateAnswer"],
      },
    ],
    nextPageToken: "sim-page-2",
  };

  const page2 = {
    models: [
      {
        name: "models/gemini-2.5-pro",
        version: "001",
        displayName: "Gemini 2.5 Pro",
        description: "Modelo avanzado de razonamiento para análisis empresarial complejo.",
        inputTokenLimit: 1048576,
        outputTokenLimit: 65536,
        supportedGenerationMethods: ["generateContent", "countTokens"],
      },
      {
        name: "models/gemini-flash-latest",
        version: "latest",
        displayName: "Gemini Flash Latest",
        description: "Alias oficial actualizado hacia la última versión estable de la familia Flash.",
        inputTokenLimit: 1048576,
        outputTokenLimit: 65536,
        supportedGenerationMethods: ["generateContent", "countTokens"],
      },
      {
        name: "models/gemini-3-flash-preview",
        version: "preview",
        displayName: "Gemini 3 Flash Preview",
        description: "Modelo preliminar de nueva generación para texto y herramientas.",
        inputTokenLimit: 1048576,
        outputTokenLimit: 65536,
        supportedGenerationMethods: ["generateContent", "countTokens"],
      },
      {
        name: "models/veo-2.0-generate-001",
        version: "001",
        displayName: "Veo 2",
        description: "Video generation model.",
        supportedGenerationMethods: ["predictLongRunning"],
      },
      {
        name: "models/gemma-3-27b-it",
        version: "001",
        displayName: "Gemma 3 27B",
        description: "Modelo abierto sin soporte garantizado de function calling empresarial.",
        supportedGenerationMethods: ["generateContent"],
      },
      {
        name: "models/gemini-2.0-flash-exp-image-generation",
        version: "exp",
        displayName: "Gemini 2.0 Flash Image Generation",
        description: "Modelo especializado en image generation.",
        supportedGenerationMethods: ["generateContent"],
      },
    ],
  };

  const simulatedFetch = async (input: RequestInfo | URL): Promise<Response> => {
    const urlStr = typeof input === "string" ? input : input.toString();
    const parsed = new URL(urlStr);
    const token = parsed.searchParams.get("pageToken");
    const payload = token === "sim-page-2" ? page2 : page1;
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  return simulatedFetch as typeof fetch;
}
