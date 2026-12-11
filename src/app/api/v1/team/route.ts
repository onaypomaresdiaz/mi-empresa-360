import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

export async function GET() {
  const tenant = await getTenantContext();
  if (!tenant) {
    return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
  }

  // 1. Verificar permiso team.manage (OWNER o ADMIN)
  if (!hasPermission(tenant.role, "team.manage")) {
    return NextResponse.json(
      { error: "No dispone de permisos para gestionar el equipo" },
      { status: 403 }
    );
  }

  // 2. Obtener miembros actuales de la empresa activa
  const members = await prisma.membership.findMany({
    where: { companyId: tenant.companyId },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  // 3. Obtener invitaciones pendientes
  const pendingInvitations = await prisma.invitation.findMany({
    where: {
      companyId: tenant.companyId,
      status: "PENDING",
      expiresAt: { gt: new Date() },
    },
    include: {
      invitedBy: {
        select: {
          name: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      status: m.status,
      jobTitle: m.jobTitle,
      createdAt: m.createdAt,
    })),
    invitations: pendingInvitations.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      status: i.status,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
      invitedBy: i.invitedBy.name,
    })),
    currentRole: tenant.role,
    currentUserId: tenant.userId,
  });
}
