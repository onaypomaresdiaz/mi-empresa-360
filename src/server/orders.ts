import { randomBytes } from "node:crypto";
import {
  OnlineDeliveryType,
  OnlineOrderStatus,
  OnlinePaymentMode,
  OnlinePaymentStatus,
  Prisma,
  Role,
} from "@prisma/client";
import { prisma } from "./db";
import { calculateCartTotals, type CartLineInput } from "@/lib/sales-calculator";
import { createTransactionalSaleInTx, SaleError } from "./sales";
import { normalizeSlug } from "./public-catalog";
import {
  createCheckoutPaymentSession,
  getActivePaymentMode,
  retrieveStripeCheckoutSession,
  type PaymentGatewayMode,
  type PaymentSessionResult,
} from "./payments/gateway";

export class OrderError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = "OrderError";
    this.status = status;
    this.code = code;
  }
}

const ORDER_INCLUDE = {
  company: {
    select: {
      id: true,
      name: true,
      slug: true,
      currency: true,
      logoUrl: true,
      primaryColor: true,
      secondaryColor: true,
    },
  },
  customer: {
    select: { id: true, name: true, email: true, phone: true, source: true },
  },
  convertedSale: {
    select: { id: true, saleNumber: true, status: true },
  },
  items: true,
} as const;

export type OrderWithRelations = Prisma.OnlineOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

export function serializeOrder(o: OrderWithRelations) {
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    trackingToken: o.trackingToken,
    status: o.status,
    deliveryType: o.deliveryType,
    customerId: o.customerId,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    customerEmail: o.customerEmail,
    deliveryAddress: o.deliveryAddress,
    notes: o.notes,
    paymentMode: o.paymentMode,
    paymentStatus: o.paymentStatus,
    paymentProvider: o.paymentProvider,
    paymentSessionId: o.paymentSessionId,
    paymentReference: o.paymentReference,
    paidAt: o.paidAt ? o.paidAt.toISOString() : null,
    cancelReason: o.cancelReason,
    cancelledAt: o.cancelledAt ? o.cancelledAt.toISOString() : null,
    subtotal: Number(o.subtotal),
    taxBaseTotal: Number(o.taxBaseTotal),
    taxTotal: Number(o.taxTotal),
    total: Number(o.total),
    convertedSaleId: o.convertedSaleId,
    convertedSaleNumber: o.convertedSale?.saleNumber ?? null,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    items: o.items.map((it) => ({
      id: it.id,
      productId: it.productId,
      productName: it.productName,
      productSku: it.productSku,
      productType: it.productType,
      quantity: it.quantity,
      unitPrice: Number(it.unitPrice),
      taxRate: it.taxRate,
      netTotal: Number(it.netTotal),
    })),
  };
}

export function serializePublicOrder(o: OrderWithRelations) {
  return {
    orderNumber: o.orderNumber,
    trackingToken: o.trackingToken,
    status: o.status,
    deliveryType: o.deliveryType,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    customerEmail: o.customerEmail,
    deliveryAddress: o.deliveryAddress,
    notes: o.notes,
    paymentMode: o.paymentMode,
    paymentStatus: o.paymentStatus,
    paymentProvider: o.paymentProvider,
    paymentSessionId: o.paymentSessionId,
    paymentReference: o.paymentReference,
    paidAt: o.paidAt ? o.paidAt.toISOString() : null,
    cancelReason: o.cancelReason,
    subtotal: Number(o.subtotal),
    taxTotal: Number(o.taxTotal),
    total: Number(o.total),
    createdAt: o.createdAt.toISOString(),
    company: {
      name: o.company.name,
      slug: o.company.slug,
      currency: o.company.currency,
      logoUrl: o.company.logoUrl,
      primaryColor: o.company.primaryColor,
      secondaryColor: o.company.secondaryColor,
    },
    items: o.items.map((it) => ({
      productName: it.productName,
      productSku: it.productSku,
      quantity: it.quantity,
      unitPrice: Number(it.unitPrice),
      netTotal: Number(it.netTotal),
    })),
  };
}

export async function getPendingOrdersCount(companyId: string): Promise<number> {
  return prisma.onlineOrder.count({
    where: {
      companyId,
      status: { in: ["RECEIVED", "CONFIRMED", "READY"] },
    },
  });
}

export interface CreatePublicOrderInput {
  slug: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  deliveryType: OnlineDeliveryType;
  deliveryAddress?: string | null;
  notes?: string | null;
  privacyAccepted: boolean;
  paymentMode: OnlinePaymentMode;
  items: Array<{ productId: string; quantity: number }>;
}

function normalizePersonName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function normalizePhoneComparable(phone: string): string {
  return phone.replace(/[\s()-]+/g, "").trim();
}

/**
 * Resuelve o crea el cliente de un pedido online evitando colisiones por teléfono compartido (CA-16.3):
 * 1. Si se proporciona correo electrónico, busca primero por unicidad (companyId, email).
 * 2. Si no existe ese correo, solo vincula un cliente previo con mismo teléfono si carece de correo
 *    y coincide su nombre normalizado (mismo cliente completando su correo); jamás sobrescribe ni
 *    asocia a otro cliente distinto que comparta teléfono.
 * 3. Si no se proporciona correo, solo vincula un cliente con mismo teléfono si también coincide
 *    su nombre normalizado; si el nombre es diferente, crea un cliente independiente con origen ONLINE.
 */
async function resolveOrCreateOnlineCustomer(
  tx: Prisma.TransactionClient,
  opts: {
    companyId: string;
    customerName: string;
    customerPhone: string;
    customerEmail: string | null;
    deliveryAddress?: string | null;
  }
) {
  const cleanName = opts.customerName.trim();
  const normalizedName = normalizePersonName(cleanName);
  const normalizedEmail = opts.customerEmail?.trim()
    ? opts.customerEmail.trim().toLowerCase()
    : null;
  const cleanPhone = opts.customerPhone.trim();
  const comparablePhone = normalizePhoneComparable(cleanPhone);

  // 1. Coincidencia exacta por correo electrónico dentro de la misma empresa
  if (normalizedEmail) {
    const byEmail = await tx.customer.findUnique({
      where: {
        companyId_email: { companyId: opts.companyId, email: normalizedEmail },
      },
    });
    if (byEmail) {
      return byEmail;
    }
  }

  // 2. Coincidencia controlada por teléfono + nombre normalizado dentro de la misma empresa
  if (comparablePhone) {
    const phoneCandidates = await tx.customer.findMany({
      where: {
        companyId: opts.companyId,
        phone: { not: null },
      },
      orderBy: { createdAt: "asc" },
    });

    const matchedByPhoneAndName = phoneCandidates.find((candidate) => {
      if (!candidate.phone) return false;
      if (normalizePhoneComparable(candidate.phone) !== comparablePhone) return false;
      if (normalizePersonName(candidate.name) !== normalizedName) return false;

      // Si el checkout trae un correo nuevo, solo vincular si el candidato previo no tenía otro correo distinto
      if (normalizedEmail && candidate.email && candidate.email.toLowerCase() !== normalizedEmail) {
        return false;
      }
      return true;
    });

    if (matchedByPhoneAndName) {
      // Si el mismo cliente no tenía correo registrado y ahora lo proporciona, completarlo de forma segura
      if (normalizedEmail && !matchedByPhoneAndName.email) {
        return tx.customer.update({
          where: { id: matchedByPhoneAndName.id },
          data: { email: normalizedEmail },
        });
      }
      return matchedByPhoneAndName;
    }
  }

  // 3. Crear cliente independiente con origen ONLINE
  return tx.customer.create({
    data: {
      companyId: opts.companyId,
      name: cleanName,
      email: normalizedEmail,
      phone: cleanPhone,
      address: opts.deliveryAddress?.trim() || null,
      source: "ONLINE",
      isActive: true,
    },
  });
}

/**
 * Crea un pedido online desde el catálogo público (CA-16.1, CA-16.2, CA-16.3, CA-17.1, CA-17.2).
 * - Recalcula precios e impuestos estrictamente desde PostgreSQL.
 * - Valida existencias antes de aceptar el pedido.
 * - Vincula cliente existente de forma segura (correo único o teléfono + nombre normalizado) o crea nuevo cliente con source = "ONLINE".
 */
export async function createPublicOnlineOrder(input: CreatePublicOrderInput): Promise<{
  order: ReturnType<typeof serializePublicOrder>;
  orderId: string;
  paymentSession: PaymentSessionResult | null;
}> {
  const slug = normalizeSlug(input.slug);
  const company = await prisma.company.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      currency: true,
      isCatalogActive: true,
    },
  });

  if (!company || !company.isCatalogActive) {
    throw new OrderError("El catálogo público no está disponible", 404);
  }

  if (!input.privacyAccepted) {
    throw new OrderError("Debe aceptar el aviso de privacidad para enviar su pedido", 400);
  }

  if (input.deliveryType === "DELIVERY" && (!input.deliveryAddress || input.deliveryAddress.trim().length < 5)) {
    throw new OrderError("Debe ingresar la dirección de entrega para envío a domicilio", 400);
  }

  if (!input.items || input.items.length === 0) {
    throw new OrderError("El carrito está vacío", 400);
  }

  const normalizedEmail = input.customerEmail?.trim()
    ? input.customerEmail.trim().toLowerCase()
    : null;
  const normalizedPhone = input.customerPhone.trim();

  const createdOrder = await prisma.$transaction(async (tx) => {
    // 1. Cargar productos publicados y activos desde BD (CA-16.2: nunca confiar en precios del cliente)
    const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
    const dbProducts = await tx.product.findMany({
      where: {
        id: { in: productIds },
        companyId: company.id,
        isActive: true,
        isPublished: true,
      },
    });
    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    // Consolidar cantidades por productId para validar stock real
    const qtyByProduct = new Map<string, number>();
    for (const item of input.items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 99) {
        throw new OrderError("Las cantidades deben ser enteros entre 1 y 99", 400);
      }
      const prod = productMap.get(item.productId);
      if (!prod) {
        throw new OrderError(
          "Uno o más productos seleccionados ya no están disponibles en el catálogo",
          400
        );
      }
      qtyByProduct.set(prod.id, (qtyByProduct.get(prod.id) || 0) + item.quantity);
    }

    const lineInputs: CartLineInput[] = [];
    for (const [prodId, qty] of qtyByProduct.entries()) {
      const prod = productMap.get(prodId)!;
      if (prod.type === "PRODUCT" && prod.trackStock && qty > prod.currentStock) {
        throw new OrderError(
          `Stock insuficiente para "${prod.name}": solo hay ${prod.currentStock} ${
            prod.currentStock === 1 ? "unidad disponible" : "unidades disponibles"
          }.`,
          409,
          "INSUFFICIENT_STOCK"
        );
      }
      lineInputs.push({
        productId: prod.id,
        sku: prod.sku,
        name: prod.name,
        unitPrice: Number(prod.price),
        taxRate: Number(prod.taxRate),
        quantity: qty,
        discountType: "PERCENT",
        discountValue: 0,
      });
    }

    const calc = calculateCartTotals({
      lines: lineInputs,
      globalDiscountType: "PERCENT",
      globalDiscountValue: 0,
    });

    // 2. Vincular o crear cliente con origen ONLINE sin colisiones por teléfono compartido (CA-16.3)
    const customer = await resolveOrCreateOnlineCustomer(tx, {
      companyId: company.id,
      customerName: input.customerName,
      customerPhone: normalizedPhone,
      customerEmail: normalizedEmail,
      deliveryAddress: input.deliveryAddress,
    });

    // 3. Correlativo atómico PED-000001
    const counterRows = await tx.$queryRaw<Array<{ orderCounter: number }>>`
      UPDATE "Company"
      SET "orderCounter" = "orderCounter" + 1, "updatedAt" = NOW()
      WHERE "id" = ${company.id}
      RETURNING "orderCounter"
    `;
    const nextNum = counterRows[0]?.orderCounter ?? 1;
    const orderNumber = `PED-${String(nextNum).padStart(6, "0")}`;
    const trackingToken = randomBytes(24).toString("hex");

    const order = await tx.onlineOrder.create({
      data: {
        companyId: company.id,
        customerId: customer.id,
        orderNumber,
        trackingToken,
        status: "RECEIVED",
        deliveryType: input.deliveryType,
        customerName: input.customerName.trim(),
        customerPhone: normalizedPhone,
        customerEmail: normalizedEmail,
        deliveryAddress:
          input.deliveryType === "DELIVERY" ? input.deliveryAddress?.trim() || null : null,
        notes: input.notes?.trim() || null,
        privacyAccepted: true,
        paymentMode: input.paymentMode,
        paymentStatus: "PENDING",
        paymentProvider: input.paymentMode === "ON_DELIVERY" ? "ON_DELIVERY" : getActivePaymentMode(),
        subtotal: new Prisma.Decimal(calc.subtotal.toFixed(2)),
        taxBaseTotal: new Prisma.Decimal(calc.taxBaseTotal.toFixed(2)),
        taxTotal: new Prisma.Decimal(calc.taxTotal.toFixed(2)),
        total: new Prisma.Decimal(calc.total.toFixed(2)),
        items: {
          create: calc.lines.map((line) => {
            const dbProd = productMap.get(line.productId)!;
            return {
              productId: dbProd.id,
              productName: dbProd.name,
              productSku: dbProd.sku,
              productType: dbProd.type,
              quantity: line.quantity,
              unitPrice: new Prisma.Decimal(line.unitPrice.toFixed(2)),
              taxRate: line.taxRate,
              netTotal: new Prisma.Decimal(line.netTotal.toFixed(2)),
              taxBase: new Prisma.Decimal(line.taxBase.toFixed(2)),
              taxAmount: new Prisma.Decimal(line.taxAmount.toFixed(2)),
            };
          }),
        },
      },
      include: ORDER_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        companyId: company.id,
        userId: null,
        action: "ONLINE_ORDER_CREATED",
        entity: "OnlineOrder",
        entityId: order.id,
        metadata: {
          orderNumber,
          customerId: customer.id,
          paymentMode: input.paymentMode,
          deliveryType: input.deliveryType,
          total: calc.total,
        },
      },
    });

    return order;
  });

  // 4. Si eligió pago online, crear sesión en Stripe Test o Pasarela Simulada (CA-17.1, CA-17.2)
  let paymentSession: PaymentSessionResult | null = null;
  let finalOrder = createdOrder;

  if (input.paymentMode === "ONLINE") {
    paymentSession = await createCheckoutPaymentSession({
      orderId: createdOrder.id,
      orderNumber: createdOrder.orderNumber,
      trackingToken: createdOrder.trackingToken,
      companyId: company.id,
      companyName: company.name,
      companySlug: company.slug,
      currency: company.currency,
      customerEmail: createdOrder.customerEmail,
      items: createdOrder.items.map((it) => ({
        name: it.productName,
        quantity: it.quantity,
        unitPrice: Number(it.unitPrice),
      })),
      totalAmount: Number(createdOrder.total),
    });

    finalOrder = await prisma.onlineOrder.update({
      where: { id: createdOrder.id },
      data: {
        paymentProvider: paymentSession.provider,
        paymentSessionId: paymentSession.sessionId,
      },
      include: ORDER_INCLUDE,
    });
  }

  return {
    order: serializePublicOrder(finalOrder),
    orderId: finalOrder.id,
    paymentSession,
  };
}

const ALLOWED_ORDER_TRANSITIONS: Record<OnlineOrderStatus, OnlineOrderStatus[]> = {
  RECEIVED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["READY", "CANCELLED"],
  READY: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * Transición estricta de estados del pedido online (CA-16.5, CA-16.6, CA-16.10, CA-17.7).
 * - COMPLETED reutiliza atómicamente `createTransactionalSaleInTx` en la misma transacción.
 * - Ante falta de stock en COMPLETED, aborta con 409 INSUFFICIENT_STOCK sin modificar el pedido.
 * - Al cancelar un pedido PAID, transiciona automáticamente paymentStatus -> REFUND_REQUIRED.
 */
export async function transitionOnlineOrderStatus(input: {
  companyId: string;
  orderId: string;
  userId: string;
  role: Role;
  maxSellerDiscount: number;
  nextStatus: OnlineOrderStatus;
  cancelReason?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        status: OnlineOrderStatus;
        paymentStatus: OnlinePaymentStatus;
        convertedSaleId: string | null;
      }>
    >`
      SELECT "id", "status", "paymentStatus", "convertedSaleId"
      FROM "OnlineOrder"
      WHERE "id" = ${input.orderId}
        AND "companyId" = ${input.companyId}
      FOR UPDATE
    `;

    if (lockedRows.length === 0) {
      throw new OrderError("Pedido online no encontrado", 404);
    }

    const locked = lockedRows[0];
    const allowed = ALLOWED_ORDER_TRANSITIONS[locked.status] || [];
    if (!allowed.includes(input.nextStatus)) {
      throw new OrderError(
        `Transición de estado no permitida: de ${locked.status} a ${input.nextStatus}`,
        409,
        "INVALID_TRANSITION"
      );
    }

    // Caso 1: Cancelación (CA-16.10 y CA-17.7)
    if (input.nextStatus === "CANCELLED") {
      const reason = (input.cancelReason || "").trim();
      if (reason.length < 3) {
        throw new OrderError(
          "Debe indicar un motivo de cancelación (mínimo 3 caracteres)",
          400,
          "CANCEL_REASON_REQUIRED"
        );
      }

      const nextPaymentStatus: OnlinePaymentStatus =
        locked.paymentStatus === "PAID" ? "REFUND_REQUIRED" : locked.paymentStatus;

      const updated = await tx.onlineOrder.update({
        where: { id: locked.id },
        data: {
          status: "CANCELLED",
          cancelReason: reason,
          cancelledAt: new Date(),
          paymentStatus: nextPaymentStatus,
        },
        include: ORDER_INCLUDE,
      });

      await tx.auditLog.create({
        data: {
          companyId: input.companyId,
          userId: input.userId,
          action: "ONLINE_ORDER_CANCELLED",
          entity: "OnlineOrder",
          entityId: locked.id,
          metadata: {
            orderNumber: updated.orderNumber,
            reason,
            previousPaymentStatus: locked.paymentStatus,
            nextPaymentStatus,
          },
        },
      });

      return { order: serializeOrder(updated), sale: null };
    }

    // Caso 2: Confirmación o Preparación (CONFIRMED / READY)
    if (input.nextStatus === "CONFIRMED" || input.nextStatus === "READY") {
      const updated = await tx.onlineOrder.update({
        where: { id: locked.id },
        data: { status: input.nextStatus },
        include: ORDER_INCLUDE,
      });

      await tx.auditLog.create({
        data: {
          companyId: input.companyId,
          userId: input.userId,
          action: "ONLINE_ORDER_STATUS_CHANGED",
          entity: "OnlineOrder",
          entityId: locked.id,
          metadata: {
            orderNumber: updated.orderNumber,
            fromStatus: locked.status,
            toStatus: input.nextStatus,
          },
        },
      });

      return { order: serializeOrder(updated), sale: null };
    }

    // Caso 3: Completado -> Genera Venta Transaccional ACID reutilizando createTransactionalSaleInTx (CA-16.6, CA-16.10)
    if (locked.convertedSaleId) {
      throw new OrderError("Este pedido ya generó una venta definitiva", 409, "ALREADY_COMPLETED");
    }

    const fullOrder = await tx.onlineOrder.findUnique({
      where: { id: locked.id },
      include: ORDER_INCLUDE,
    });
    if (!fullOrder || fullOrder.items.length === 0) {
      throw new OrderError("El pedido no tiene ítems válidos", 400);
    }

    // Garantizar integridad cliente <-> pedido <-> venta dentro de la misma empresa
    let resolvedCustomerId = fullOrder.customerId;
    if (resolvedCustomerId) {
      const existingLinked = await tx.customer.findFirst({
        where: { id: resolvedCustomerId, companyId: input.companyId },
        select: { id: true },
      });
      if (!existingLinked) {
        resolvedCustomerId = null;
      }
    }
    if (!resolvedCustomerId) {
      const resolvedCustomer = await resolveOrCreateOnlineCustomer(tx, {
        companyId: input.companyId,
        customerName: fullOrder.customerName,
        customerPhone: fullOrder.customerPhone,
        customerEmail: fullOrder.customerEmail,
        deliveryAddress: fullOrder.deliveryAddress,
      });
      resolvedCustomerId = resolvedCustomer.id;
      await tx.onlineOrder.update({
        where: { id: fullOrder.id },
        data: { customerId: resolvedCustomerId },
      });
    }

    const paymentMethodForSale =
      fullOrder.paymentMode === "ONLINE" && fullOrder.paymentStatus === "PAID" ? "STRIPE" : "CASH";

    let saleOutcome;
    try {
      saleOutcome = await createTransactionalSaleInTx(tx, {
        companyId: input.companyId,
        userId: input.userId,
        role: input.role,
        maxSellerDiscount: input.maxSellerDiscount,
        idempotencyKey: `online-order-${fullOrder.id}`,
        channel: "ONLINE",
        customerId: resolvedCustomerId,
        items: fullOrder.items.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          discountType: "PERCENT",
          discountValue: 0,
        })),
        globalDiscountType: "PERCENT",
        globalDiscountValue: 0,
        payment: {
          method: paymentMethodForSale,
          amountReceived: Number(fullOrder.total),
          reference: fullOrder.paymentReference || `Pedido ${fullOrder.orderNumber}`,
        },
      });
    } catch (err) {
      if (err instanceof SaleError) {
        throw new OrderError(err.message, err.status, err.code);
      }
      throw err;
    }

    const updated = await tx.onlineOrder.update({
      where: { id: fullOrder.id },
      data: {
        status: "COMPLETED",
        convertedSaleId: saleOutcome.sale.id,
        ...(fullOrder.paymentStatus !== "PAID"
          ? { paymentStatus: "PAID", paidAt: new Date() }
          : {}),
      },
      include: ORDER_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        companyId: input.companyId,
        userId: input.userId,
        action: "ONLINE_ORDER_COMPLETED",
        entity: "OnlineOrder",
        entityId: fullOrder.id,
        metadata: {
          orderNumber: fullOrder.orderNumber,
          saleId: saleOutcome.sale.id,
          saleNumber: saleOutcome.sale.saleNumber,
          total: saleOutcome.sale.total,
        },
      },
    });

    return { order: serializeOrder(updated), sale: saleOutcome.sale };
  });
}

/**
 * Marca un pedido como PAID de forma idempotente (desde webhook Stripe/simulado o verificación directa CA-17.3, CA-17.5, CA-17.6).
 */
export async function markOrderPaidIdempotent(input: {
  orderId: string;
  provider: PaymentGatewayMode;
  paymentReference: string;
  eventId?: string;
  eventType?: string;
  payload?: Prisma.InputJsonValue;
}): Promise<{ duplicate: boolean; order: ReturnType<typeof serializePublicOrder> | null }> {
  return prisma.$transaction(async (tx) => {
    if (input.eventId) {
      const existingEvent = await tx.paymentWebhookEvent.findUnique({
        where: { eventId: input.eventId },
      });
      if (existingEvent) {
        const order = await tx.onlineOrder.findUnique({
          where: { id: input.orderId },
          include: ORDER_INCLUDE,
        });
        return { duplicate: true, order: order ? serializePublicOrder(order) : null };
      }

      await tx.paymentWebhookEvent.create({
        data: {
          provider: input.provider,
          eventId: input.eventId,
          eventType: input.eventType || "checkout.session.completed",
          orderId: input.orderId,
          payload: input.payload,
        },
      });
    }

    const existing = await tx.onlineOrder.findUnique({
      where: { id: input.orderId },
      include: ORDER_INCLUDE,
    });

    if (!existing) {
      return { duplicate: false, order: null };
    }

    if (existing.paymentStatus === "PAID") {
      return { duplicate: true, order: serializePublicOrder(existing) };
    }

    const nextPaymentStatus: OnlinePaymentStatus =
      existing.status === "CANCELLED" ? "REFUND_REQUIRED" : "PAID";

    const updated = await tx.onlineOrder.update({
      where: { id: existing.id },
      data: {
        paymentStatus: nextPaymentStatus,
        paymentProvider: input.provider,
        paymentReference: input.paymentReference,
        paidAt: new Date(),
      },
      include: ORDER_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        companyId: existing.companyId,
        userId: null,
        action: "ONLINE_ORDER_PAID",
        entity: "OnlineOrder",
        entityId: existing.id,
        metadata: {
          orderNumber: existing.orderNumber,
          provider: input.provider,
          paymentReference: input.paymentReference,
          eventId: input.eventId || null,
        },
      },
    });

    return { duplicate: false, order: serializePublicOrder(updated) };
  });
}

/**
 * Marca un pago fallido o cancelado permitiendo reintento al cliente (CA-17.4).
 */
export async function markOrderPaymentFailedIdempotent(input: {
  orderId: string;
  provider: PaymentGatewayMode;
  eventId?: string;
  eventType?: string;
  payload?: Prisma.InputJsonValue;
}): Promise<{ duplicate: boolean; order: ReturnType<typeof serializePublicOrder> | null }> {
  return prisma.$transaction(async (tx) => {
    if (input.eventId) {
      const existingEvent = await tx.paymentWebhookEvent.findUnique({
        where: { eventId: input.eventId },
      });
      if (existingEvent) {
        const order = await tx.onlineOrder.findUnique({
          where: { id: input.orderId },
          include: ORDER_INCLUDE,
        });
        return { duplicate: true, order: order ? serializePublicOrder(order) : null };
      }
      await tx.paymentWebhookEvent.create({
        data: {
          provider: input.provider,
          eventId: input.eventId,
          eventType: input.eventType || "payment_intent.payment_failed",
          orderId: input.orderId,
          payload: input.payload,
        },
      });
    }

    const existing = await tx.onlineOrder.findUnique({
      where: { id: input.orderId },
      include: ORDER_INCLUDE,
    });

    if (!existing) return { duplicate: false, order: null };
    if (existing.paymentStatus === "PAID") {
      return { duplicate: true, order: serializePublicOrder(existing) };
    }

    const updated = await tx.onlineOrder.update({
      where: { id: existing.id },
      data: { paymentStatus: "FAILED" },
      include: ORDER_INCLUDE,
    });

    return { duplicate: false, order: serializePublicOrder(updated) };
  });
}

/**
 * Reintento de pago electrónico para un pedido pendiente o fallido (CA-17.4).
 */
export async function retryOnlineOrderPayment(trackingToken: string): Promise<{
  order: ReturnType<typeof serializePublicOrder>;
  paymentSession: PaymentSessionResult;
}> {
  const order = await prisma.onlineOrder.findUnique({
    where: { trackingToken },
    include: ORDER_INCLUDE,
  });

  if (!order) {
    throw new OrderError("Pedido no encontrado", 404);
  }
  if (order.paymentMode !== "ONLINE") {
    throw new OrderError("Este pedido está configurado para pago contra entrega", 400);
  }
  if (order.paymentStatus === "PAID") {
    throw new OrderError("Este pedido ya se encuentra pagado", 409);
  }
  if (order.status === "CANCELLED" || order.status === "COMPLETED") {
    throw new OrderError("No es posible reintentar el pago de un pedido cerrado", 409);
  }

  const paymentSession = await createCheckoutPaymentSession({
    orderId: order.id,
    orderNumber: order.orderNumber,
    trackingToken: order.trackingToken,
    companyId: order.company.id,
    companyName: order.company.name,
    companySlug: order.company.slug,
    currency: order.company.currency,
    customerEmail: order.customerEmail,
    items: order.items.map((it) => ({
      name: it.productName,
      quantity: it.quantity,
      unitPrice: Number(it.unitPrice),
    })),
    totalAmount: Number(order.total),
  });

  const updated = await prisma.onlineOrder.update({
    where: { id: order.id },
    data: {
      paymentStatus: "PENDING",
      paymentProvider: paymentSession.provider,
      paymentSessionId: paymentSession.sessionId,
    },
    include: ORDER_INCLUDE,
  });

  return {
    order: serializePublicOrder(updated),
    paymentSession,
  };
}

/**
 * Verificación directa de sesión de pago cuando el webhook no llegó en desarrollo local (CA-17.6).
 */
export async function verifyPublicOrderPayment(input: {
  trackingToken: string;
  sessionId?: string | null;
  simulatedOutcome?: "success" | "failure";
}) {
  const order = await prisma.onlineOrder.findUnique({
    where: { trackingToken: input.trackingToken },
    include: ORDER_INCLUDE,
  });

  if (!order) {
    throw new OrderError("Pedido no encontrado", 404);
  }

  if (order.paymentStatus === "PAID") {
    return { order: serializePublicOrder(order), verified: true };
  }

  const sessionToCheck = input.sessionId || order.paymentSessionId;
  if (!sessionToCheck) {
    return { order: serializePublicOrder(order), verified: false };
  }

  // En modo simulado, validar coincidencia de sessionId y aplicar resultado solicitado (o confirmar sesión directa CA-17.6)
  if (order.paymentProvider === "SIMULATED" || sessionToCheck.startsWith("cs_sim_")) {
    if (order.paymentSessionId && sessionToCheck !== order.paymentSessionId) {
      throw new OrderError("Identificador de sesión de pago inválido", 400);
    }
    if (input.simulatedOutcome === "failure") {
      const res = await markOrderPaymentFailedIdempotent({
        orderId: order.id,
        provider: "SIMULATED",
        eventId: `evt_sim_fail_${sessionToCheck}`,
        eventType: "payment_intent.payment_failed",
      });
      return { order: res.order || serializePublicOrder(order), verified: false };
    }
    const res = await markOrderPaidIdempotent({
      orderId: order.id,
      provider: "SIMULATED",
      paymentReference: `pi_sim_${sessionToCheck.replace("cs_sim_", "")}`,
      eventId: `evt_sim_verify_${sessionToCheck}`,
      eventType: "checkout.session.completed",
    });
    return { order: res.order || serializePublicOrder(order), verified: true };
  }

  // En modo STRIPE_TEST, consultar directamente a Stripe API (CA-17.6)
  const stripeStatus = await retrieveStripeCheckoutSession(sessionToCheck);
  if (stripeStatus.paid) {
    const res = await markOrderPaidIdempotent({
      orderId: order.id,
      provider: "STRIPE_TEST",
      paymentReference: stripeStatus.paymentReference || sessionToCheck,
      eventId: `evt_stripe_verify_${sessionToCheck}`,
      eventType: "checkout.session.completed",
    });
    return { order: res.order || serializePublicOrder(order), verified: true };
  }

  return { order: serializePublicOrder(order), verified: false };
}
