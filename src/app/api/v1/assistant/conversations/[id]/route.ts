import { NextRequest, NextResponse } from "next/server";
import { getTenantContext, hasPermission } from "@/server/tenant";
import {
  deleteUserConversation,
  getUserConversationById,
} from "@/server/ai/harness/service";
import { safeLogError } from "@/server/logger";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (!hasPermission(tenant.role, "assistant.use")) {
      return NextResponse.json({ error: "Sin permisos para el asistente" }, { status: 403 });
    }

    const { id } = await context.params;
    const conv = await getUserConversationById(tenant, id);
    if (!conv) {
      return NextResponse.json(
        { error: "Conversación no encontrada" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        conversation: {
          id: conv.id,
          title: conv.title,
          createdAt: conv.createdAt.toISOString(),
          updatedAt: conv.updatedAt.toISOString(),
          messages: conv.messages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            mode: m.mode,
            model: m.model,
            traceId: m.traceId,
            isRefusal: m.isRefusal,
            refusalReason: m.refusalReason,
            toolsUsed: Array.isArray(m.toolsUsed) ? m.toolsUsed : [],
            createdAt: m.createdAt.toISOString(),
          })),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    safeLogError("api.assistant.conversations.get_error", { error });
    return NextResponse.json(
      { error: "Error interno al obtener la conversación" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (!hasPermission(tenant.role, "assistant.use")) {
      return NextResponse.json({ error: "Sin permisos para el asistente" }, { status: 403 });
    }

    const { id } = await context.params;
    const deleted = await deleteUserConversation(tenant, id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Conversación no encontrada" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { deleted: true, id },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    safeLogError("api.assistant.conversations.delete_error", { error });
    return NextResponse.json(
      { error: "Error interno al eliminar la conversación" },
      { status: 500 }
    );
  }
}
