import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json(
        { error: "Empresa no encontrada o sesión inválida" },
        { status: 404 }
      );
    }

    if (!hasPermission(tenant.role, "team.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para gestionar invitaciones" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const invitation = await prisma.invitation.findFirst({
      where: {
        id,
        companyId: tenant.companyId,
      },
    });

    if (!invitation) {
      return NextResponse.json(
        { error: "Invitación no encontrada" },
        { status: 404 }
      );
    }

    const updated = await prisma.invitation.update({
      where: { id },
      data: { status: "REVOKED" },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "INVITATION_REVOKED",
        entity: "Invitation",
        entityId: id,
        metadata: {
          email: invitation.email,
          role: invitation.role,
        },
      },
    });

    return NextResponse.json({
      success: true,
      invitation: {
        id: updated.id,
        status: updated.status,
      },
    });
  } catch (error) {
    console.error("Error revoking invitation:", error);
    return NextResponse.json(
      { error: "Error interno al revocar la invitación" },
      { status: 500 }
    );
  }
}
