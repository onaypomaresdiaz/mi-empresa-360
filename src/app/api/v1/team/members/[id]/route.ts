import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

const updateMemberSchema = z.object({
  role: z.enum(["OWNER", "ADMIN", "SELLER", "WAREHOUSE"]).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  jobTitle: z.string().max(100).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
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
        { error: "No dispone de permisos para gestionar miembros del equipo" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const targetMembership = await prisma.membership.findFirst({
      where: {
        id,
        companyId: tenant.companyId,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!targetMembership) {
      return NextResponse.json(
        { error: "Miembro no encontrado en esta empresa" },
        { status: 404 }
      );
    }

    const body = await req.json();
    const result = updateMemberSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Datos de actualización inválidos", details: result.error.errors },
        { status: 400 }
      );
    }

    const { role: newRole, status: newStatus, jobTitle } = result.data;

    // CA-05.5: Jerarquía de permisos
    // Si quien llama es ADMIN:
    // 1. No puede modificar ni desactivar al OWNER
    if (tenant.role === "ADMIN" && targetMembership.role === "OWNER") {
      return NextResponse.json(
        { error: "Un Administrador no puede modificar ni desactivar al Propietario" },
        { status: 403 }
      );
    }

    // 2. No puede promover a nadie al rol OWNER
    if (tenant.role === "ADMIN" && newRole === "OWNER") {
      return NextResponse.json(
        { error: "Un Administrador no tiene autorización para asignar el rol de Propietario" },
        { status: 403 }
      );
    }

    // Si el usuario intenta desactivarse a sí mismo o cambiar su propio rol siendo el único OWNER
    if (targetMembership.userId === tenant.userId && targetMembership.role === "OWNER") {
      if (newStatus === "INACTIVE" || (newRole && newRole !== "OWNER")) {
        const activeOwnersCount = await prisma.membership.count({
          where: {
            companyId: tenant.companyId,
            role: "OWNER",
            status: "ACTIVE",
          },
        });

        if (activeOwnersCount <= 1) {
          return NextResponse.json(
            { error: "No se puede degradar o desactivar al único Propietario activo de la empresa" },
            { status: 400 }
          );
        }
      }
    }

    const dataToUpdate: Record<string, unknown> = {};
    if (newRole !== undefined) dataToUpdate.role = newRole;
    if (newStatus !== undefined) dataToUpdate.status = newStatus;
    if (jobTitle !== undefined) dataToUpdate.jobTitle = jobTitle;

    const updated = await prisma.membership.update({
      where: { id },
      data: dataToUpdate,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    // Auditoría (CA-05.8)
    if (newRole && newRole !== targetMembership.role) {
      await prisma.auditLog.create({
        data: {
          companyId: tenant.companyId,
          userId: tenant.userId,
          action: "MEMBER_ROLE_UPDATED",
          entity: "Membership",
          entityId: id,
          metadata: {
            targetUserId: targetMembership.userId,
            targetEmail: targetMembership.user.email,
            previousRole: targetMembership.role,
            newRole,
          },
        },
      });
    }

    if (newStatus && newStatus !== targetMembership.status) {
      await prisma.auditLog.create({
        data: {
          companyId: tenant.companyId,
          userId: tenant.userId,
          action: newStatus === "INACTIVE" ? "MEMBER_DEACTIVATED" : "MEMBER_ACTIVATED",
          entity: "Membership",
          entityId: id,
          metadata: {
            targetUserId: targetMembership.userId,
            targetEmail: targetMembership.user.email,
            previousStatus: targetMembership.status,
            newStatus,
          },
        },
      });
    }

    return NextResponse.json({
      success: true,
      member: {
        id: updated.id,
        userId: updated.userId,
        name: updated.user.name,
        email: updated.user.email,
        role: updated.role,
        status: updated.status,
        jobTitle: updated.jobTitle,
      },
    });
  } catch (error) {
    console.error("Error updating team member:", error);
    return NextResponse.json(
      { error: "Error interno al actualizar el miembro del equipo" },
      { status: 500 }
    );
  }
}
