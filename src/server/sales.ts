import { Prisma, PaymentMethod, Role, SaleChannel } from "@prisma/client";
import { prisma } from "./db";
import {
  calculateCartTotals,
  roundMoney,
  validateDiscountLimits,
  type CartLineInput,
  type DiscountType,
} from "@/lib/sales-calculator";
import { hasPermission } from "./tenant";

export class SaleError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = "SaleError";
    this.status = status;
    this.code = code;
  }
}

export interface CreateSaleItemInput {
  productId: string;
  quantity: number;
  discountType?: DiscountType;
  discountValue?: number;
}

export interface CreateSaleInput {
  companyId: string;
  userId: string;
  role: Role;
  maxSellerDiscount: number;
  idempotencyKey: string;
  channel?: SaleChannel;
  customerId?: string | null;
  items: CreateSaleItemInput[];
  globalDiscountType?: DiscountType;
  globalDiscountValue?: number;
  payment: {
    method: "CASH" | "CARD" | "TRANSFER" | "STRIPE";
    amountReceived?: number | null;
    reference?: string | null;
  };
}

function serializeSaleRecord(
  sale: Prisma.SaleGetPayload<{
    include: {
      customer: { select: { id: true; name: true; email: true; phone: true } };
      user: { select: { id: true; name: true } };
      items: true;
      payments: true;
    };
  }>
) {
  const firstPayment = sale.payments[0] || null;
  return {
    id: sale.id,
    saleNumber: sale.saleNumber,
    channel: sale.channel,
    status: sale.status,
    idempotencyKey: sale.idempotencyKey,
    subtotal: Number(sale.subtotal),
    discountTotal: Number(sale.discountTotal),
    taxBaseTotal: Number(sale.taxBaseTotal),
    taxTotal: Number(sale.taxTotal),
    total: Number(sale.total),
    customerId: sale.customerId,
    customerName: sale.customer?.name ?? "Consumidor final",
    sellerName: sale.user.name,
    payment: firstPayment
      ? {
          id: firstPayment.id,
          method: firstPayment.method,
          amount: Number(firstPayment.amount),
          amountReceived:
            firstPayment.amountReceived !== null ? Number(firstPayment.amountReceived) : null,
          changeAmount: Number(firstPayment.changeAmount),
          reference: firstPayment.reference,
        }
      : null,
    items: sale.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      productSku: item.productSku,
      productType: item.productType,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      taxRate: item.taxRate,
      discountAmount: Number(item.discountAmount),
      grossTotal: Number(item.grossTotal),
      netTotal: Number(item.netTotal),
      taxBase: Number(item.taxBase),
      taxAmount: Number(item.taxAmount),
    })),
    voidReason: sale.voidReason,
    voidedAt: sale.voidedAt ? sale.voidedAt.toISOString() : null,
    createdAt: sale.createdAt.toISOString(),
  };
}

const SALE_INCLUDE = {
  customer: { select: { id: true, name: true, email: true, phone: true } },
  user: { select: { id: true, name: true } },
  items: true,
  payments: true,
} as const;

/**
 * Núcleo transaccional reutilizable del Servicio Único de Ventas (Bloque 5 y Bloque 6).
 * Permite ejecutarse dentro de una transacción Prisma existente (ej. conversión atómica de cotización a venta).
 */
export async function createTransactionalSaleInTx(
  tx: Prisma.TransactionClient,
  input: CreateSaleInput
) {
  const normalizedKey = input.idempotencyKey.trim();
  if (!normalizedKey) {
    throw new SaleError("La clave de idempotencia es obligatoria", 400);
  }

  if (!input.items || input.items.length === 0) {
    throw new SaleError("El carrito no puede estar vacío para confirmar una venta", 400);
  }

  // Re-comprobar idempotencia dentro de la transacción
  const existingInTx = await tx.sale.findUnique({
    where: {
      companyId_idempotencyKey: {
        companyId: input.companyId,
        idempotencyKey: normalizedKey,
      },
    },
    include: SALE_INCLUDE,
  });

  if (existingInTx) {
    return {
      sale: serializeSaleRecord(existingInTx),
      idempotentReplay: true,
      updatedStocks: {} as Record<string, number>,
    };
  }

  // 2. Validar cliente si fue asociado (aislamiento multiempresa)
  let validCustomerId: string | null = null;
  if (input.customerId) {
    const cust = await tx.customer.findFirst({
      where: {
        id: input.customerId,
        companyId: input.companyId,
        isActive: true,
      },
      select: { id: true },
    });
    if (!cust) {
      throw new SaleError("Cliente no encontrado o inactivo en esta empresa", 404);
    }
    validCustomerId = cust.id;
  }

  // 3. Cargar productos desde la BD (CA-10.6: jamás confiar en precios del cliente)
  const uniqueProductIds = Array.from(new Set(input.items.map((i) => i.productId)));
  const dbProducts = await tx.product.findMany({
    where: {
      id: { in: uniqueProductIds },
      companyId: input.companyId,
      isActive: true,
    },
  });
  const productMap = new Map(dbProducts.map((p) => [p.id, p]));

  const lineInputs: CartLineInput[] = [];
  const stockDeductionByProduct = new Map<string, number>();

  for (const item of input.items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new SaleError("Todas las cantidades deben ser enteros positivos", 400);
    }

    const prod = productMap.get(item.productId);
    if (!prod) {
      throw new SaleError(
        "Uno o más productos no existen o fueron desactivados en esta empresa",
        404
      );
    }

    if (prod.type === "PRODUCT" && prod.trackStock) {
      stockDeductionByProduct.set(
        prod.id,
        (stockDeductionByProduct.get(prod.id) || 0) + item.quantity
      );
    }

    lineInputs.push({
      productId: prod.id,
      sku: prod.sku,
      name: prod.name,
      unitPrice: Number(prod.price),
      taxRate: Number(prod.taxRate),
      quantity: item.quantity,
      discountType: item.discountType === "AMOUNT" ? "AMOUNT" : "PERCENT",
      discountValue: Math.max(0, Number(item.discountValue) || 0),
    });
  }

  // 4. Cálculo exacto en servidor + validación de límite de descuento por rol (CA-10.6)
  const calc = calculateCartTotals({
    lines: lineInputs,
    globalDiscountType: input.globalDiscountType === "AMOUNT" ? "AMOUNT" : "PERCENT",
    globalDiscountValue: Math.max(0, Number(input.globalDiscountValue) || 0),
  });

  const canOverride = hasPermission(input.role, "sales.discount_override");
  const discountCheck = validateDiscountLimits(calc, canOverride, input.maxSellerDiscount);
  if (!discountCheck.allowed) {
    throw new SaleError(discountCheck.error || "Descuento excede el límite permitido", 400, "DISCOUNT_LIMIT");
  }

  // 5. Validación de método de pago y cálculo de cambio en efectivo (CA-10.1)
  let amountReceived: number | null = calc.total;
  let changeAmount = 0;

  if (input.payment.method === "CASH") {
    const received = Number(input.payment.amountReceived);
    if (!Number.isFinite(received) || received < calc.total - 1e-6) {
      throw new SaleError(
        `El importe recibido (${Number.isFinite(received) ? received.toFixed(2) : "0.00"}) es inferior al total a pagar (${calc.total.toFixed(2)}).`,
        400,
        "INSUFFICIENT_PAYMENT"
      );
    }
    amountReceived = roundMoney(received);
    changeAmount = roundMoney(Math.max(0, amountReceived - calc.total));
  }

  // 6. Descuento atómico de stock con bloqueo condicional de fila (CA-10.3 y CA-10.5)
  // Ordenado por productId para prevenir interbloqueos ante concurrencia
  const sortedStockEntries = Array.from(stockDeductionByProduct.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  );

  const updatedStocks: Record<string, number> = {};

  for (const [prodId, qtyToDeduct] of sortedStockEntries) {
    const updatedRows = await tx.$queryRaw<Array<{ currentStock: number }>>`
      UPDATE "Product"
      SET "currentStock" = "currentStock" - ${qtyToDeduct}, "updatedAt" = NOW()
      WHERE "id" = ${prodId}
        AND "companyId" = ${input.companyId}
        AND "type" = 'PRODUCT'
        AND "trackStock" = true
        AND "isActive" = true
        AND "currentStock" >= ${qtyToDeduct}
      RETURNING "currentStock"
    `;

    if (updatedRows.length === 0) {
      const fresh = await tx.product.findUnique({
        where: { id: prodId },
        select: { name: true, currentStock: true },
      });
      const prodName = fresh?.name || productMap.get(prodId)?.name || "Producto";
      const available = fresh?.currentStock ?? 0;
      throw new SaleError(
        `Stock insuficiente para "${prodName}": solo hay ${available} ${available === 1 ? "unidad disponible" : "unidades disponibles"}.`,
        409,
        "INSUFFICIENT_STOCK"
      );
    }

    updatedStocks[prodId] = updatedRows[0].currentStock;
  }

  // 7. Generar número correlativo atómico por empresa
  const counterRows = await tx.$queryRaw<Array<{ saleCounter: number }>>`
    UPDATE "Company"
    SET "saleCounter" = "saleCounter" + 1, "updatedAt" = NOW()
    WHERE "id" = ${input.companyId}
    RETURNING "saleCounter"
  `;
  const nextCounter = counterRows[0]?.saleCounter ?? 1;
  const saleNumber = `VTA-${String(nextCounter).padStart(6, "0")}`;

  // 8. Crear cabecera de Sale y líneas SaleItem con snapshot inmutable
  const createdSale = await tx.sale.create({
    data: {
      companyId: input.companyId,
      customerId: validCustomerId,
      userId: input.userId,
      saleNumber,
      channel: input.channel || "POS",
      status: "CONFIRMED",
      idempotencyKey: normalizedKey,
      subtotal: new Prisma.Decimal(calc.subtotal.toFixed(2)),
      discountTotal: new Prisma.Decimal(calc.discountTotal.toFixed(2)),
      globalDiscountType: input.globalDiscountType === "AMOUNT" ? "AMOUNT" : "PERCENT",
      globalDiscountValue: new Prisma.Decimal(
        Math.max(0, Number(input.globalDiscountValue) || 0).toFixed(2)
      ),
      taxBaseTotal: new Prisma.Decimal(calc.taxBaseTotal.toFixed(2)),
      taxTotal: new Prisma.Decimal(calc.taxTotal.toFixed(2)),
      total: new Prisma.Decimal(calc.total.toFixed(2)),
      items: {
        create: calc.lines.map((line, index) => {
          const dbProd = productMap.get(line.productId)!;
          const rawItem = input.items[index];
          return {
            productId: dbProd.id,
            productName: dbProd.name,
            productSku: dbProd.sku,
            productType: dbProd.type,
            quantity: line.quantity,
            unitPrice: new Prisma.Decimal(line.unitPrice.toFixed(2)),
            unitCost: new Prisma.Decimal(Number(dbProd.cost).toFixed(2)),
            taxRate: line.taxRate,
            discountType: rawItem?.discountType === "AMOUNT" ? "AMOUNT" : "PERCENT",
            discountValue: new Prisma.Decimal(
              Math.max(0, Number(rawItem?.discountValue) || 0).toFixed(2)
            ),
            discountAmount: new Prisma.Decimal(
              (line.lineDiscountAmount + line.allocatedGlobalDiscount).toFixed(2)
            ),
            grossTotal: new Prisma.Decimal(line.grossTotal.toFixed(2)),
            netTotal: new Prisma.Decimal(line.netTotal.toFixed(2)),
            taxBase: new Prisma.Decimal(line.taxBase.toFixed(2)),
            taxAmount: new Prisma.Decimal(line.taxAmount.toFixed(2)),
          };
        }),
      },
      payments: {
        create: {
          companyId: input.companyId,
          method: input.payment.method as PaymentMethod,
          amount: new Prisma.Decimal(calc.total.toFixed(2)),
          amountReceived:
            amountReceived !== null ? new Prisma.Decimal(amountReceived.toFixed(2)) : null,
          changeAmount: new Prisma.Decimal(changeAmount.toFixed(2)),
          reference: input.payment.reference?.trim() || null,
        },
      },
    },
    include: SALE_INCLUDE,
  });

  // 9. Registrar movimientos de salida en el kárdex inmutable (solo productos con trackStock)
  for (const [prodId, qtyToDeduct] of sortedStockEntries) {
    const resultingStock = updatedStocks[prodId];
    const dbProd = productMap.get(prodId)!;
    await tx.inventoryMovement.create({
      data: {
        companyId: input.companyId,
        productId: prodId,
        userId: input.userId,
        type: "SALE",
        quantity: -qtyToDeduct,
        resultingStock,
        unitCost: dbProd.cost,
        reason: `Venta ${saleNumber}`,
        referenceType: "SALE",
        referenceId: createdSale.id,
      },
    });
  }

  // 10. Registrar ingreso automático en Finanzas (categoría "Ventas", origen SALE)
  let salesCategory = await tx.financialCategory.findFirst({
    where: {
      companyId: input.companyId,
      type: "INCOME",
      name: { equals: "Ventas", mode: "insensitive" },
    },
  });
  if (!salesCategory) {
    salesCategory = await tx.financialCategory.findFirst({
      where: {
        companyId: input.companyId,
        type: "INCOME",
        isSystem: true,
      },
    });
  }
  if (!salesCategory) {
    salesCategory = await tx.financialCategory.create({
      data: {
        companyId: input.companyId,
        name: "Ventas",
        type: "INCOME",
        nature: "OPERATING",
        isSystem: true,
      },
    });
  }

  await tx.financialTransaction.create({
    data: {
      companyId: input.companyId,
      categoryId: salesCategory.id,
      saleId: createdSale.id,
      userId: input.userId,
      type: "INCOME",
      origin: input.channel === "ONLINE" ? "ONLINE_ORDER" : "SALE",
      amount: new Prisma.Decimal(calc.total.toFixed(2)),
      description:
        input.channel === "ONLINE"
          ? `Ingreso por pedido online (${saleNumber})`
          : `Ingreso por venta ${saleNumber}`,
    },
  });

  // 11. Asiento de auditoría
  await tx.auditLog.create({
    data: {
      companyId: input.companyId,
      userId: input.userId,
      action: "SALE_CREATED",
      entity: "Sale",
      entityId: createdSale.id,
      metadata: {
        saleNumber,
        channel: input.channel || "POS",
        total: calc.total,
        paymentMethod: input.payment.method,
        customerId: validCustomerId,
        itemCount: calc.lines.length,
      },
    },
  });

  return {
    sale: serializeSaleRecord(createdSale),
    idempotentReplay: false,
    updatedStocks,
  };
}

/**
 * Servicio Único de Ventas Transaccional ACID (CA-10.2 a CA-10.6).
 */
export async function createTransactionalSale(input: CreateSaleInput) {
  const normalizedKey = input.idempotencyKey.trim();
  if (!normalizedKey) {
    throw new SaleError("La clave de idempotencia es obligatoria", 400);
  }

  if (!input.items || input.items.length === 0) {
    throw new SaleError("El carrito no puede estar vacío para confirmar una venta", 400);
  }

  // 1. Comprobación rápida de idempotencia antes de abrir transacción (CA-10.4)
  const existingPre = await prisma.sale.findUnique({
    where: {
      companyId_idempotencyKey: {
        companyId: input.companyId,
        idempotencyKey: normalizedKey,
      },
    },
    include: SALE_INCLUDE,
  });

  if (existingPre) {
    return {
      sale: serializeSaleRecord(existingPre),
      idempotentReplay: true,
      updatedStocks: {} as Record<string, number>,
    };
  }

  try {
    return await prisma.$transaction((tx) => createTransactionalSaleInTx(tx, input));
  } catch (err: unknown) {
    // Si dos peticiones con exactamente la misma idempotencyKey colisionan simultáneamente en @@unique
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const replay = await prisma.sale.findUnique({
        where: {
          companyId_idempotencyKey: {
            companyId: input.companyId,
            idempotencyKey: normalizedKey,
          },
        },
        include: SALE_INCLUDE,
      });
      if (replay) {
        return {
          sale: serializeSaleRecord(replay),
          idempotentReplay: true,
          updatedStocks: {} as Record<string, number>,
        };
      }
    }
    throw err;
  }
}

/**
 * Anulación transaccional ACID de una venta confirmada (CA-11.3, CA-11.4).
 * - Bloqueo condicional atómico en PostgreSQL (WHERE status = 'CONFIRMED') evitando re-anulaciones concurrentes (409).
 * - Restituye stock de productos con trackStock = true generando InventoryMovement tipo SALE_VOID.
 * - Crea asiento financiero de contraasiento/reversión (type: EXPENSE, origin: SALE_VOID) neutralizando el efecto neto.
 * - Registra AuditLog SALE_VOIDED.
 */
export async function voidTransactionalSale(input: {
  companyId: string;
  saleId: string;
  userId: string;
  reason: string;
}) {
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3) {
    throw new SaleError("El motivo de anulación es obligatorio (mínimo 3 caracteres)", 400);
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.sale.findFirst({
      where: {
        id: input.saleId,
        companyId: input.companyId,
      },
      include: {
        items: {
          include: {
            product: { select: { id: true, type: true, trackStock: true, cost: true } },
          },
        },
        financialTransactions: {
          where: { origin: "SALE" },
          take: 1,
        },
      },
    });

    if (!existing) {
      throw new SaleError("Venta no encontrada en esta empresa", 404);
    }

    // Actualización condicional atómica para prevenir doble anulación simultánea
    const updatedRows = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE "Sale"
      SET "status" = 'VOIDED',
          "voidReason" = ${trimmedReason},
          "voidedAt" = NOW(),
          "updatedAt" = NOW()
      WHERE "id" = ${input.saleId}
        AND "companyId" = ${input.companyId}
        AND "status" = 'CONFIRMED'
      RETURNING "id"
    `;

    if (updatedRows.length === 0) {
      throw new SaleError(
        `La venta ${existing.saleNumber} ya se encuentra anulada y no puede anularse nuevamente`,
        409,
        "ALREADY_VOIDED"
      );
    }

    // Restitución de stock por cada línea con control de inventario (ordenada por productId)
    const restoreMap = new Map<string, { qty: number; unitCost: Prisma.Decimal }>();
    for (const item of existing.items) {
      if (item.product.type === "PRODUCT" && item.product.trackStock) {
        const prev = restoreMap.get(item.productId);
        restoreMap.set(item.productId, {
          qty: (prev?.qty || 0) + item.quantity,
          unitCost: item.unitCost,
        });
      }
    }

    const sortedRestores = Array.from(restoreMap.entries()).sort(([a], [b]) => a.localeCompare(b));
    for (const [prodId, info] of sortedRestores) {
      const stockRows = await tx.$queryRaw<Array<{ currentStock: number }>>`
        UPDATE "Product"
        SET "currentStock" = "currentStock" + ${info.qty}, "updatedAt" = NOW()
        WHERE "id" = ${prodId} AND "companyId" = ${input.companyId}
        RETURNING "currentStock"
      `;

      const resultingStock = stockRows[0]?.currentStock ?? info.qty;

      await tx.inventoryMovement.create({
        data: {
          companyId: input.companyId,
          productId: prodId,
          userId: input.userId,
          type: "SALE_VOID",
          quantity: info.qty,
          resultingStock,
          unitCost: info.unitCost,
          reason: `Anulación venta ${existing.saleNumber}: ${trimmedReason}`,
          referenceType: "SALE_VOID",
          referenceId: existing.id,
        },
      });
    }

    // Reversión financiera en la misma categoría (o categoría Ventas del sistema)
    let categoryId = existing.financialTransactions[0]?.categoryId;
    if (!categoryId) {
      let salesCategory = await tx.financialCategory.findFirst({
        where: {
          companyId: input.companyId,
          type: "INCOME",
          name: { equals: "Ventas", mode: "insensitive" },
        },
      });
      if (!salesCategory) {
        salesCategory = await tx.financialCategory.create({
          data: {
            companyId: input.companyId,
            name: "Ventas",
            type: "INCOME",
            nature: "OPERATING",
            isSystem: true,
          },
        });
      }
      categoryId = salesCategory.id;
    }

    await tx.financialTransaction.create({
      data: {
        companyId: input.companyId,
        categoryId,
        saleId: existing.id,
        userId: input.userId,
        type: "EXPENSE",
        origin: "SALE_VOID",
        amount: existing.total,
        description: `Reversión por anulación venta ${existing.saleNumber} (${trimmedReason})`,
      },
    });

    await tx.auditLog.create({
      data: {
        companyId: input.companyId,
        userId: input.userId,
        action: "SALE_VOIDED",
        entity: "Sale",
        entityId: existing.id,
        metadata: {
          saleNumber: existing.saleNumber,
          total: Number(existing.total),
          reason: trimmedReason,
          restoredProductsCount: sortedRestores.length,
        },
      },
    });

    const refreshed = await tx.sale.findUniqueOrThrow({
      where: { id: existing.id },
      include: SALE_INCLUDE,
    });

    return serializeSaleRecord(refreshed);
  });
}
