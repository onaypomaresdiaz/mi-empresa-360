import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Módulo de cifrado simétrico autenticado AES-256-GCM para claves personales de IA (CA-18.2, CA-18.10, DC-08).
 * - Utiliza `node:crypto` nativo sin dependencias externas.
 * - Genera un vector de inicialización (IV) aleatorio único de 12 bytes en cada operación.
 * - Vincula `keyVersion` como AAD (Additional Authenticated Data) para detectar cualquier manipulación.
 */

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const MASTER_KEY_LENGTH_BYTES = 32;

export interface EncryptedPayload {
  encryptedKey: string;
  iv: string;
  authTag: string;
  keyVersion: string;
}

export interface CryptoOptions {
  masterKeyBase64?: string;
  keyVersion?: string;
}

function resolveMasterKey(masterKeyBase64?: string): Buffer {
  const raw = (masterKeyBase64 ?? process.env.AI_KEYS_ENCRYPTION_KEY ?? "").trim();
  if (!raw) {
    throw new Error("AI_KEYS_ENCRYPTION_KEY no está configurada");
  }
  const keyBuf = Buffer.from(raw, "base64");
  if (keyBuf.length !== MASTER_KEY_LENGTH_BYTES) {
    throw new Error("AI_KEYS_ENCRYPTION_KEY debe tener exactamente 32 bytes codificados en base64");
  }
  return keyBuf;
}

function resolveKeyVersion(keyVersion?: string): string {
  const ver = (keyVersion ?? process.env.AI_KEYS_ENCRYPTION_KEY_VERSION ?? "v1").trim();
  return ver || "v1";
}

function buildAad(keyVersion: string): Buffer {
  return Buffer.from(`mi-empresa-360:user-ai-key:${keyVersion}`, "utf8");
}

/**
 * Cifra un secreto en claro con AES-256-GCM y IV aleatorio único por invocación.
 */
export function encryptSecret(plaintext: string, opts?: CryptoOptions): EncryptedPayload {
  const trimmed = plaintext.trim();
  if (!trimmed) {
    throw new Error("No es posible cifrar un valor vacío");
  }

  const masterKey = resolveMasterKey(opts?.masterKeyBase64);
  const keyVersion = resolveKeyVersion(opts?.keyVersion);
  const iv = randomBytes(IV_LENGTH_BYTES);

  const cipher = createCipheriv(ALGORITHM, masterKey, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });
  cipher.setAAD(buildAad(keyVersion));

  const ciphertext = Buffer.concat([cipher.update(trimmed, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedKey: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion,
  };
}

/**
 * Descifra un secreto cifrado con AES-256-GCM verificando integridad (authTag + AAD).
 * Lanza error controlado si el contenido fue manipulado o la clave maestra no coincide.
 */
export function decryptSecret(payload: EncryptedPayload, opts?: CryptoOptions): string {
  const masterKey = resolveMasterKey(opts?.masterKeyBase64);
  const keyVersion = (payload.keyVersion || resolveKeyVersion(opts?.keyVersion)).trim();

  let iv: Buffer;
  let authTag: Buffer;
  let ciphertext: Buffer;

  try {
    iv = Buffer.from(payload.iv, "base64");
    authTag = Buffer.from(payload.authTag, "base64");
    ciphertext = Buffer.from(payload.encryptedKey, "base64");
  } catch {
    throw new Error("Formato de credenciales cifradas inválido");
  }

  if (iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES || ciphertext.length === 0) {
    throw new Error("Integridad de metadatos de cifrado comprometida");
  }

  try {
    const decipher = createDecipheriv(ALGORITHM, masterKey, iv, {
      authTagLength: AUTH_TAG_LENGTH_BYTES,
    });
    decipher.setAAD(buildAad(keyVersion));
    decipher.setAuthTag(authTag);

    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.toString("utf8");
  } catch {
    throw new Error("Fallo de autenticación criptográfica al descifrar la API Key (clave manipulada o clave maestra distinta)");
  }
}

/**
 * Extrae únicamente los últimos 4 caracteres para visualización segura (CA-18.2).
 */
export function extractKeyLast4(plaintext: string): string {
  const clean = plaintext.trim();
  if (clean.length <= 4) return clean;
  return clean.slice(-4);
}
