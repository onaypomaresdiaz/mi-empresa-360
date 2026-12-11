import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/server/env";
import {
  getOutgoingAttemptsStats,
  resetOutgoingAttemptsStats,
  installNetworkBlocker,
} from "@/server/network-blocker";
import { clearSanitizedLogs, getRecentSanitizedLogs } from "@/server/logger";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const env = getEnv();
  // Solo accesible en entorno de test; 404 en cualquier otro
  if (env.APP_ENV !== "test") {
    return new NextResponse(null, { status: 404 });
  }

  installNetworkBlocker();

  const searchParams = req.nextUrl.searchParams;
  const action = searchParams.get("action");

  // Simular un intento de llamada saliente para verificar el bloqueador
  if (action === "simulate-outgoing") {
    try {
      await fetch("https://api.external-service-test.com/v1/ping");
    } catch (e) {
      // Esperado: el bloqueador intercepta y lanza error
    }
  }

  if (action === "reset") {
    resetOutgoingAttemptsStats();
  }

  if (action === "logs") {
    return NextResponse.json({ logs: getRecentSanitizedLogs() });
  }

  if (action === "reset-logs") {
    clearSanitizedLogs();
    return NextResponse.json({ cleared: true });
  }

  return NextResponse.json(getOutgoingAttemptsStats());
}
