import { NextRequest, NextResponse } from "next/server";

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const sessionToken = req.cookies.get("session_token")?.value;

  // 1. Proteger rutas de páginas privadas /app/*
  if (pathname.startsWith("/app")) {
    if (!sessionToken) {
      const loginUrl = new URL("/ingresar", req.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  // 2. Proteger APIs privadas /api/v1/* (excepto auth pública, catálogo/pedidos públicos, webhooks y medios públicos)
  if (pathname.startsWith("/api/v1")) {
    const isPublicRoute =
      pathname.startsWith("/api/v1/auth/login") ||
      pathname.startsWith("/api/v1/auth/register") ||
      pathname.startsWith("/api/v1/public/") ||
      pathname.startsWith("/api/v1/webhooks/") ||
      (req.method === "GET" && pathname.startsWith("/api/v1/storage/"));

    if (!isPublicRoute && !sessionToken) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/api/v1/:path*"],
};
