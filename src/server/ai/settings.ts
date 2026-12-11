import { AIMode } from "@prisma/client";
import { prisma } from "@/server/db";
import { decryptSecret, encryptSecret, extractKeyLast4 } from "@/server/crypto";
import {
  classifyGeminiApiError,
  createSimulatedGeminiCatalogFetch,
  fetchPaginatedGeminiModels,
  FetchGeminiCatalogResult,
  GEMINI_API_BASE_URL,
  GeminiErrorCategory,
  GOOGLE_AI_STUDIO_USAGE_URL,
  isValidGeminiModelId,
  normalizeGeminiModelId,
} from "@/server/ai/models";
import { safeLogError, safeLogInfo } from "@/server/logger";

export class AISettingsError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ActiveCompanyAIPolicy {
  id: string;
  name: string;
  aiRealModeAllowed: boolean;
}

export interface UserAISettingsView {
  mode: "SIMULATED" | "REAL";
  effectiveMode: "SIMULATED" | "REAL";
  model: string;
  hasApiKey: boolean;
  keyStatus: "CONFIGURED" | "NOT_CONFIGURED";
  keyLast4: string | null;
  keyVersion: string | null;
  keyUpdatedAt: string | null;
  lastVerifiedAt: string | null;
  lastVerifyStatus: string | null;
  lastVerifyMessage: string | null;
  companyAllowsRealMode: boolean;
  activeCompanyName: string | null;
  isTestEnv: boolean;
  realModeDisabledReason: string | null;
  aiStudioUsageUrl: string;
}

export function isTestEnvironment(): boolean {
  return (process.env.APP_ENV || "development").trim().toLowerCase() === "test";
}

function buildDisabledReason(opts: {
  hasApiKey: boolean;
  hasModel: boolean;
  companyAllowsRealMode: boolean;
  activeCompanyName: string | null;
}): string | null {
  if (!opts.hasApiKey && !opts.companyAllowsRealMode) {
    return "Debes configurar tu API Key personal de Gemini y además la empresa activa debe autorizar el modo real en Configuración de Empresa.";
  }
  if (!opts.hasApiKey) {
    return "Configura primero tu API Key personal de Gemini para poder activar el modo real.";
  }
  if (!opts.hasModel) {
    return "Consulta los modelos disponibles con tu API Key y selecciona un modelo de Gemini antes de activar el modo real.";
  }
  if (!opts.companyAllowsRealMode) {
    return `La política de ${opts.activeCompanyName || "la empresa activa"} no autoriza actualmente el modo real de IA. Un Propietario debe habilitarlo en Configuración → Empresa.`;
  }
  return null;
}

function serializeSettingsView(
  record: {
    mode: AIMode;
    model: string;
    encryptedKey: string | null;
    iv: string | null;
    authTag: string | null;
    keyVersion: string | null;
    keyLast4: string | null;
    keyUpdatedAt: Date | null;
    lastVerifiedAt: Date | null;
    lastVerifyStatus: string | null;
    lastVerifyMessage: string | null;
  } | null,
  activeCompany: ActiveCompanyAIPolicy | null
): UserAISettingsView {
  const testEnv = isTestEnvironment();
  const hasApiKey = Boolean(record?.encryptedKey && record?.iv && record?.authTag);
  // Jamás sustituimos automáticamente el modelo elegido por el usuario
  const model = (record?.model || "").trim();
  const hasModel = model.length > 0;
  const companyAllowsRealMode = Boolean(activeCompany?.aiRealModeAllowed);
  const storedMode: "SIMULATED" | "REAL" =
    record?.mode === "REAL" && hasApiKey && hasModel ? "REAL" : "SIMULATED";
  const effectiveMode: "SIMULATED" | "REAL" =
    !testEnv && storedMode === "REAL" && hasApiKey && hasModel && companyAllowsRealMode
      ? "REAL"
      : "SIMULATED";

  return {
    mode: storedMode,
    effectiveMode,
    model,
    hasApiKey,
    keyStatus: hasApiKey ? "CONFIGURED" : "NOT_CONFIGURED",
    keyLast4: hasApiKey ? record?.keyLast4 ?? null : null,
    keyVersion: hasApiKey ? record?.keyVersion ?? null : null,
    keyUpdatedAt: record?.keyUpdatedAt ? record.keyUpdatedAt.toISOString() : null,
    lastVerifiedAt: record?.lastVerifiedAt ? record.lastVerifiedAt.toISOString() : null,
    lastVerifyStatus: record?.lastVerifyStatus ?? null,
    lastVerifyMessage: record?.lastVerifyMessage ?? null,
    companyAllowsRealMode,
    activeCompanyName: activeCompany?.name ?? null,
    isTestEnv: testEnv,
    realModeDisabledReason: buildDisabledReason({
      hasApiKey,
      hasModel,
      companyAllowsRealMode,
      activeCompanyName: activeCompany?.name ?? null,
    }),
    aiStudioUsageUrl: GOOGLE_AI_STUDIO_USAGE_URL,
  };
}

/**
 * Obtiene la configuración personal de IA del usuario autenticado (nunca expone la clave ni cifrados).
 */
export async function getUserAISettingsView(
  userId: string,
  activeCompany: ActiveCompanyAIPolicy | null
): Promise<UserAISettingsView> {
  const existing = await prisma.userAISettings.findUnique({
    where: { userId },
  });
  return serializeSettingsView(existing, activeCompany);
}

/**
 * Guarda modelo dinámico de Gemini, API Key cifrada (AES-256-GCM) y/o cambio de modo del usuario autenticado.
 * - El `userId` siempre procede de la sesión en servidor.
 * - Rechaza identificadores no compatibles o de otros proveedores (400 INVALID_MODEL).
 * - Nunca sustituye automáticamente un modelo guardado por otro.
 * - Rechaza activar modo REAL sin clave personal, sin modelo seleccionado, sin política de empresa o sin confirmación de aviso.
 */
export async function saveUserAISettings(
  userId: string,
  activeCompany: ActiveCompanyAIPolicy | null,
  input: {
    model?: string;
    apiKey?: string | null;
    mode?: "SIMULATED" | "REAL";
    costWarningAccepted?: boolean;
  }
): Promise<UserAISettingsView> {
  const existing = await prisma.userAISettings.findUnique({
    where: { userId },
  });

  const existingModel = (existing?.model || "").trim();
  let nextModel = existingModel;

  if (input.model !== undefined) {
    const trimmedModel = input.model.trim();
    if (trimmedModel.length > 0) {
      const normalized = normalizeGeminiModelId(trimmedModel);
      if (!isValidGeminiModelId(normalized)) {
        safeLogError("ai.settings.invalid_model", {
          userId,
          model: trimmedModel,
          apiKey: input.apiKey ?? undefined,
        });
        throw new AISettingsError(
          "El identificador de modelo no corresponde a un modelo compatible de Google Gemini para generación de texto.",
          400,
          "INVALID_MODEL"
        );
      }
      nextModel = normalized;
    }
  }

  const rawKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  const isUpdatingKey = rawKey.length > 0;
  if (isUpdatingKey && (rawKey.length < 12 || rawKey.length > 256)) {
    safeLogError("ai.settings.invalid_key_format", {
      userId,
      apiKey: rawKey,
    });
    throw new AISettingsError(
      "La API Key de Gemini debe tener entre 12 y 256 caracteres.",
      400,
      "INVALID_KEY_FORMAT"
    );
  }

  const willHaveKey =
    isUpdatingKey || Boolean(existing?.encryptedKey && existing?.iv && existing?.authTag);
  const requestedMode: "SIMULATED" | "REAL" =
    input.mode !== undefined ? input.mode : existing?.mode === "REAL" ? "REAL" : "SIMULATED";

  if (requestedMode === "REAL") {
    if (!willHaveKey) {
      throw new AISettingsError(
        "No puedes activar el modo real sin configurar primero tu API Key personal de Gemini.",
        400,
        "API_KEY_REQUIRED"
      );
    }
    if (!nextModel) {
      throw new AISettingsError(
        "Consulta los modelos disponibles y selecciona un modelo de Gemini antes de activar el modo real.",
        400,
        "MODEL_REQUIRED"
      );
    }
    if (!activeCompany?.aiRealModeAllowed) {
      throw new AISettingsError(
        "La empresa activa no permite el modo real de IA según su política de configuración.",
        403,
        "COMPANY_POLICY_DISALLOWED"
      );
    }
    const transitioningToReal = existing?.mode !== "REAL";
    if (transitioningToReal && !input.costWarningAccepted) {
      throw new AISettingsError(
        "Debes confirmar la advertencia de consumo de recursos y envío de datos al proveedor antes de activar el modo real.",
        400,
        "COST_WARNING_REQUIRED"
      );
    }
  }

  const isChangingModel = nextModel !== existingModel;
  const keyData: {
    encryptedKey?: string;
    iv?: string;
    authTag?: string;
    keyVersion?: string;
    keyLast4?: string;
    keyUpdatedAt?: Date;
    lastVerifiedAt?: null;
    lastVerifyStatus?: null;
    lastVerifyMessage?: null;
  } = {};

  if (isUpdatingKey) {
    const encrypted = encryptSecret(rawKey);
    keyData.encryptedKey = encrypted.encryptedKey;
    keyData.iv = encrypted.iv;
    keyData.authTag = encrypted.authTag;
    keyData.keyVersion = encrypted.keyVersion;
    keyData.keyLast4 = extractKeyLast4(rawKey);
    keyData.keyUpdatedAt = new Date();
  }

  if (isUpdatingKey || isChangingModel) {
    keyData.lastVerifiedAt = null;
    keyData.lastVerifyStatus = null;
    keyData.lastVerifyMessage = null;
  }

  const updated = await prisma.userAISettings.upsert({
    where: { userId },
    create: {
      userId,
      mode: requestedMode,
      model: nextModel,
      ...(isUpdatingKey
        ? {
            encryptedKey: keyData.encryptedKey,
            iv: keyData.iv,
            authTag: keyData.authTag,
            keyVersion: keyData.keyVersion,
            keyLast4: keyData.keyLast4,
            keyUpdatedAt: keyData.keyUpdatedAt,
          }
        : {}),
    },
    update: {
      mode: requestedMode,
      model: nextModel,
      ...keyData,
    },
  });

  if (activeCompany) {
    await prisma.auditLog.create({
      data: {
        companyId: activeCompany.id,
        userId,
        action: isUpdatingKey ? "AI_KEY_SAVED" : "AI_SETTINGS_UPDATED",
        entity: "UserAISettings",
        entityId: updated.id,
        metadata: {
          mode: updated.mode,
          model: updated.model,
          keyConfigured: Boolean(updated.encryptedKey),
          keyLast4: updated.keyLast4,
          keyVersion: updated.keyVersion,
        },
      },
    });
  }

  safeLogInfo("ai.settings.saved", {
    userId,
    mode: updated.mode,
    model: updated.model,
    keyUpdated: isUpdatingKey,
    keyLast4: updated.keyLast4,
    keyVersion: updated.keyVersion,
  });

  return serializeSettingsView(updated, activeCompany);
}

/**
 * Elimina la API Key cifrada del usuario autenticado y retorna automáticamente al modo SIMULATED (CA-18.7).
 */
export async function deleteUserAIKey(
  userId: string,
  activeCompany: ActiveCompanyAIPolicy | null
): Promise<UserAISettingsView> {
  const existing = await prisma.userAISettings.findUnique({ where: { userId } });

  const updated = existing
    ? await prisma.userAISettings.update({
        where: { userId },
        data: {
          mode: "SIMULATED",
          encryptedKey: null,
          iv: null,
          authTag: null,
          keyVersion: null,
          keyLast4: null,
          keyUpdatedAt: null,
          lastVerifiedAt: null,
          lastVerifyStatus: null,
          lastVerifyMessage: null,
        },
      })
    : await prisma.userAISettings.create({
        data: {
          userId,
          mode: "SIMULATED",
          model: "",
        },
      });

  if (activeCompany) {
    await prisma.auditLog.create({
      data: {
        companyId: activeCompany.id,
        userId,
        action: "AI_KEY_DELETED",
        entity: "UserAISettings",
        entityId: updated.id,
        metadata: {
          mode: "SIMULATED",
        },
      },
    });
  }

  safeLogInfo("ai.settings.key_deleted", { userId, mode: "SIMULATED" });
  return serializeSettingsView(updated, activeCompany);
}

/**
 * Consulta dinámicamente el catálogo oficial de modelos de Google Gemini (`GET /v1beta/models` paginado)
 * utilizando la API Key personal del usuario (guardada y descifrada en servidor, o enviada puntualmente).
 * - En `APP_ENV=test` simula el catálogo paginado en memoria con 0 llamadas salientes.
 * - Jamás modifica ni sustituye el modelo actualmente guardado del usuario.
 */
export async function listAvailableGeminiModelsForUser(
  userId: string,
  activeCompany: ActiveCompanyAIPolicy | null,
  opts?: { apiKey?: string | null; testScenario?: string }
): Promise<FetchGeminiCatalogResult> {
  const providedKey = typeof opts?.apiKey === "string" ? opts.apiKey.trim() : "";
  let keyToUse = "";
  let keySource: "stored" | "provided" = "stored";

  if (providedKey.length > 0) {
    if (providedKey.length < 12 || providedKey.length > 256) {
      safeLogError("ai.models.invalid_key_format", { userId, apiKey: providedKey });
      throw new AISettingsError(
        "La API Key de Gemini debe tener entre 12 y 256 caracteres.",
        400,
        "INVALID_KEY_FORMAT"
      );
    }
    keyToUse = providedKey;
    keySource = "provided";
  } else {
    const existing = await prisma.userAISettings.findUnique({ where: { userId } });
    if (!existing?.encryptedKey || !existing.iv || !existing.authTag) {
      throw new AISettingsError(
        "Configura y guarda tu API Key personal de Gemini (o ingrésala en el campo) para consultar los modelos disponibles.",
        400,
        "API_KEY_REQUIRED"
      );
    }
    try {
      keyToUse = decryptSecret({
        encryptedKey: existing.encryptedKey,
        iv: existing.iv,
        authTag: existing.authTag,
        keyVersion: existing.keyVersion || "v1",
      });
    } catch (err) {
      safeLogError("ai.models.decrypt_failed", { userId, error: err });
      throw new AISettingsError(
        "No fue posible descifrar tu API Key almacenada. Sustitúyela por una nueva.",
        500,
        "DECRYPT_FAILED"
      );
    }
  }

  try {
    // Entorno de pruebas: estrictamente simulado en memoria, 0 llamadas salientes
    if (isTestEnvironment()) {
      const scenario = (opts?.testScenario || "OK").trim().toUpperCase();
      if (
        scenario === "INVALID_KEY" ||
        scenario === "MODEL_UNAVAILABLE" ||
        scenario === "NO_QUOTA" ||
        scenario === "NETWORK_ERROR"
      ) {
        const simulatedError =
          scenario === "INVALID_KEY"
            ? classifyGeminiApiError({
                status: 400,
                body: {
                  error: {
                    status: "INVALID_ARGUMENT",
                    message: "API key not valid. Please pass a valid API key.",
                    details: [{ reason: "API_KEY_INVALID" }],
                  },
                },
                operation: "list_models",
              })
            : scenario === "NO_QUOTA"
            ? classifyGeminiApiError({
                status: 429,
                body: { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } },
                operation: "list_models",
              })
            : scenario === "MODEL_UNAVAILABLE"
            ? classifyGeminiApiError({
                status: 404,
                body: { error: { status: "NOT_FOUND", message: "Model not found" } },
                operation: "list_models",
              })
            : classifyGeminiApiError({
                error: new Error("fetch failed"),
                operation: "list_models",
              });

        safeLogInfo("ai.models.catalog_simulated_error", {
          userId,
          keySource,
          category: simulatedError.category,
        });
        return {
          ok: false,
          simulated: true,
          errorCategory: simulatedError.category,
          title: simulatedError.title,
          message: simulatedError.message,
          httpStatus: simulatedError.httpStatus,
        };
      }

      const result = await fetchPaginatedGeminiModels(keyToUse, createSimulatedGeminiCatalogFetch());
      safeLogInfo("ai.models.catalog_simulated_ok", {
        userId,
        keySource,
        count: result.ok ? result.models.length : 0,
        pagesFetched: result.ok ? result.pagesFetched : 0,
      });
      return { ...result, simulated: true };
    }

    // Entorno desarrollo: consulta paginada real contra v1beta/models
    const result = await fetchPaginatedGeminiModels(keyToUse);
    if (activeCompany) {
      await prisma.auditLog.create({
        data: {
          companyId: activeCompany.id,
          userId,
          action: "AI_MODELS_CATALOG_QUERIED",
          entity: "UserAISettings",
          entityId: userId,
          metadata: result.ok
            ? {
                ok: true,
                compatibleCount: result.models.length,
                totalRawModels: result.totalRawModels,
                pagesFetched: result.pagesFetched,
              }
            : {
                ok: false,
                errorCategory: result.errorCategory,
              },
        },
      });
    }

    safeLogInfo("ai.models.catalog_fetched", {
      userId,
      keySource,
      ok: result.ok,
      count: result.ok ? result.models.length : 0,
      pagesFetched: result.ok ? result.pagesFetched : 0,
      errorCategory: result.ok ? undefined : result.errorCategory,
    });
    return result;
  } finally {
    keyToUse = "";
  }
}

export interface VerifyConnectionResult {
  ok: boolean;
  simulated: boolean;
  status: "OK" | "SIMULATED_OK" | GeminiErrorCategory;
  errorTitle: string | null;
  message: string;
  verifiedModel: string;
  settings: UserAISettingsView;
}

/**
 * Verifica la conexión real de la API Key personal contra el modelo de Gemini seleccionado (CA-18.6):
 * - Comprobación definitiva de disponibilidad efectiva (aparecer en el catálogo no garantiza acceso o cuota).
 * - Diferencia explícitamente: credenciales inválidas, modelo no disponible, cuota agotada y error de conexión.
 * - Jamás sustituye automáticamente el modelo guardado por otro ante un fallo.
 * - En APP_ENV=test responde siempre de forma simulada con 0 llamadas salientes a internet.
 */
export async function verifyUserAIConnection(
  userId: string,
  activeCompany: ActiveCompanyAIPolicy | null,
  opts: { confirmWarning: boolean; model?: string; testScenario?: string }
): Promise<VerifyConnectionResult> {
  if (!opts.confirmWarning) {
    throw new AISettingsError(
      "Debes confirmar la advertencia antes de verificar la conexión con el proveedor de IA.",
      400,
      "VERIFY_CONFIRMATION_REQUIRED"
    );
  }

  const existing = await prisma.userAISettings.findUnique({ where: { userId } });
  if (!existing?.encryptedKey || !existing.iv || !existing.authTag) {
    throw new AISettingsError(
      "No tienes ninguna API Key de Gemini configurada para verificar.",
      400,
      "API_KEY_NOT_CONFIGURED"
    );
  }

  const requestedModel = opts.model?.trim()
    ? normalizeGeminiModelId(opts.model)
    : (existing.model || "").trim();

  if (!requestedModel) {
    throw new AISettingsError(
      "Selecciona primero un modelo de Gemini antes de verificar la conexión.",
      400,
      "MODEL_REQUIRED"
    );
  }

  if (!isValidGeminiModelId(requestedModel)) {
    throw new AISettingsError(
      "El modelo indicado no es un identificador válido de Google Gemini.",
      400,
      "INVALID_MODEL"
    );
  }

  let decryptedKey = "";
  try {
    decryptedKey = decryptSecret({
      encryptedKey: existing.encryptedKey,
      iv: existing.iv,
      authTag: existing.authTag,
      keyVersion: existing.keyVersion || "v1",
    });
  } catch (err) {
    safeLogError("ai.verify.decrypt_failed", { userId, error: err });
    throw new AISettingsError(
      "No fue posible descifrar tu API Key almacenada. Sustitúyela por una nueva.",
      500,
      "DECRYPT_FAILED"
    );
  }

  const isVerifyingSavedModel = requestedModel === (existing.model || "").trim();

  // Entorno de pruebas: estrictamente simulado, 0 llamadas salientes (CA-18.6 / RNF-ENT-03)
  if (isTestEnvironment()) {
    decryptedKey = "";
    const scenario = (opts.testScenario || "OK").trim().toUpperCase();

    if (
      scenario === "INVALID_KEY" ||
      scenario === "MODEL_UNAVAILABLE" ||
      scenario === "NO_QUOTA" ||
      scenario === "NETWORK_ERROR"
    ) {
      const classified =
        scenario === "INVALID_KEY"
          ? classifyGeminiApiError({
              status: 400,
              body: {
                error: {
                  status: "INVALID_ARGUMENT",
                  message: "API key not valid.",
                  details: [{ reason: "API_KEY_INVALID" }],
                },
              },
              modelId: requestedModel,
              operation: "verify_connection",
            })
          : scenario === "MODEL_UNAVAILABLE"
          ? classifyGeminiApiError({
              status: 404,
              body: {
                error: {
                  status: "NOT_FOUND",
                  message: `models/${requestedModel} is not found for API version v1beta`,
                },
              },
              modelId: requestedModel,
              operation: "verify_connection",
            })
          : scenario === "NO_QUOTA"
          ? classifyGeminiApiError({
              status: 429,
              body: {
                error: {
                  status: "RESOURCE_EXHAUSTED",
                  message: "Quota exceeded for metric: limit: 0",
                },
              },
              modelId: requestedModel,
              operation: "verify_connection",
            })
          : classifyGeminiApiError({
              error: new Error("AbortError: timeout"),
              modelId: requestedModel,
              operation: "verify_connection",
            });

      const updated = isVerifyingSavedModel
        ? await prisma.userAISettings.update({
            where: { userId },
            data: {
              lastVerifiedAt: new Date(),
              lastVerifyStatus: classified.category,
              lastVerifyMessage: classified.message,
            },
          })
        : existing;

      safeLogInfo("ai.verify.simulated_error", {
        userId,
        model: requestedModel,
        status: classified.category,
      });

      return {
        ok: false,
        simulated: true,
        status: classified.category,
        errorTitle: classified.title,
        message: classified.message,
        verifiedModel: requestedModel,
        settings: serializeSettingsView(updated, activeCompany),
      };
    }

    const message = `Modo simulado forzado por el entorno de pruebas. Clave cifrada y modelo «${requestedModel}» verificados localmente sin llamadas salientes ni consumo de cuota.`;
    const updated = isVerifyingSavedModel
      ? await prisma.userAISettings.update({
          where: { userId },
          data: {
            lastVerifiedAt: new Date(),
            lastVerifyStatus: "SIMULATED_OK",
            lastVerifyMessage: message,
          },
        })
      : existing;

    safeLogInfo("ai.verify.simulated_ok", {
      userId,
      model: requestedModel,
      keyLast4: updated.keyLast4,
    });
    return {
      ok: true,
      simulated: true,
      status: "SIMULATED_OK",
      errorTitle: null,
      message,
      verifiedModel: requestedModel,
      settings: serializeSettingsView(updated, activeCompany),
    };
  }

  // Entorno desarrollo: verificación voluntaria real contra la API oficial de Gemini
  let status: VerifyConnectionResult["status"] = "NETWORK_ERROR";
  let errorTitle: string | null = null;
  let message = "No se pudo conectar con la API de Gemini. Intenta nuevamente.";
  let ok = false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    const endpoint = `${GEMINI_API_BASE_URL}/models/${encodeURIComponent(
      requestedModel
    )}:generateContent`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": decryptedKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Responde solo OK" }] }],
        generationConfig: { maxOutputTokens: 4, temperature: 0 },
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (res.ok) {
      ok = true;
      status = "OK";
      errorTitle = null;
      message = `Conexión verificada correctamente con el modelo «${requestedModel}».`;
    } else {
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      const classified = classifyGeminiApiError({
        status: res.status,
        body,
        modelId: requestedModel,
        operation: "verify_connection",
      });
      status = classified.category;
      errorTitle = classified.title;
      message = classified.message;
    }
  } catch (err) {
    safeLogError("ai.verify.network_error", { userId, model: requestedModel, error: err });
    const classified = classifyGeminiApiError({
      error: err,
      modelId: requestedModel,
      operation: "verify_connection",
    });
    status = classified.category;
    errorTitle = classified.title;
    message = classified.message;
  } finally {
    decryptedKey = "";
  }

  // Jamás alteramos `model`: solo persistimos el resultado de verificación si corresponde al modelo guardado
  const updated = isVerifyingSavedModel
    ? await prisma.userAISettings.update({
        where: { userId },
        data: {
          lastVerifiedAt: new Date(),
          lastVerifyStatus: status,
          lastVerifyMessage: message,
        },
      })
    : existing;

  if (activeCompany) {
    await prisma.auditLog.create({
      data: {
        companyId: activeCompany.id,
        userId,
        action: "AI_CONNECTION_VERIFIED",
        entity: "UserAISettings",
        entityId: updated.id,
        metadata: {
          model: requestedModel,
          status,
          ok,
        },
      },
    });
  }

  safeLogInfo("ai.verify.completed", { userId, model: requestedModel, status, ok });

  return {
    ok,
    simulated: false,
    status,
    errorTitle,
    message,
    verifiedModel: requestedModel,
    settings: serializeSettingsView(updated, activeCompany),
  };
}
