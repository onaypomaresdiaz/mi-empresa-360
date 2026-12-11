import { prisma } from "@/server/db";
import { decryptSecret } from "@/server/crypto";
import { isValidGeminiModelId } from "@/server/ai/models";
import { safeLogError } from "@/server/logger";
import { SimulatedProvider } from "@/server/ai/harness/simulated-provider";
import { GeminiProvider } from "@/server/ai/harness/gemini-provider";
import type { AIProvider, AssistantMode } from "@/server/ai/harness/types";

export interface ProviderFactoryInput {
  userId: string;
  companyAllowsRealMode: boolean;
  appEnv?: string;
  /** Permite inyección pura en pruebas UNIT sin depender de la BD */
  settingsSnapshot?: {
    mode: AssistantMode;
    model: string;
    encryptedKey: string | null;
    iv: string | null;
    authTag: string | null;
    keyVersion: string | null;
  } | null;
  fetchImpl?: typeof fetch;
  masterKeyBase64?: string;
}

export interface ResolvedProvider {
  provider: AIProvider & { dispose?: () => void };
  mode: AssistantMode;
  reason:
    | "TEST_ENV_FORCED_SIMULATED"
    | "USER_PREFERS_SIMULATED"
    | "NO_PERSONAL_KEY"
    | "NO_MODEL_SELECTED"
    | "COMPANY_POLICY_DISALLOWED"
    | "KEY_DECRYPT_FAILED"
    | "REAL_GEMINI_ACTIVE";
}

/**
 * Fábrica de Proveedores de IA (`ProviderFactory` — CA-20.1).
 * Reglas estrictas:
 * 1. Si `APP_ENV=test` → SIEMPRE fuerza `SimulatedProvider` (aunque exista clave personal y política activa).
 * 2. Jamás lee ni usa ninguna API Key global (RNF-SEG-20).
 * 3. Activa `GeminiProvider` únicamente si `mode === "REAL"`, hay clave personal cifrada descifrable,
 *    existe un modelo válido elegido dinámicamente y la empresa activa autoriza el modo real.
 * 4. Nunca sustituye automáticamente el modelo elegido por el usuario.
 */
export async function resolveAssistantProvider(
  input: ProviderFactoryInput
): Promise<ResolvedProvider> {
  const envName = (input.appEnv ?? process.env.APP_ENV ?? "development").trim().toLowerCase();

  // Regla 1: Entorno de pruebas fuerza siempre modo simulado (0 llamadas externas)
  if (envName === "test") {
    return {
      provider: new SimulatedProvider(),
      mode: "SIMULATED",
      reason: "TEST_ENV_FORCED_SIMULATED",
    };
  }

  const settings =
    input.settingsSnapshot !== undefined
      ? input.settingsSnapshot
      : await prisma.userAISettings.findUnique({
          where: { userId: input.userId },
          select: {
            mode: true,
            model: true,
            encryptedKey: true,
            iv: true,
            authTag: true,
            keyVersion: true,
          },
        });

  if (!settings || settings.mode !== "REAL") {
    return {
      provider: new SimulatedProvider(),
      mode: "SIMULATED",
      reason: "USER_PREFERS_SIMULATED",
    };
  }

  if (!input.companyAllowsRealMode) {
    return {
      provider: new SimulatedProvider(),
      mode: "SIMULATED",
      reason: "COMPANY_POLICY_DISALLOWED",
    };
  }

  if (!settings.encryptedKey || !settings.iv || !settings.authTag) {
    return {
      provider: new SimulatedProvider(),
      mode: "SIMULATED",
      reason: "NO_PERSONAL_KEY",
    };
  }

  const chosenModel = (settings.model || "").trim();
  if (!chosenModel || !isValidGeminiModelId(chosenModel)) {
    return {
      provider: new SimulatedProvider(),
      mode: "SIMULATED",
      reason: "NO_MODEL_SELECTED",
    };
  }

  try {
    const plainKey = decryptSecret(
      {
        encryptedKey: settings.encryptedKey,
        iv: settings.iv,
        authTag: settings.authTag,
        keyVersion: settings.keyVersion || "v1",
      },
      input.masterKeyBase64 ? { masterKeyBase64: input.masterKeyBase64 } : undefined
    );

    return {
      provider: new GeminiProvider({
        apiKey: plainKey,
        model: chosenModel,
        fetchImpl: input.fetchImpl,
      }),
      mode: "REAL",
      reason: "REAL_GEMINI_ACTIVE",
    };
  } catch (err) {
    safeLogError("ai.provider_factory.decrypt_failed", { userId: input.userId, error: err });
    return {
      provider: new SimulatedProvider(),
      mode: "SIMULATED",
      reason: "KEY_DECRYPT_FAILED",
    };
  }
}
