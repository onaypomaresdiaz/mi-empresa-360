import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getCurrentSession } from "@/server/auth";
import { ACTIVE_COMPANY_COOKIE } from "@/server/tenant";

const activeSchema = z.object({
  companyId: z.string().min(1, "Identificador de empresa requerido"),
});

export async function POST(req: NextRequest) {
  try {
    const sessionData = await getCurrentSession();
    if (!sessionData) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const body = await req.json();
    const result = activeSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    const { companyId } = result.data;
    const userId = sessionData.user.id;

    // Verificar si el usuario tiene membresía activa en la empresa
    const membership = await prisma.membership.findUnique({
      where: {
        userId_companyId: {
          userId,
          companyId,
        },
      },
      include: {
        company: true,
      },
    });

    if (!membership || membership.status !== "ACTIVE") {
      // Registrar intento no autorizado en auditoría (CA-03.4)
      const targetCompany = await prisma.company.findUnique({ where: { id: companyId } });
      if (targetCompany) {
        await prisma.auditLog.create({
          data: {
            companyId: targetCompany.id,
            userId,
            action: "UNAUTHORIZED_ACCESS_ATTEMPT",
            entity: "Company",
            entityId: companyId,
            metadata: {
              reason: "Attempted to activate company without active membership",
              ip: req.headers.get("x-forwarded-for") || "unknown",
            },
          },
        }).catch(() => {});
      }

      // 404 para aislar empresas no autorizadas (CA-03.4)
      return NextResponse.json(
        { error: "Empresa no encontrada o sin membresía activa" },
        { status: 404 }
      );
    }

    const response = NextResponse.json({
      success: true,
      company: membership.company,
      role: membership.role,
    });

    response.cookies.set({
      name: ACTIVE_COMPANY_COOKIE,
      value: membership.company.id,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    console.error("Error al cambiar empresa activa:", error);
    return NextResponse.json(
      { error: "Error interno al alternar empresa activa" },
      { status: 500 }
    );
  }
}
