import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/server/db";
import { getCurrentSession } from "@/server/auth";
import { ACTIVE_COMPANY_COOKIE } from "@/server/tenant";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json(
        { error: "Debe iniciar sesión para aceptar una invitación" },
        { status: 401 }
      );
    }

    const { token } = await params;
    if (!token || typeof token !== "string") {
      return NextResponse.json(
        { error: "Token de invitación inválido" },
        { status: 400 }
      );
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

    const invitation = await prisma.invitation.findUnique({
      where: { tokenHash },
      include: {
        company: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!invitation) {
      return NextResponse.json(
        { error: "Invitación no encontrada o enlace inválido" },
        { status: 404 }
      );
    }

    if (invitation.status !== "PENDING") {
      return NextResponse.json(
        { error: "Esta invitación ya no está pendiente" },
        { status: 400 }
      );
    }

    if (invitation.expiresAt.getTime() < Date.now()) {
      return NextResponse.json(
        { error: "Esta invitación ha expirado" },
        { status: 400 }
      );
    }

    // CA-05.3: El correo de la sesión debe coincidir exactamente con el correo invitado
    const userEmail = session.user.email.toLowerCase().trim();
    const targetEmail = invitation.email.toLowerCase().trim();

    if (userEmail !== targetEmail) {
      return NextResponse.json(
        {
          error: `Este enlace de invitación está asignado al correo ${invitation.email}. Ha iniciado sesión como ${session.user.email}. Por favor ingrese con la cuenta correcta.`,
        },
        { status: 400 }
      );
    }

    // Aceptar en transacción atómica
    await prisma.$transaction(async (tx) => {
      // 1. Marcar invitación como aceptada
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: "ACCEPTED" },
      });

      // 2. Crear o actualizar membresía
      const existingMembership = await tx.membership.findUnique({
        where: {
          userId_companyId: {
            userId: session.user.id,
            companyId: invitation.companyId,
          },
        },
      });

      if (existingMembership) {
        await tx.membership.update({
          where: { id: existingMembership.id },
          data: {
            role: invitation.role,
            status: "ACTIVE",
          },
        });
      } else {
        await tx.membership.create({
          data: {
            userId: session.user.id,
            companyId: invitation.companyId,
            role: invitation.role,
            status: "ACTIVE",
          },
        });
      }

      // 3. Registrar en Auditoría (CA-05.8)
      await tx.auditLog.create({
        data: {
          companyId: invitation.companyId,
          userId: session.user.id,
          action: "INVITATION_ACCEPTED",
          entity: "Invitation",
          entityId: invitation.id,
          metadata: {
            email: userEmail,
            role: invitation.role,
          },
        },
      });
    });

    // Establecer la nueva empresa como activa en la cookie
    const cookieStore = await cookies();
    cookieStore.set(ACTIVE_COMPANY_COOKIE, invitation.companyId, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 30 * 24 * 60 * 60, // 30 días
    });

    return NextResponse.json({
      success: true,
      companyId: invitation.companyId,
      companyName: invitation.company.name,
      role: invitation.role,
    });
  } catch (error) {
    console.error("Error accepting invitation:", error);
    return NextResponse.json(
      { error: "Error interno al procesar la aceptación de la invitación" },
      { status: 500 }
    );
  }
}
