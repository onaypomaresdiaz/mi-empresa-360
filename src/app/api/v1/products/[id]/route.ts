import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { isImageUrlOwnedByCompany, serializeProductForRole } from "@/server/catalog";

const updateProductSchema = z.object({
  type: z.enum(["PRODUCT", "SERVICE"]).optional(),
  name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(150, "El nombre no puede superar 150 caracteres")
    .optional(),
  sku: z
    .string()
    .trim()
    .min(1, "El SKU es obligatorio")
    .max(60, "El SKU no puede superar 60 caracteres")
    .optional(),
  categoryId: z.string().trim().optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  price: z.coerce.number().gt(0, "El precio final debe ser mayor a 0").optional(),
  cost: z.coerce.number().min(0, "El costo no puede ser negativo").optional(),
  taxRate: z.coerce.number().min(0).max(1).optional(),
  trackStock: z.boolean().optional(),
  minStock: z.coerce.number().int().min(0, "El stock mínimo no puede ser negativo").optional(),
  imageUrl: z.string().trim().optional().nullable(),
  isPublished: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "products.view")) {
      return NextResponse.json({ error: "Sin permisos para consultar productos" }, { status: 403 });
    }

    const { id } = await params;

    // Aislamiento estricto: si pertenece a otra empresa retorna 404 (CA-06.8)
    const product = await prisma.product.findFirst({
      where: {
        id,
        companyId: tenant.companyId,
      },
      include: {
        category: { select: { id: true, name: true } },
      },
    });

    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    return NextResponse.json({
      product: serializeProductForRole(product, tenant.role),
    });
  } catch (error) {
    console.error("Error al consultar producto:", error);
    return NextResponse.json({ error: "Error interno al obtener el producto" }, { status: 500 });
  }
}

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
        { error: "No dispone de permisos para modificar productos o servicios" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const existing = await prisma.product.findFirst({
      where: {
        id,
        companyId: tenant.companyId,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    const body = await req.json();
    const result = updateProductSchema.safeParse(body);

    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of result.error.errors) {
        const key = String(issue.path[0] || "general");
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return NextResponse.json(
        {
          error: "Verifique los campos ingresados",
          fieldErrors,
        },
        { status: 400 }
      );
    }

    const data = result.data;

    // Verificar imagen cross-tenant (CA-06.8)
    if (data.imageUrl && !isImageUrlOwnedByCompany(data.imageUrl, tenant.companyId)) {
      return NextResponse.json(
        { error: "Imagen no encontrada en el almacenamiento de esta empresa" },
        { status: 404 }
      );
    }

    // Verificar categoría si fue enviada
    if (data.categoryId) {
      const cat = await prisma.productCategory.findFirst({
        where: { id: data.categoryId, companyId: tenant.companyId },
      });
      if (!cat) {
        return NextResponse.json({ error: "Categoría no encontrada" }, { status: 404 });
      }
    }

    // Verificar unicidad de SKU si cambió
    if (data.sku && data.sku !== existing.sku) {
      const duplicate = await prisma.product.findUnique({
        where: {
          companyId_sku: {
            companyId: tenant.companyId,
            sku: data.sku,
          },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          {
            error: `El SKU "${data.sku}" ya está registrado en esta empresa`,
            fieldErrors: { sku: `El SKU "${data.sku}" ya existe en esta empresa` },
          },
          { status: 409 }
        );
      }
    }

    const nextType = data.type ?? existing.type;
    const isService = nextType === "SERVICE";
    const nextTrackStock = isService ? false : (data.trackStock ?? existing.trackStock);
    const nextMinStock = isService || !nextTrackStock ? 0 : (data.minStock ?? existing.minStock);

    const updated = await prisma.product.update({
      where: { id },
      data: {
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.sku !== undefined ? { sku: data.sku } : {}),
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId || null } : {}),
        ...(data.description !== undefined ? { description: data.description || null } : {}),
        ...(data.price !== undefined ? { price: new Prisma.Decimal(data.price.toFixed(2)) } : {}),
        ...(data.cost !== undefined ? { cost: new Prisma.Decimal(data.cost.toFixed(2)) } : {}),
        ...(data.taxRate !== undefined ? { taxRate: data.taxRate } : {}),
        trackStock: nextTrackStock,
        minStock: nextMinStock,
        ...(data.imageUrl !== undefined ? { imageUrl: data.imageUrl || null } : {}),
        ...(data.isPublished !== undefined ? { isPublished: data.isPublished } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
      include: {
        category: { select: { id: true, name: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: data.isActive === false ? "PRODUCT_DEACTIVATED" : "PRODUCT_UPDATED",
        entity: "Product",
        entityId: updated.id,
        metadata: {
          name: updated.name,
          sku: updated.sku,
          isActive: updated.isActive,
        },
      },
    });

    return NextResponse.json({
      success: true,
      product: serializeProductForRole(updated, tenant.role),
    });
  } catch (error) {
    console.error("Error al actualizar producto:", error);
    return NextResponse.json({ error: "Error interno al actualizar el producto" }, { status: 500 });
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
        { error: "No dispone de permisos para desactivar productos" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const existing = await prisma.product.findFirst({
      where: { id, companyId: tenant.companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    // CA-06.6: Desactivación lógica preservando historial comercial
    await prisma.product.update({
      where: { id },
      data: { isActive: false },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "PRODUCT_DEACTIVATED",
        entity: "Product",
        entityId: id,
        metadata: { name: existing.name, sku: existing.sku },
      },
    });

    return NextResponse.json({ success: true, id, isActive: false });
  } catch (error) {
    console.error("Error al desactivar producto:", error);
    return NextResponse.json({ error: "Error interno al desactivar el producto" }, { status: 500 });
  }
}
