import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { isImageUrlOwnedByCompany, serializeProductForRole } from "@/server/catalog";

const createProductSchema = z.object({
  type: z.enum(["PRODUCT", "SERVICE"]).default("PRODUCT"),
  name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(150, "El nombre no puede superar 150 caracteres"),
  sku: z
    .string()
    .trim()
    .min(1, "El SKU es obligatorio")
    .max(60, "El SKU no puede superar 60 caracteres"),
  categoryId: z.string().trim().optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  price: z.coerce.number().gt(0, "El precio final debe ser mayor a 0"),
  cost: z.coerce.number().min(0, "El costo no puede ser negativo").default(0),
  taxRate: z.coerce
    .number()
    .min(0, "El impuesto no puede ser negativo")
    .max(1, "La tasa de impuesto debe estar entre 0 y 1 (ej. 0.16 para 16%)")
    .default(0.16),
  trackStock: z.boolean().default(true),
  minStock: z.coerce.number().int("El stock mínimo debe ser un número entero").min(0, "El stock mínimo no puede ser negativo").default(0),
  imageUrl: z.string().trim().optional().nullable(),
  isPublished: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "products.view")) {
      return NextResponse.json({ error: "Sin permisos para consultar el catálogo" }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const type = sp.get("type") || "ALL";
    const categoryId = sp.get("categoryId") || "ALL";
    const status = sp.get("status") || "active"; // active | inactive | all
    const published = sp.get("published") || "ALL"; // ALL | true | false
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "20", 10) || 20));

    const where: Prisma.ProductWhereInput = {
      companyId: tenant.companyId,
    };

    if (status === "active") where.isActive = true;
    else if (status === "inactive") where.isActive = false;

    if (type === "PRODUCT" || type === "SERVICE") {
      where.type = type;
    }

    if (categoryId && categoryId !== "ALL") {
      where.categoryId = categoryId;
    }

    if (published === "true") where.isPublished = true;
    else if (published === "false") where.isPublished = false;

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { sku: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }

    const [total, items] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return NextResponse.json({
      products: items.map((item) => serializeProductForRole(item, tenant.role)),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      role: tenant.role,
    });
  } catch (error) {
    console.error("Error al listar productos:", error);
    return NextResponse.json({ error: "Error interno al obtener el catálogo" }, { status: 500 });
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
        { error: "No dispone de permisos para crear productos o servicios" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = createProductSchema.safeParse(body);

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
          error: "Verifique los campos obligatorios y los valores numéricos",
          fieldErrors,
        },
        { status: 400 }
      );
    }

    const data = result.data;
    const normalizedSku = data.sku.trim();

    // Verificar imagen cross-tenant (CA-06.8)
    if (data.imageUrl && !isImageUrlOwnedByCompany(data.imageUrl, tenant.companyId)) {
      return NextResponse.json(
        { error: "Imagen no encontrada en el almacenamiento de esta empresa" },
        { status: 404 }
      );
    }

    // Verificar categoría perteneciente a la misma empresa
    let validCategoryId: string | null = null;
    if (data.categoryId) {
      const cat = await prisma.productCategory.findFirst({
        where: { id: data.categoryId, companyId: tenant.companyId },
      });
      if (!cat) {
        return NextResponse.json({ error: "Categoría no encontrada" }, { status: 404 });
      }
      validCategoryId = cat.id;
    }

    // Verificar SKU único dentro de la empresa (CA-06.3)
    const duplicateSku = await prisma.product.findUnique({
      where: {
        companyId_sku: {
          companyId: tenant.companyId,
          sku: normalizedSku,
        },
      },
    });

    if (duplicateSku) {
      return NextResponse.json(
        {
          error: `El SKU "${normalizedSku}" ya está registrado en esta empresa`,
          fieldErrors: { sku: `El SKU "${normalizedSku}" ya existe en esta empresa` },
        },
        { status: 409 }
      );
    }

    // CA-06.2: Servicios nunca tienen control de stock ni aparecen en inventario
    const isService = data.type === "SERVICE";
    const trackStock = isService ? false : data.trackStock;
    const minStock = isService || !trackStock ? 0 : data.minStock;

    // CA-06.1: Todo producto inicia con stock 0
    const created = await prisma.product.create({
      data: {
        companyId: tenant.companyId,
        categoryId: validCategoryId,
        type: data.type,
        name: data.name,
        sku: normalizedSku,
        description: data.description || null,
        price: new Prisma.Decimal(data.price.toFixed(2)),
        cost: new Prisma.Decimal(data.cost.toFixed(2)),
        taxRate: data.taxRate,
        trackStock,
        currentStock: 0,
        minStock,
        imageUrl: data.imageUrl || null,
        isPublished: data.isPublished,
        isActive: true,
      },
      include: {
        category: { select: { id: true, name: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "PRODUCT_CREATED",
        entity: "Product",
        entityId: created.id,
        metadata: {
          name: created.name,
          sku: created.sku,
          type: created.type,
          price: Number(created.price),
        },
      },
    });

    return NextResponse.json(
      {
        success: true,
        product: serializeProductForRole(created, tenant.role),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error al crear producto:", error);
    return NextResponse.json({ error: "Error interno al crear el producto" }, { status: 500 });
  }
}
