import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { InventoryMovementType, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import {
  InventoryError,
  getLowStockCount,
  registerInventoryMovement,
} from "@/server/inventory";

const createMovementSchema = z.object({
  productId: z.string().min(1, "Seleccione un producto"),
  type: z.enum(["ENTRY", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"], {
    errorMap: () => ({ message: "Tipo de movimiento inválido" }),
  }),
  quantity: z.coerce
    .number()
    .int("La cantidad debe ser un número entero")
    .gt(0, "La cantidad debe ser mayor a 0"),
  unitCost: z.coerce.number().min(0, "El costo unitario no puede ser negativo").optional().nullable(),
  reason: z.string().max(300, "El motivo no puede superar 300 caracteres").optional().nullable(),
});

// NOTA DE INMUTABILIDAD (CA-07.6):
// Este recurso solo expone GET (lectura del kárdex) y POST (creación atómica).
// No existen métodos PUT, PATCH ni DELETE para los movimientos de inventario.

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "inventory.view")) {
      return NextResponse.json({ error: "Sin permisos para consultar el kárdex" }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const productId = (sp.get("productId") || "").trim();
    const type = (sp.get("type") || "").trim();
    const dateFrom = (sp.get("dateFrom") || "").trim();
    const dateTo = (sp.get("dateTo") || "").trim();
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "50", 10) || 50));

    // Aislamiento multiempresa: si se filtra por un productId de otra empresa -> 404 (CA-07.8)
    if (productId && productId !== "ALL") {
      const owned = await prisma.product.findFirst({
        where: { id: productId, companyId: tenant.companyId },
        select: { id: true },
      });
      if (!owned) {
        return NextResponse.json({ error: "Producto no encontrado en esta empresa" }, { status: 404 });
      }
    }

    const where: Prisma.InventoryMovementWhereInput = {
      companyId: tenant.companyId,
    };

    if (productId && productId !== "ALL") {
      where.productId = productId;
    }

    const validTypes: InventoryMovementType[] = [
      "ENTRY",
      "ADJUSTMENT_IN",
      "ADJUSTMENT_OUT",
      "SALE",
      "SALE_VOID",
    ];
    if (type && type !== "ALL" && validTypes.includes(type as InventoryMovementType)) {
      where.type = type as InventoryMovementType;
    }

    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) {
        const from = new Date(dateFrom);
        if (!Number.isNaN(from.getTime())) {
          where.createdAt.gte = from;
        }
      }
      if (dateTo) {
        const to = new Date(dateTo);
        if (!Number.isNaN(to.getTime())) {
          // Incluir todo el día final si viene formato YYYY-MM-DD
          if (dateTo.length === 10) {
            to.setHours(23, 59, 59, 999);
          }
          where.createdAt.lte = to;
        }
      }
    }

    const [total, movements] = await Promise.all([
      prisma.inventoryMovement.count({ where }),
      prisma.inventoryMovement.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, sku: true } },
          user: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return NextResponse.json({
      movements: movements.map((m) => {
        const row: Record<string, unknown> = {
          id: m.id,
          productId: m.productId,
          productName: m.product.name,
          productSku: m.product.sku,
          type: m.type,
          quantity: m.quantity,
          resultingStock: m.resultingStock,
          reason: m.reason,
          referenceType: m.referenceType,
          referenceId: m.referenceId,
          userName: m.user.name,
          createdAt: m.createdAt.toISOString(),
        };
        if (tenant.role !== "SELLER") {
          row.unitCost = m.unitCost !== null ? Number(m.unitCost) : null;
        }
        return row;
      }),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    console.error("Error al consultar movimientos de inventario:", error);
    return NextResponse.json({ error: "Error interno al obtener el kárdex" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // CA-07.8: Solo OWNER, ADMIN y WAREHOUSE pueden registrar movimientos (SELLER -> 403)
    if (!hasPermission(tenant.role, "inventory.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para registrar movimientos de inventario" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = createMovementSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          error: result.error.errors[0]?.message || "Datos de movimiento inválidos",
          details: result.error.errors,
        },
        { status: 400 }
      );
    }

    const data = result.data;
    const outcome = await registerInventoryMovement({
      companyId: tenant.companyId,
      userId: tenant.userId,
      productId: data.productId,
      type: data.type,
      quantity: data.quantity,
      unitCost: data.unitCost ?? null,
      reason: data.reason ?? null,
    });

    const lowStockCount = await getLowStockCount(tenant.companyId);

    return NextResponse.json(
      {
        success: true,
        ...outcome,
        lowStockCount,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof InventoryError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error al registrar movimiento de inventario:", error);
    return NextResponse.json(
      { error: "Error interno al registrar el movimiento" },
      { status: 500 }
    );
  }
}
