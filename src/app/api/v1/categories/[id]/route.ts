import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

const updateCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(80, "El nombre no puede superar 80 caracteres")
    .optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "products.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para modificar categorías" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const existing = await prisma.productCategory.findFirst({
      where: { id, companyId: tenant.companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Categoría no encontrada" }, { status: 404 });
    }

    const body = await req.json();
    const result = updateCategorySchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.errors[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const { name, isActive } = result.data;

    if (name && name.toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await prisma.productCategory.findFirst({
        where: {
          companyId: tenant.companyId,
          id: { not: id },
          name: { equals: name, mode: "insensitive" },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: "Ya existe otra categoría con ese nombre" },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.productCategory.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: isActive === false ? "CATEGORY_DEACTIVATED" : "CATEGORY_UPDATED",
        entity: "ProductCategory",
        entityId: updated.id,
        metadata: { previousName: existing.name, name: updated.name, isActive: updated.isActive },
      },
    });

    return NextResponse.json({
      success: true,
      category: {
        id: updated.id,
        name: updated.name,
        isActive: updated.isActive,
      },
    });
  } catch (error) {
    console.error("Error al actualizar categoría:", error);
    return NextResponse.json({ error: "Error interno al actualizar categoría" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "products.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para desactivar categorías" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const existing = await prisma.productCategory.findFirst({
      where: { id, companyId: tenant.companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Categoría no encontrada" }, { status: 404 });
    }

    const updated = await prisma.productCategory.update({
      where: { id },
      data: { isActive: false },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "CATEGORY_DEACTIVATED",
        entity: "ProductCategory",
        entityId: updated.id,
        metadata: { name: updated.name },
      },
    });

    return NextResponse.json({ success: true, category: { id: updated.id, isActive: false } });
  } catch (error) {
    console.error("Error al desactivar categoría:", error);
    return NextResponse.json({ error: "Error interno al desactivar categoría" }, { status: 500 });
  }
}
