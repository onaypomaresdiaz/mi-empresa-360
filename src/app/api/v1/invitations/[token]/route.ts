import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/server/db";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    if (!token || typeof token !== "string" || token.length < 10) {
      return NextResponse.json(
        { error: "Token de invitación no válido" },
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
            slug: true,
            logoUrl: true,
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
      const message =
        invitation.status === "ACCEPTED"
          ? "Esta invitación ya ha sido aceptada"
          : "Esta invitación ha sido revocada";
      return NextResponse.json({ error: message, status: invitation.status }, { status: 400 });
    }

    if (invitation.expiresAt.getTime() < Date.now()) {
      return NextResponse.json(
        { error: "Esta invitación ha expirado", status: "EXPIRED" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      valid: true,
      email: invitation.email,
      role: invitation.role,
      company: {
        id: invitation.company.id,
        name: invitation.company.name,
        slug: invitation.company.slug,
        logoUrl: invitation.company.logoUrl,
      },
      expiresAt: invitation.expiresAt,
    });
  } catch (error) {
    console.error("Error fetching invitation details:", error);
    return NextResponse.json(
      { error: "Error interno al verificar la invitación" },
      { status: 500 }
    );
  }
}
