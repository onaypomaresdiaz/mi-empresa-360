import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { ensureDefaultFinancialCategories } from "@/server/finance";

const createCategorySchema = z.object({
  name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres").max(80),
  type: z.enum(["INCOME", "EXPENSE"]),
  nature: z.enum(["OPERATING", "INVENTORY_PURCHASE", "OTHER"]).default("OPERATING"),
});

export async function GET() {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "finance.view")) {
      return NextResponse.json(
        { error: "No dispone de permisos para consultar categorías financieras" },
        { status: 403 }
      );
    }

    const categories = await ensureDefaultFinancialCategories(tenant.companyId);

    return NextResponse.json({
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        nature: c.nature,
        isSystem: c.isSystem,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error al listar categorías financieras:", error);
    return NextResponse.json(
      { error: "Error interno al consultar categorías financieras" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "finance.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para administrar categorías financieras" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = createCategorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Datos de categoría inválidos" },
        { status: 400 }
      );
    }

    const { name, type, nature } = parsed.data;

    const duplicate = await prisma.financialCategory.findFirst({
      where: {
        companyId: tenant.companyId,
        type,
        name: { equals: name, mode: "insensitive" },
      },
    });

    if (duplicate) {
      return NextResponse.json(
        { error: `Ya existe una categoría "${name}" para este tipo de movimiento` },
        { status: 409 }
      );
    }

    const created = await prisma.financialCategory.create({
      data: {
        companyId: tenant.companyId,
        name,
        type,
        nature,
        isSystem: false,
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "FINANCE_CATEGORY_CREATED",
        entity: "FinancialCategory",
        entityId: created.id,
        metadata: { name, type, nature },
      },
    });

    return NextResponse.json(
      {
        success: true,
        category: {
          id: created.id,
          name: created.name,
          type: created.type,
          nature: created.nature,
          isSystem: created.isSystem,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error al crear categoría financiera:", error);
    return NextResponse.json(
      { error: "Error interno al crear categoría financiera" },
      { status: 500 }
    );
  }
}
