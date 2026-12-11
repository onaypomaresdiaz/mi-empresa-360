import { Prisma, QuoteStatus, Role } from "@prisma/client";
import { prisma } from "./db";
import {
  calculateCartTotals,
  validateDiscountLimits,
  type CartLineInput,
  type DiscountType,
} from "@/lib/sales-calculator";
import { hasPermission } from "./tenant";
import { createTransactionalSaleInTx, SaleError } from "./sales";

export class QuoteError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = "QuoteError";
    this.status = status;
    this.code = code;
  }
}

export function getEffectiveQuoteStatus(status: QuoteStatus, validUntil: Date): QuoteStatus {
  if (
    (status === "DRAFT" || status === "SENT" || status === "ACCEPTED") &&
    validUntil.getTime() < Date.now()
  ) {
    return "EXPIRED";
  }
  return status;
}

export function parseValidUntilDate(input: string | undefined | null, defaultDays: number): Date {
  if (input && input.trim()) {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const d = new Date(`${trimmed}T23:59:59.999`);
      if (!Number.isNaN(d.getTime())) return d;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed;
    throw new QuoteError("La fecha de vigencia no es válida", 400);
  }
  const d = new Date();
  d.setDate(d.getDate() + Math.max(1, defaultDays || 15));
  d.setHours(23, 59, 59, 999);
  return d;
}

const QUOTE_INCLUDE = {
  customer: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      taxId: true,
      address: true,
    },
  },
  user: { select: { id: true, name: true } },
  convertedSale: { select: { id: true, saleNumber: true, status: true } },
  items: true,
} as const;

export type QuoteWithRelations = Prisma.QuoteGetPayload<{ include: typeof QUOTE_INCLUDE }>;

export function serializeQuote(q: QuoteWithRelations) {
  const effectiveStatus = getEffectiveQuoteStatus(q.status, q.validUntil);
  return {
    id: q.id,
    quoteNumber: q.quoteNumber,
    status: effectiveStatus,
    rawStatus: q.status,
    isExpired: effectiveStatus === "EXPIRED",
    validUntil: q.validUntil.toISOString(),
    notes: q.notes,
    subtotal: Number(q.subtotal),
    discountTotal: Number(q.discountTotal),
    globalDiscountType: q.globalDiscountType as DiscountType,
    globalDiscountValue: Number(q.globalDiscountValue),
    taxBaseTotal: Number(q.taxBaseTotal),
    taxTotal: Number(q.taxTotal),
    total: Number(q.total),
    customerId: q.customerId,
    customer: q.customer,
    sellerId: q.userId,
    sellerName: q.user.name,
    convertedSaleId: q.convertedSaleId,
    convertedSaleNumber: q.convertedSale?.saleNumber ?? null,
    createdAt: q.createdAt.toISOString(),
    updatedAt: q.updatedAt.toISOString(),
    items: q.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      productSku: item.productSku,
      productType: item.productType,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      taxRate: item.taxRate,
      discountType: item.discountType as DiscountType,
      discountValue: Number(item.discountValue),
      discountAmount: Number(item.discountAmount),
      grossTotal: Number(item.grossTotal),
      netTotal: Number(item.netTotal),
      taxBase: Number(item.taxBase),
      taxAmount: Number(item.taxAmount),
    })),
  };
}

export interface QuoteItemInput {
  productId: string;
  quantity: number;
  discountType?: DiscountType;
  discountValue?: number;
}

export async function createQuote(input: {
  companyId: string;
  userId: string;
  role: Role;
  maxSellerDiscount: number;
  defaultValidityDays: number;
  customerId: string;
  validUntil?: string | null;
  notes?: string | null;
  items: QuoteItemInput[];
  globalDiscountType?: DiscountType;
  globalDiscountValue?: number;
}) {
  if (!input.customerId?.trim()) {
    throw new QuoteError("Debe seleccionar un cliente para emitir la cotización", 400);
  }
  if (!input.items || input.items.length === 0) {
    throw new QuoteError("Debe agregar al menos un producto o servicio a la cotización", 400);
  }

  const validUntil = parseValidUntilDate(input.validUntil, input.defaultValidityDays);

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findFirst({
      where: {
        id: input.customerId,
        companyId: input.companyId,
        isActive: true,
      },
      select: { id: true },
    });

    if (!customer) {
      throw new QuoteError("Cliente no encontrado o inactivo en esta empresa", 404);
    }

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
    for (const item of input.items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new QuoteError("Las cantidades deben ser enteros positivos", 400);
      }
      const prod = productMap.get(item.productId);
      if (!prod) {
        throw new QuoteError("Uno o más productos no existen o están inactivos en esta empresa", 404);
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

    const calc = calculateCartTotals({
      lines: lineInputs,
      globalDiscountType: input.globalDiscountType === "AMOUNT" ? "AMOUNT" : "PERCENT",
      globalDiscountValue: Math.max(0, Number(input.globalDiscountValue) || 0),
    });

    const canOverride = hasPermission(input.role, "sales.discount_override");
    const discountCheck = validateDiscountLimits(calc, canOverride, input.maxSellerDiscount);
    if (!discountCheck.allowed) {
      throw new QuoteError(
        discountCheck.error || "El descuento excede el límite permitido para su rol",
        400,
        "DISCOUNT_LIMIT"
      );
    }

    const counterRows = await tx.$queryRaw<Array<{ quoteCounter: number }>>`
      UPDATE "Company"
      SET "quoteCounter" = "quoteCounter" + 1, "updatedAt" = NOW()
      WHERE "id" = ${input.companyId}
      RETURNING "quoteCounter"
    `;
    const nextCounter = counterRows[0]?.quoteCounter ?? 1;
    const quoteNumber = `COT-${String(nextCounter).padStart(6, "0")}`;

    const created = await tx.quote.create({
      data: {
        companyId: input.companyId,
        customerId: customer.id,
        userId: input.userId,
        quoteNumber,
        status: "DRAFT",
        validUntil,
        notes: input.notes?.trim() || null,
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
      },
      include: QUOTE_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        companyId: input.companyId,
        userId: input.userId,
        action: "QUOTE_CREATED",
        entity: "Quote",
        entityId: created.id,
        metadata: {
          quoteNumber,
          customerId: customer.id,
          total: calc.total,
          itemCount: calc.lines.length,
        },
      },
    });

    return serializeQuote(created);
  });
}

const ALLOWED_TRANSITIONS: Record<QuoteStatus, QuoteStatus[]> = {
  DRAFT: ["SENT", "REJECTED"],
  SENT: ["ACCEPTED", "REJECTED"],
  ACCEPTED: ["REJECTED"],
  REJECTED: [],
  EXPIRED: [],
  CONVERTED: [],
};

export async function updateQuoteOrTransition(input: {
  companyId: string;
  quoteId: string;
  userId: string;
  role: Role;
  maxSellerDiscount: number;
  defaultValidityDays: number;
  status?: "SENT" | "ACCEPTED" | "REJECTED";
  customerId?: string;
  validUntil?: string | null;
  notes?: string | null;
  items?: QuoteItemInput[];
  globalDiscountType?: DiscountType;
  globalDiscountValue?: number;
}) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.quote.findFirst({
      where: { id: input.quoteId, companyId: input.companyId },
      include: QUOTE_INCLUDE,
    });

    if (!existing) {
      throw new QuoteError("Cotización no encontrada", 404);
    }

    const effectiveStatus = getEffectiveQuoteStatus(existing.status, existing.validUntil);

    // Caso 1: Transición de estado (CA-12.3)
    if (input.status) {
      if (effectiveStatus === "EXPIRED") {
        throw new QuoteError("La cotización está vencida y no admite cambios de estado", 409, "QUOTE_EXPIRED");
      }
      const allowed = ALLOWED_TRANSITIONS[effectiveStatus] || [];
      if (!allowed.includes(input.status)) {
        throw new QuoteError(
          `Transición de estado no permitida: de ${effectiveStatus} a ${input.status}`,
          409,
          "INVALID_TRANSITION"
        );
      }

      const updated = await tx.quote.update({
        where: { id: existing.id },
        data: { status: input.status },
        include: QUOTE_INCLUDE,
      });

      await tx.auditLog.create({
        data: {
          companyId: input.companyId,
          userId: input.userId,
          action: "QUOTE_STATUS_CHANGED",
          entity: "Quote",
          entityId: existing.id,
          metadata: {
            quoteNumber: existing.quoteNumber,
            fromStatus: effectiveStatus,
            toStatus: input.status,
          },
        },
      });

      return serializeQuote(updated);
    }

    // Caso 2: Edición de borrador (solo DRAFT y no vencida)
    if (effectiveStatus !== "DRAFT") {
      throw new QuoteError(
        "Solo las cotizaciones en estado Borrador (DRAFT) vigentes pueden editarse",
        409,
        "QUOTE_NOT_EDITABLE"
      );
    }

    const nextCustomerId = input.customerId || existing.customerId;
    const customer = await tx.customer.findFirst({
      where: { id: nextCustomerId, companyId: input.companyId, isActive: true },
      select: { id: true },
    });
    if (!customer) {
      throw new QuoteError("Cliente no encontrado o inactivo en esta empresa", 404);
    }

    const nextValidUntil =
      input.validUntil !== undefined
        ? parseValidUntilDate(input.validUntil, input.defaultValidityDays)
        : existing.validUntil;

    const nextGlobalType: DiscountType =
      input.globalDiscountType !== undefined
        ? input.globalDiscountType === "AMOUNT"
          ? "AMOUNT"
          : "PERCENT"
        : (existing.globalDiscountType as DiscountType);

    const nextGlobalValue =
      input.globalDiscountValue !== undefined
        ? Math.max(0, Number(input.globalDiscountValue) || 0)
        : Number(existing.globalDiscountValue);

    const itemsToUse: QuoteItemInput[] =
      input.items && input.items.length > 0
        ? input.items
        : existing.items.map((it) => ({
            productId: it.productId,
            quantity: it.quantity,
            discountType: it.discountType as DiscountType,
            discountValue: Number(it.discountValue),
          }));

    const uniqueProductIds = Array.from(new Set(itemsToUse.map((i) => i.productId)));
    const dbProducts = await tx.product.findMany({
      where: {
        id: { in: uniqueProductIds },
        companyId: input.companyId,
        isActive: true,
      },
    });
    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    const lineInputs: CartLineInput[] = [];
    for (const item of itemsToUse) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new QuoteError("Las cantidades deben ser enteros positivos", 400);
      }
      const prod = productMap.get(item.productId);
      if (!prod) {
        throw new QuoteError("Uno o más productos no existen o están inactivos", 404);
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

    const calc = calculateCartTotals({
      lines: lineInputs,
      globalDiscountType: nextGlobalType,
      globalDiscountValue: nextGlobalValue,
    });

    const canOverride = hasPermission(input.role, "sales.discount_override");
    const discountCheck = validateDiscountLimits(calc, canOverride, input.maxSellerDiscount);
    if (!discountCheck.allowed) {
      throw new QuoteError(
        discountCheck.error || "El descuento excede el límite permitido para su rol",
        400,
        "DISCOUNT_LIMIT"
      );
    }

    await tx.quoteItem.deleteMany({ where: { quoteId: existing.id } });

    const updated = await tx.quote.update({
      where: { id: existing.id },
      data: {
        customerId: customer.id,
        validUntil: nextValidUntil,
        notes: input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
        subtotal: new Prisma.Decimal(calc.subtotal.toFixed(2)),
        discountTotal: new Prisma.Decimal(calc.discountTotal.toFixed(2)),
        globalDiscountType: nextGlobalType,
        globalDiscountValue: new Prisma.Decimal(nextGlobalValue.toFixed(2)),
        taxBaseTotal: new Prisma.Decimal(calc.taxBaseTotal.toFixed(2)),
        taxTotal: new Prisma.Decimal(calc.taxTotal.toFixed(2)),
        total: new Prisma.Decimal(calc.total.toFixed(2)),
        items: {
          create: calc.lines.map((line, index) => {
            const dbProd = productMap.get(line.productId)!;
            const rawItem = itemsToUse[index];
            return {
              productId: dbProd.id,
              productName: dbProd.name,
              productSku: dbProd.sku,
              productType: dbProd.type,
              quantity: line.quantity,
              unitPrice: new Prisma.Decimal(line.unitPrice.toFixed(2)),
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
      },
      include: QUOTE_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        companyId: input.companyId,
        userId: input.userId,
        action: "QUOTE_UPDATED",
        entity: "Quote",
        entityId: existing.id,
        metadata: { quoteNumber: existing.quoteNumber, total: calc.total },
      },
    });

    return serializeQuote(updated);
  });
}

/**
 * Conversión atómica ACID de cotización vigente (SENT/ACCEPTED) en Venta (CA-12.4, CA-12.5, CA-12.6).
 * - Bloqueo pesimista SELECT ... FOR UPDATE sobre la fila Quote impide doble conversión concurrente (409).
 * - Reutiliza el servicio único de ventas `createTransactionalSaleInTx` en la misma transacción.
 * - Ante falta de stock, toda la transacción se revierte y la cotización queda intacta (409).
 */
export async function convertQuoteToSale(input: {
  companyId: string;
  quoteId: string;
  userId: string;
  role: Role;
  maxSellerDiscount: number;
  payment: {
    method: "CASH" | "CARD" | "TRANSFER";
    amountReceived?: number | null;
    reference?: string | null;
  };
}) {
  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<
      Array<{ id: string; status: QuoteStatus; validUntil: Date }>
    >`
      SELECT "id", "status", "validUntil"
      FROM "Quote"
      WHERE "id" = ${input.quoteId}
        AND "companyId" = ${input.companyId}
      FOR UPDATE
    `;

    if (lockedRows.length === 0) {
      throw new QuoteError("Cotización no encontrada", 404);
    }

    const locked = lockedRows[0];
    if (locked.status === "CONVERTED") {
      throw new QuoteError(
        "Esta cotización ya fue convertida en venta y no puede convertirse nuevamente",
        409,
        "ALREADY_CONVERTED"
      );
    }

    const effectiveStatus = getEffectiveQuoteStatus(locked.status, locked.validUntil);
    if (effectiveStatus === "EXPIRED") {
      throw new QuoteError(
        "La cotización está vencida y no puede convertirse en venta",
        409,
        "QUOTE_EXPIRED"
      );
    }

    if (effectiveStatus !== "SENT" && effectiveStatus !== "ACCEPTED") {
      throw new QuoteError(
        "Solo pueden convertirse en venta las cotizaciones en estado Enviada o Aceptada",
        409,
        "INVALID_STATUS"
      );
    }

    const quote = await tx.quote.findUnique({
      where: { id: locked.id },
      include: QUOTE_INCLUDE,
    });

    if (!quote || quote.items.length === 0) {
      throw new QuoteError("Cotización sin ítems válidos para convertir", 400);
    }

    // Reutilización directa del Servicio Único de Ventas en la misma transacción ACID
    const paymentAmountReceived =
      input.payment.method === "CASH"
        ? input.payment.amountReceived !== undefined && input.payment.amountReceived !== null
          ? input.payment.amountReceived
          : Number(quote.total)
        : null;

    let saleOutcome;
    try {
      saleOutcome = await createTransactionalSaleInTx(tx, {
        companyId: input.companyId,
        userId: input.userId,
        role: input.role,
        maxSellerDiscount: input.maxSellerDiscount,
        idempotencyKey: `quote-convert-${quote.id}`,
        channel: "QUOTE",
        customerId: quote.customerId,
        items: quote.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          discountType: item.discountType === "AMOUNT" ? "AMOUNT" : "PERCENT",
          discountValue: Number(item.discountValue),
        })),
        globalDiscountType: quote.globalDiscountType === "AMOUNT" ? "AMOUNT" : "PERCENT",
        globalDiscountValue: Number(quote.globalDiscountValue),
        payment: {
          method: input.payment.method,
          amountReceived: paymentAmountReceived,
          reference: input.payment.reference ?? `Cotización ${quote.quoteNumber}`,
        },
      });
    } catch (err) {
      if (err instanceof SaleError) {
        throw new QuoteError(err.message, err.status, err.code);
      }
      throw err;
    }

    const updatedQuote = await tx.quote.update({
      where: { id: quote.id },
      data: {
        status: "CONVERTED",
        convertedSaleId: saleOutcome.sale.id,
      },
      include: QUOTE_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        companyId: input.companyId,
        userId: input.userId,
        action: "QUOTE_CONVERTED",
        entity: "Quote",
        entityId: quote.id,
        metadata: {
          quoteNumber: quote.quoteNumber,
          saleId: saleOutcome.sale.id,
          saleNumber: saleOutcome.sale.saleNumber,
          total: saleOutcome.sale.total,
        },
      },
    });

    return {
      sale: saleOutcome.sale,
      quote: serializeQuote(updatedQuote),
    };
  });
}
