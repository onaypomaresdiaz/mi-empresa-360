import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getCurrentSession } from "@/server/auth";
import { ACTIVE_COMPANY_COOKIE, getUserCompanies } from "@/server/tenant";

const companyCreateSchema = z.object({
  name: z.string().min(2, "El nombre del negocio debe tener al menos 2 caracteres"),
  slug: z
    .string()
    .min(3, "El slug debe tener al menos 3 caracteres")
    .regex(/^[a-z0-9-]+$/, "El slug solo puede contener letras minúsculas, números y guiones"),
  currency: z.string().default("USD"),
  timezone: z.string().default("America/Bogota"),
});

export async function GET() {
  const sessionData = await getCurrentSession();
  if (!sessionData) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const companies = await getUserCompanies(sessionData.user.id);
  return NextResponse.json({ companies });
}

export async function POST(req: NextRequest) {
  try {
    const sessionData = await getCurrentSession();
    if (!sessionData) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const body = await req.json();
    const result = companyCreateSchema.safeParse(body);

    if (!result.success) {
      const slugErr = result.error.errors.find((e) => e.path.includes("slug"))?.message;
      return NextResponse.json(
        {
          error: "Datos de empresa inválidos",
          slugError: slugErr,
          details: result.error.errors,
        },
        { status: 400 }
      );
    }

    const { name, slug, currency, timezone } = result.data;
    const normalizedSlug = slug.toLowerCase().trim();

    // Comprobar unicidad de slug
    const existing = await prisma.company.findUnique({
      where: { slug: normalizedSlug },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: "El identificador de catálogo ya está en uso",
          slugError: "Este identificador ya ha sido registrado por otra empresa. Elija uno diferente.",
        },
        { status: 400 }
      );
    }

    const userId = sessionData.user.id;

    // Transacción ACID para creación de empresa, rol OWNER, categorías y auditoría
    const newCompany = await prisma.$transaction(async (tx) => {
      // 1. Crear empresa
      const company = await tx.company.create({
        data: {
          name: name.trim(),
          slug: normalizedSlug,
          currency,
          timezone,
        },
      });

      // 2. Asignar creador como OWNER
      await tx.membership.create({
        data: {
          userId,
          companyId: company.id,
          role: "OWNER",
          status: "ACTIVE",
          jobTitle: "Propietario / Fundador",
        },
      });

      // 3. Crear categorías financieras predeterminadas del sistema
      await tx.financialCategory.createMany({
        data: [
          { companyId: company.id, name: "Ventas", type: "INCOME", nature: "OPERATING", isSystem: true },
          { companyId: company.id, name: "Costo de Ventas", type: "EXPENSE", nature: "OPERATING", isSystem: true },
          { companyId: company.id, name: "Gastos Operativos", type: "EXPENSE", nature: "OPERATING", isSystem: false },
          { companyId: company.id, name: "Alquiler y Servicios", type: "EXPENSE", nature: "OPERATING", isSystem: false },
        ],
      });

      // 4. Asiento en registro de auditoría
      await tx.auditLog.create({
        data: {
          companyId: company.id,
          userId,
          action: "COMPANY_CREATED",
          entity: "Company",
          entityId: company.id,
          metadata: { name: company.name, slug: company.slug },
        },
      });

      return company;
    });

    // Establecer como empresa activa en cookie
    const response = NextResponse.json(
      {
        company: newCompany,
        redirectTo: "/app/dashboard",
      },
      { status: 201 }
    );

    response.cookies.set({
      name: ACTIVE_COMPANY_COOKIE,
      value: newCompany.id,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    console.error("Error al crear empresa:", error);
    return NextResponse.json(
      { error: "Error interno al crear la empresa" },
      { status: 500 }
    );
  }
}
