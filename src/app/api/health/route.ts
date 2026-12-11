import { NextResponse } from "next/server";
import { getEnv } from "@/server/env";
import { prisma } from "@/server/db";
import { installNetworkBlocker } from "@/server/network-blocker";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = getEnv();

  // Asegurar bloqueador activo si estamos en entorno test
  if (env.APP_ENV === "test") {
    installNetworkBlocker();
  }

  let dbStatus = "disconnected";
  try {
    // Comprobación de conectividad a PostgreSQL sin exponer datos
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = "connected";
  } catch (error) {
    dbStatus = "error";
  }

  const isHealthy = dbStatus === "connected";

  const responseBody = {
    status: isHealthy ? "healthy" : "degraded",
    environment: env.APP_ENV,
    database: dbStatus,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    service: "Mi Empresa 360",
    version: "1.0.0",
  };

  return NextResponse.json(responseBody, {
    status: isHealthy ? 200 : 503,
  });
}
