import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getCurrentSession } from "@/server/auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const sessionData = await getCurrentSession();
  if (!sessionData) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { id } = await params;

  // Comprobar membresía del usuario en la empresa solicitada
  const membership = await prisma.membership.findUnique({
    where: {
      userId_companyId: {
        userId: sessionData.user.id,
        companyId: id,
      },
    },
    include: {
      company: true,
    },
  });

  // Si no pertenece a la empresa, retornar 404 para no filtrar su existencia (CA-03.5)
  if (!membership || membership.status !== "ACTIVE") {
    return NextResponse.json({ error: "Empresa no encontrada" }, { status: 404 });
  }

  return NextResponse.json({
    company: membership.company,
    role: membership.role,
  });
}
