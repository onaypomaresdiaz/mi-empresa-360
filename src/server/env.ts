import { z } from "zod";

const envSchema = z.object({
  APP_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL es obligatoria"),
  BETTER_AUTH_SECRET: z.string().min(10, "BETTER_AUTH_SECRET debe tener al menos 10 caracteres"),
  AI_KEYS_ENCRYPTION_KEY: z.string().refine(
    (key) => {
      try {
        const buf = Buffer.from(key, "base64");
        return buf.length === 32;
      } catch {
        return false;
      }
    },
    {
      message: "AI_KEYS_ENCRYPTION_KEY debe ser una clave válida de 32 bytes codificada en base64",
    }
  ),
  AI_KEYS_ENCRYPTION_KEY_VERSION: z.string().default("v1"),
  STRIPE_SECRET_KEY: z
    .string()
    .optional()
    .refine((key) => !key || !key.startsWith("sk_live_"), {
      message: "Se detectó una clave de producción 'sk_live_'. Solo se admiten claves de prueba 'sk_test_'",
    }),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STORAGE_DIR: z.string().default("storage/dev"),
});

export type Env = z.infer<typeof envSchema>;

let parsedEnv: Env | null = null;

export function getEnv(): Env {
  if (parsedEnv) {
    return parsedEnv;
  }

  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errorDetails = result.error.errors.map((err) => {
      const field = err.path.join(".");
      return `❌ Variable '${field}': ${err.message}`;
    });

    console.error("==================================================================");
    console.error("🛑 ERROR CRÍTICO DE CONFIGURACIÓN - Variables de Entorno Inválidas:");
    console.error(errorDetails.join("\n"));
    console.error("Por motivos de seguridad, los valores sensibles no son mostrados.");
    console.error("==================================================================");

    throw new Error(
      `Error de validación de entorno en: ${result.error.errors.map((e) => e.path.join(".")).join(", ")}`
    );
  }

  parsedEnv = result.data;
  return parsedEnv;
}

export function validateEnvOrExit(): Env {
  try {
    return getEnv();
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
