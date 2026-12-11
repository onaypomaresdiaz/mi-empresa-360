import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import {
  verifyPassword,
  createSession,
  checkRateLimit,
  incrementRateLimit,
  resetRateLimit,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_DAYS,
} from "@/server/auth";

const loginSchema = z.object({
  email: z.string().email("Ingrese un correo válido"),
  password: z.string().min(1, "Ingrese su contraseña"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = loginSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Credenciales incompletas o formato inválido" },
        { status: 400 }
      );
    }

    const { email, password } = result.data;
    const normalizedEmail = email.toLowerCase().trim();
    const clientIp = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "127.0.0.1";
    const rateLimitKey = `login:${clientIp}:${normalizedEmail}`;

    // 1. Comprobar limitación de intentos (5 intentos en 60 segundos)
    const isAllowed = await checkRateLimit(rateLimitKey, 5, 60);
    if (!isAllowed) {
      return NextResponse.json(
        {
          error: "Demasiados intentos fallidos. Por seguridad, intente de nuevo en un minuto.",
        },
        { status: 429 }
      );
    }

    // 2. Buscar usuario y cuenta de credenciales
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        accounts: {
          where: { providerId: "credentials" },
        },
        memberships: {
          where: { status: "ACTIVE" },
        },
      },
    });

    const account = user?.accounts[0];
    const passwordValid =
      account && account.password ? verifyPassword(password, account.password) : false;

    if (!user || !passwordValid) {
      await incrementRateLimit(rateLimitKey, 60);
      return NextResponse.json(
        { error: "Credenciales incorrectas. Verifique su correo y contraseña." },
        { status: 401 }
      );
    }

    // 3. Éxito: limpiar limitador y crear sesión
    await resetRateLimit(rateLimitKey);

    const token = await createSession(
      user.id,
      clientIp,
      req.headers.get("user-agent") || undefined
    );

    const hasCompanies = user.memberships.length > 0;
    const redirectTo = hasCompanies ? "/app/dashboard" : "/app/onboarding";

    const response = NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      redirectTo,
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_DURATION_DAYS * 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    console.error("Error en login:", error);
    return NextResponse.json(
      { error: "Error interno al procesar el inicio de sesión" },
      { status: 500 }
    );
  }
}
