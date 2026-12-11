import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./db";
import { getEnv } from "./env";

export const SESSION_COOKIE_NAME = "session_token";
export const SESSION_DURATION_DAYS = 7;

// --- Criptografía de Contraseñas (scrypt con sal aleatoria) ---

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const [salt, key] = storedHash.split(":");
    if (!salt || !key) return false;
    const keyBuffer = Buffer.from(key, "hex");
    const derivedKey = scryptSync(password, salt, 64);
    return timingSafeEqual(keyBuffer, derivedKey);
  } catch {
    return false;
  }
}

// --- Gestión de Sesiones en Base de Datos ---

export async function createSession(userId: string, ipAddress?: string, userAgent?: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      userId,
      token,
      expiresAt,
      ipAddress: ipAddress || null,
      userAgent: userAgent || null,
    },
  });

  return token;
}

export async function validateSessionToken(token: string) {
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { token },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          memberships: {
            include: {
              company: true,
            },
          },
        },
      },
    },
  });

  if (!session) return null;

  // Comprobar expiración
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  return session;
}

export async function getCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return validateSessionToken(token);
}

export async function revokeSession(token: string): Promise<void> {
  if (!token) return;
  await prisma.session.deleteMany({
    where: { token },
  }).catch(() => {});
}

// --- Limitación de Tasa (Rate Limiting para Login) ---

export async function checkRateLimit(key: string, maxAttempts = 5, windowSeconds = 60): Promise<boolean> {
  const now = new Date();
  const record = await prisma.rateLimitRecord.findUnique({
    where: { key },
  });

  if (!record) {
    return true; // Permitido
  }

  if (record.resetAt.getTime() < now.getTime()) {
    // Ventana expirada, restablecer
    await prisma.rateLimitRecord.delete({ where: { key } }).catch(() => {});
    return true;
  }

  return record.count < maxAttempts;
}

export async function incrementRateLimit(key: string, windowSeconds = 60): Promise<void> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSeconds * 1000);

  const existing = await prisma.rateLimitRecord.findUnique({
    where: { key },
  });

  if (!existing || existing.resetAt.getTime() < now.getTime()) {
    await prisma.rateLimitRecord.upsert({
      where: { key },
      create: { key, count: 1, resetAt },
      update: { count: 1, resetAt },
    });
  } else {
    await prisma.rateLimitRecord.update({
      where: { key },
      data: { count: { increment: 1 } },
    });
  }
}

export async function resetRateLimit(key: string): Promise<void> {
  await prisma.rateLimitRecord.deleteMany({
    where: { key },
  }).catch(() => {});
}
