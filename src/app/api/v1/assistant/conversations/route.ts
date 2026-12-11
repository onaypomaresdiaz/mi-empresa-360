import { NextResponse } from "next/server";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { listUserConversations } from "@/server/ai/harness/service";
import { safeLogError } from "@/server/logger";

export async function GET() {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (!hasPermission(tenant.role, "assistant.use")) {
      return NextResponse.json({ error: "Sin permisos para el asistente" }, { status: 403 });
    }

    const conversations = await listUserConversations(tenant);
    return NextResponse.json(
      {
        conversations: conversations.map((c) => ({
          id: c.id,
          title: c.title,
          messageCount: c._count.messages,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        })),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    safeLogError("api.assistant.conversations.list_error", { error });
    return NextResponse.json(
      { error: "Error interno al cargar conversaciones del asistente" },
      { status: 500 }
    );
  }
}
