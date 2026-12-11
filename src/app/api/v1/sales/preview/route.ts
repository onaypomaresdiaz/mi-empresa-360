import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import {
  calculateCartTotals,
  validateDiscountLimits,
  type CartLineInput,
} from "@/lib/sales-calculator";

const previewItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.coerce.number().int().gt(0, "La cantidad debe ser mayor a 0"),
  discountType: z.enum(["PERCENT", "AMOUNT"]).default("PERCENT"),
  discountValue: z.coerce.number().min(0, "El descuento no puede ser negativo").default(0),
});

const previewSchema = z.object({
  items: z.array(previewItemSchema).default([]),
  globalDiscountType: z.enum(["PERCENT", "AMOUNT"]).default("PERCENT"),
  globalDiscountValue: z.coerce.number().min(0, "El descuento global no puede ser negativo").default(0),
  customerId: z.string().trim().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // CA-09.8: Almacén (WAREHOUSE) no tiene permiso sales.create -> 403
    if (!hasPermission(tenant.role, "sales.create")) {
      return NextResponse.json(
        { error: "No dispone de permisos para operar el Punto de Venta" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = previewSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        {
          error: result.error.errors[0]?.message || "Datos del carrito inválidos",
          details: result.error.errors,
        },
        { status: 400 }
      );
    }

    const { items, globalDiscountType, globalDiscountValue, customerId } = result.data;

    // Verificar cliente si se proporcionó (aislamiento multiempresa -> 404)
    if (customerId) {
      const cust = await prisma.customer.findFirst({
        where: { id: customerId, companyId: tenant.companyId, isActive: true },
        select: { id: true },
      });
      if (!cust) {
        return NextResponse.json(
          { error: "Cliente no encontrado o inactivo en esta empresa" },
          { status: 404 }
        );
      }
    }

    if (items.length === 0) {
      const emptyCalc = calculateCartTotals({ lines: [] });
      return NextResponse.json({
        preview: emptyCalc,
        discountAllowed: true,
        maxSellerDiscount: tenant.company.maxSellerDiscount,
        canOverrideDiscount: hasPermission(tenant.role, "sales.discount_override"),
      });
    }

    // Consolidar cantidades por productId por si vienen líneas duplicadas
    const productIds = Array.from(new Set(items.map((i) => i.productId)));
    const dbProducts = await prisma.product.findMany({
      where: {
        id: { in: productIds },
        companyId: tenant.companyId,
        isActive: true,
      },
      select: {
        id: true,
        sku: true,
        name: true,
        type: true,
        price: true,
        taxRate: true,
        trackStock: true,
        currentStock: true,
      },
    });

    const productMap = new Map(dbProducts.map((p) => [p.id, p]));
    const stockRequestedByProduct = new Map<string, number>();

    const lineInputs: CartLineInput[] = [];
    for (const item of items) {
      const prod = productMap.get(item.productId);
      if (!prod) {
        return NextResponse.json(
          { error: "Uno o más productos no existen o están inactivos en esta empresa" },
          { status: 404 }
        );
      }

      // CA-09.2: Control de stock disponible (los servicios no tienen límite)
      if (prod.type === "PRODUCT" && prod.trackStock) {
        const nextQty = (stockRequestedByProduct.get(prod.id) || 0) + item.quantity;
        if (nextQty > prod.currentStock) {
          return NextResponse.json(
            {
              error: `Stock insuficiente para "${prod.name}": solicitadas ${nextQty}, disponibles ${prod.currentStock}.`,
            },
            { status: 409 }
          );
        }
        stockRequestedByProduct.set(prod.id, nextQty);
      }

      // Siempre usar precios e impuestos reales de la BD (nunca del cliente)
      lineInputs.push({
        productId: prod.id,
        sku: prod.sku,
        name: prod.name,
        unitPrice: Number(prod.price),
        taxRate: Number(prod.taxRate),
        quantity: item.quantity,
        discountType: item.discountType,
        discountValue: item.discountValue,
      });
    }

    const preview = calculateCartTotals({
      lines: lineInputs,
      globalDiscountType,
      globalDiscountValue,
    });

    const canOverride = hasPermission(tenant.role, "sales.discount_override");
    const discountCheck = validateDiscountLimits(
      preview,
      canOverride,
      tenant.company.maxSellerDiscount
    );

    if (!discountCheck.allowed) {
      return NextResponse.json(
        {
          error: discountCheck.error,
          discountError: discountCheck.error,
          preview,
          discountAllowed: false,
          maxSellerDiscount: tenant.company.maxSellerDiscount,
          canOverrideDiscount: canOverride,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      preview,
      discountAllowed: true,
      maxSellerDiscount: tenant.company.maxSellerDiscount,
      canOverrideDiscount: canOverride,
    });
  } catch (error) {
    console.error("Error en vista previa de venta POS:", error);
    return NextResponse.json(
      { error: "Error interno al calcular los totales del carrito" },
      { status: 500 }
    );
  }
}
