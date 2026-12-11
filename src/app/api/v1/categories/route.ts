import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre de la categoría debe tener al menos 2 caracteres")
    .max(80, "El nombre de la categoría no puede superar 80 caracteres"),
});

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "products.view")) {
      return NextResponse.json({ error: "Sin permisos para consultar categorías" }, { status: 403 });
    }

    const includeInactive = req.nextUrl.searchParams.get("includeInactive") === "true";

    const categories = await prisma.productCategory.findMany({
      where: {
        companyId: tenant.companyId,
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: {
        _count: {
          select: { products: { where: { isActive: true } } },
        },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        isActive: c.isActive,
        productCount: c._count.products,
        createdAt: c.createdAt,
      })),
    });
  } catch (error) {
    console.error("Error al listar categorías:", error);
    return NextResponse.json({ error: "Error interno al obtener categorías" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "products.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para gestionar categorías" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = createCategorySchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.errors[0]?.message || "Datos inválidos", details: result.error.errors },
        { status: 400 }
      );
    }

    const { name } = result.data;

    // Verificar duplicado en la misma empresa (insensible a mayúsculas/minúsculas)
    const existing = await prisma.productCategory.findFirst({
      where: {
        companyId: tenant.companyId,
        name: { equals: name, mode: "insensitive" },
      },
    });

    if (existing) {
      if (!existing.isActive) {
        const reactivated = await prisma.productCategory.update({
          where: { id: existing.id },
          data: { isActive: true, name },
        });
        return NextResponse.json(
          {
            success: true,
            category: {
              id: reactivated.id,
              name: reactivated.name,
              isActive: reactivated.isActive,
              productCount: 0,
            },
          },
          { status: 201 }
        );
      }

      return NextResponse.json(
        { error: "Ya existe una categoría con ese nombre en esta empresa" },
        { status: 409 }
      );
    }

    const category = await prisma.productCategory.create({
      data: {
        companyId: tenant.companyId,
        name,
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "CATEGORY_CREATED",
        entity: "ProductCategory",
        entityId: category.id,
        metadata: { name: category.name },
      },
    });

    return NextResponse.json(
      {
        success: true,
        category: {
          id: category.id,
          name: category.name,
          isActive: category.isActive,
          productCount: 0,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error al crear categoría:", error);
    return NextResponse.json({ error: "Error interno al crear categoría" }, { status: 500 });
  }
}
