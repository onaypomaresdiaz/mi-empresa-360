import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

const inviteSchema = z.object({
  email: z.string().email("Ingrese un correo electrónico válido"),
  role: z.enum(["ADMIN", "SELLER", "WAREHOUSE"], {
    errorMap: () => ({ message: "Rol inválido. Elija Administrador, Vendedor o Almacén" }),
  }),
});

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // 1. Verificación de permiso team.manage
    if (!hasPermission(tenant.role, "team.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para invitar empleados" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = inviteSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Datos de invitación inválidos", details: result.error.errors },
        { status: 400 }
      );
    }

    const { email, role } = result.data;
    const normalizedEmail = email.toLowerCase().trim();

    // 2. Comprobar si ya es miembro activo de esta empresa
    const existingMembership = await prisma.membership.findFirst({
      where: {
        companyId: tenant.companyId,
        user: { email: normalizedEmail },
        status: "ACTIVE",
      },
    });

    if (existingMembership) {
      return NextResponse.json(
        { error: "El usuario ya es un miembro activo del equipo de esta empresa" },
        { status: 400 }
      );
    }

    // 3. Generar token criptográfico único y calcular su hash sha256 (CA-05.1)
    const rawToken = crypto.randomBytes(24).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 días de validez

    // Revocar invitaciones pendientes previas para este mismo correo en esta empresa
    await prisma.invitation.updateMany({
      where: {
        companyId: tenant.companyId,
        email: normalizedEmail,
        status: "PENDING",
      },
      data: { status: "REVOKED" },
    });

    // 4. Guardar invitación únicamente con el tokenHash en la BD (CA-05.1)
    const invitation = await prisma.invitation.create({
      data: {
        companyId: tenant.companyId,
        email: normalizedEmail,
        role,
        tokenHash,
        expiresAt,
        invitedById: tenant.userId,
      },
    });

    // 5. Registrar en Auditoría (CA-05.8)
    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "INVITATION_CREATED",
        entity: "Invitation",
        entityId: invitation.id,
        metadata: {
          email: normalizedEmail,
          role,
          expiresAt,
        },
      },
    });

    // Construir enlace de un solo uso con el token en claro (solo visible aquí)
    const origin = req.nextUrl.origin || process.env.APP_URL || "http://localhost:3000";
    const inviteUrl = `${origin}/invitacion/${rawToken}`;

    return NextResponse.json(
      {
        success: true,
        invitation: {
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          status: invitation.status,
          expiresAt: invitation.expiresAt,
          invitationLink: inviteUrl,
        },
        inviteUrl,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error al emitir invitación:", error);
    return NextResponse.json(
      { error: "Error interno al generar la invitación" },
      { status: 500 }
    );
  }
}
