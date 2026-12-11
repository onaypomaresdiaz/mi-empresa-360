import { classifyGeminiApiError, GEMINI_API_BASE_URL } from "@/server/ai/models";
import { AssistantHarnessError } from "@/server/ai/harness/agent-loop";
import { redactString } from "@/server/logger";
import type {
  AIProvider,
  AssistantErrorCode,
  ProviderStepInput,
  ProviderStepOutput,
  ReadOnlyToolDefinition,
  ToolCallRequest,
} from "@/server/ai/harness/types";

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters: {
    type: "OBJECT";
    properties: Record<
      string,
      {
        type: "STRING" | "INTEGER" | "NUMBER" | "BOOLEAN";
        description: string;
        enum?: string[];
      }
    >;
    required?: string[];
  };
}

/**
 * Traduce de forma transparente las herramientas de solo lectura del Arnés IA
 * a declaraciones oficiales de *function calling* de la API de Google Gemini (CA-20.2).
 */
export function mapToolsToGeminiFunctionDeclarations(
  tools: readonly ReadOnlyToolDefinition[]
): GeminiFunctionDeclaration[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: `${tool.description} (Solo lectura; el servidor aplica automáticamente el contexto de empresa y permisos).`,
    parameters: {
      type: "OBJECT",
      properties: { ...tool.jsonParameters.properties },
      ...(tool.jsonParameters.required && tool.jsonParameters.required.length > 0
        ? { required: [...tool.jsonParameters.required] }
        : {}),
    },
  }));
}

export interface GeminiProviderOptions {
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  sleepImpl?: (ms: number) => Promise<void>;
}

interface GeminiContentPart {
  text?: string;
  functionCall?: {
    name: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
  };
}

interface GeminiContentMessage {
  role: "user" | "model";
  parts: GeminiContentPart[];
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      role?: string;
      parts?: GeminiContentPart[];
    };
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Proveedor real de Google Gemini (HU-20).
 * - Usa exclusivamente la API Key personal descifrada y el modelo elegido dinámicamente en HU-18.
 * - Jamás sustituye automáticamente el modelo por otro.
 * - Reintenta únicamente errores transitorios (5xx, red, timeout) hasta un máximo de 2 veces
 *   con espera exponencial (CA-20.3).
 * - Envía la API Key exclusivamente en la cabecera `x-goog-api-key` y limpia su referencia al terminar.
 */
export class GeminiProvider implements AIProvider {
  readonly name = "GeminiProvider" as const;
  readonly mode = "REAL" as const;
  readonly model: string;

  private apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly transcript: GeminiContentMessage[] = [];
  private initialized = false;

  constructor(opts: GeminiProviderOptions) {
    this.apiKey = opts.apiKey;
    this.model = opts.model;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? 20_000;
    this.maxRetries = Math.min(Math.max(opts.maxRetries ?? 2, 0), 2);
    this.baseBackoffMs = opts.baseBackoffMs ?? 400;
    this.sleepImpl = opts.sleepImpl ?? defaultSleep;
  }

  /**
   * Limpia la clave descifrada de memoria volátil al terminar el turno.
   */
  dispose(): void {
    this.apiKey = "";
  }

  async step(input: ProviderStepInput): Promise<ProviderStepOutput> {
    if (!this.apiKey) {
      throw new AssistantHarnessError({
        code: "INVALID_KEY",
        title: "Clave personal no disponible",
        message: "Tu API Key personal no está disponible para esta sesión.",
        httpStatus: 401,
        retryable: false,
      });
    }

    if (!this.initialized) {
      this.initialized = true;
      for (const h of input.history) {
        this.transcript.push({
          role: h.role === "USER" ? "user" : "model",
          parts: [{ text: h.content }],
        });
      }
      this.transcript.push({
        role: "user",
        parts: [{ text: input.userPrompt }],
      });
    } else if (input.toolResults.length > 0) {
      // Incorporar los resultados más recientes del paso anterior como functionResponse
      const pendingResponses: GeminiContentPart[] = input.toolResults.map((tr) => ({
        functionResponse: {
          name: tr.name,
          response: tr.ok
            ? { ok: true, tool_data: tr.data, rowCount: tr.rowCount }
            : { ok: false, error: tr.error || "Error al consultar herramienta" },
        },
      }));
      this.transcript.push({
        role: "user",
        parts: pendingResponses,
      });
    }

    const functionDeclarations = mapToolsToGeminiFunctionDeclarations(input.allowedTools);
    const requestBody: Record<string, unknown> = {
      systemInstruction: {
        parts: [{ text: input.systemInstruction }],
      },
      contents: this.transcript,
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 1024,
      },
    };
    if (functionDeclarations.length > 0) {
      requestBody.tools = [{ functionDeclarations }];
    }

    const data = await this.callWithControlledRetries(requestBody);

    const promptTokens = data.usageMetadata?.promptTokenCount ?? 0;
    const completionTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
    const totalTokens = data.usageMetadata?.totalTokenCount ?? promptTokens + completionTokens;

    // Detectar bloqueo de seguridad del proveedor (CA-20.3)
    const blockReason = data.promptFeedback?.blockReason;
    const candidate = data.candidates?.[0];
    const finishReason = candidate?.finishReason;

    if (
      blockReason ||
      finishReason === "SAFETY" ||
      finishReason === "PROHIBITED_CONTENT" ||
      finishReason === "BLOCKLIST"
    ) {
      throw new AssistantHarnessError({
        code: "SAFETY_BLOCKED",
        title: "Respuesta bloqueada por filtros de seguridad de Gemini",
        message:
          "El proveedor de IA bloqueó la generación de esta respuesta por sus políticas de seguridad. Reformula la consulta o cambia al modo simulado.",
        httpStatus: 422,
        retryable: false,
      });
    }

    const parts = candidate?.content?.parts ?? [];
    if (parts.length > 0) {
      this.transcript.push({ role: "model", parts });
    }

    const toolCalls: ToolCallRequest[] = [];
    const textChunks: string[] = [];

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.functionCall?.name) {
        toolCalls.push({
          id: `gem_call_${input.stepIndex}_${i}`,
          name: part.functionCall.name,
          args:
            part.functionCall.args && typeof part.functionCall.args === "object"
              ? part.functionCall.args
              : {},
        });
      }
      if (typeof part.text === "string" && part.text.trim().length > 0) {
        textChunks.push(part.text);
      }
    }

    if (toolCalls.length > 0) {
      return {
        toolCalls,
        promptTokens,
        completionTokens,
        totalTokens,
      };
    }

    return {
      finalText: redactString(textChunks.join("\n").trim()),
      promptTokens,
      completionTokens,
      totalTokens,
    };
  }

  private async callWithControlledRetries(
    requestBody: Record<string, unknown>
  ): Promise<GeminiGenerateContentResponse> {
    const endpoint = `${GEMINI_API_BASE_URL}/models/${encodeURIComponent(
      this.model
    )}:generateContent`;

    let lastError: AssistantHarnessError | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await this.fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": this.apiKey,
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });

        let body: unknown = null;
        try {
          body = await res.json();
        } catch {
          body = null;
        }

        if (res.ok) {
          return (body || {}) as GeminiGenerateContentResponse;
        }

        const classified = classifyGeminiApiError({
          status: res.status,
          body,
          modelId: this.model,
          operation: "verify_connection",
        });

        const errCode: AssistantErrorCode = classified.category;
        // Solo reintentar errores transitorios 5xx (nunca 401/403/404/429)
        const isTransient = res.status >= 500;
        lastError = new AssistantHarnessError({
          code: errCode,
          title: classified.title,
          message: classified.message,
          httpStatus: classified.httpStatus,
          retryable: isTransient || errCode === "NO_QUOTA",
        });

        if (!isTransient || attempt >= this.maxRetries) {
          throw lastError;
        }
      } catch (err: unknown) {
        if (err instanceof AssistantHarnessError) {
          throw err;
        }

        const isAbort =
          err instanceof Error &&
          (err.name === "AbortError" || /aborted|timeout/i.test(err.message));

        lastError = new AssistantHarnessError({
          code: isAbort ? "TIMEOUT" : "NETWORK_ERROR",
          title: isAbort ? "Tiempo de espera agotado con Gemini" : "Error de conexión con Gemini",
          message: isAbort
            ? "La consulta a Google Gemini superó el tiempo máximo de espera. Puedes reintentar o cambiar al modo simulado."
            : "No se pudo conectar con la API de Google Gemini. Verifica tu conexión o cambia al modo simulado.",
          httpStatus: 503,
          retryable: true,
        });

        if (attempt >= this.maxRetries) {
          throw lastError;
        }
      } finally {
        clearTimeout(timer);
      }

      // Espera exponencial controlada: base * 2^attempt
      const backoffMs = this.baseBackoffMs * Math.pow(2, attempt);
      await this.sleepImpl(backoffMs);
    }

    throw (
      lastError ||
      new AssistantHarnessError({
        code: "NETWORK_ERROR",
        title: "Error de conexión con Gemini",
        message: "No fue posible obtener respuesta del proveedor de IA.",
        httpStatus: 503,
        retryable: true,
      })
    );
  }
}
