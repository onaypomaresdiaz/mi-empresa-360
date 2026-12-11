import { Prisma, InventoryMovementType } from "@prisma/client";
import { prisma } from "./db";

export class InventoryError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "InventoryError";
    this.status = status;
  }
}

export async function getLowStockCount(companyId: string): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ count: number }>>`
    SELECT COUNT(*)::int AS count
    FROM "Product"
    WHERE "companyId" = ${companyId}
      AND "isActive" = true
      AND "type" = 'PRODUCT'
      AND "trackStock" = true
      AND "currentStock" <= "minStock"
  `;
  return rows[0]?.count ?? 0;
}

export interface RegisterMovementInput {
  companyId: string;
  userId: string;
  productId: string;
  type: "ENTRY" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT";
  quantity: number;
  unitCost?: number | null;
  reason?: string | null;
}

export async function registerInventoryMovement(input: RegisterMovementInput) {
  const { companyId, userId, productId, type, quantity, unitCost, reason } = input;

  // 1. Validación estricta de cantidad entera positiva (CA-07.1)
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new InventoryError("La cantidad debe ser un número entero mayor a 0", 400);
  }

  // 2. Motivo obligatorio para ajustes manuales (CA-07.2)
  const trimmedReason = (reason || "").trim();
  if ((type === "ADJUSTMENT_IN" || type === "ADJUSTMENT_OUT") && trimmedReason.length === 0) {
    throw new InventoryError(
      "El motivo es obligatorio para registrar un ajuste manual de inventario",
      400
    );
  }

  if (unitCost !== undefined && unitCost !== null && unitCost < 0) {
    throw new InventoryError("El costo unitario no puede ser negativo", 400);
  }

  // 3. Transacción ACID con actualización condicional atómica en PostgreSQL (CA-07.3, CA-07.6, CA-07.7)
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: productId, companyId },
      select: {
        id: true,
        name: true,
        sku: true,
        type: true,
        trackStock: true,
        isActive: true,
        currentStock: true,
        minStock: true,
      },
    });

    if (!product) {
      throw new InventoryError("Producto no encontrado en esta empresa", 404);
    }

    if (!product.isActive) {
      throw new InventoryError("No se pueden registrar movimientos para un producto inactivo", 400);
    }

    if (product.type === "SERVICE" || !product.trackStock) {
      throw new InventoryError(
        "Este ítem no lleva control de existencias (Servicio o sin seguimiento de stock)",
        400
      );
    }

    let resultingStock: number;
    let signedQuantity: number;

    if (type === "ENTRY" || type === "ADJUSTMENT_IN") {
      const updatedRows = await tx.$queryRaw<Array<{ currentStock: number }>>`
        UPDATE "Product"
        SET "currentStock" = "currentStock" + ${quantity}, "updatedAt" = NOW()
        WHERE "id" = ${productId}
          AND "companyId" = ${companyId}
          AND "type" = 'PRODUCT'
          AND "trackStock" = true
          AND "isActive" = true
        RETURNING "currentStock"
      `;

      if (updatedRows.length === 0) {
        throw new InventoryError("No fue posible actualizar el stock del producto", 409);
      }

      resultingStock = updatedRows[0].currentStock;
      signedQuantity = quantity;
    } else {
      // ADJUSTMENT_OUT: bloqueo condicional atómico de fila en PostgreSQL
      const updatedRows = await tx.$queryRaw<Array<{ currentStock: number }>>`
        UPDATE "Product"
        SET "currentStock" = "currentStock" - ${quantity}, "updatedAt" = NOW()
        WHERE "id" = ${productId}
          AND "companyId" = ${companyId}
          AND "type" = 'PRODUCT'
          AND "trackStock" = true
          AND "isActive" = true
          AND "currentStock" >= ${quantity}
        RETURNING "currentStock"
      `;

      if (updatedRows.length === 0) {
        const fresh = await tx.product.findUnique({
          where: { id: productId },
          select: { currentStock: true },
        });
        const available = fresh?.currentStock ?? 0;
        throw new InventoryError(
          `Stock insuficiente para "${product.name}": solo hay ${available} ${available === 1 ? "unidad disponible" : "unidades disponibles"}`,
          409
        );
      }

      resultingStock = updatedRows[0].currentStock;
      signedQuantity = -quantity;
    }

    const movement = await tx.inventoryMovement.create({
      data: {
        companyId,
        productId,
        userId,
        type: type as InventoryMovementType,
        quantity: signedQuantity,
        resultingStock,
        unitCost:
          unitCost !== undefined && unitCost !== null
            ? new Prisma.Decimal(Number(unitCost).toFixed(2))
            : null,
        reason: trimmedReason || (type === "ENTRY" ? "Entrada de mercancía" : null),
        referenceType: type === "ENTRY" ? "ENTRY" : "ADJUSTMENT",
      },
      include: {
        product: { select: { id: true, name: true, sku: true, minStock: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        userId,
        action: type === "ENTRY" ? "INVENTORY_ENTRY" : "INVENTORY_ADJUSTMENT",
        entity: "InventoryMovement",
        entityId: movement.id,
        metadata: {
          productId,
          sku: product.sku,
          type,
          quantity: signedQuantity,
          resultingStock,
          reason: movement.reason,
        },
      },
    });

    return {
      movement: {
        id: movement.id,
        productId: movement.productId,
        productName: movement.product.name,
        productSku: movement.product.sku,
        type: movement.type,
        quantity: movement.quantity,
        resultingStock: movement.resultingStock,
        unitCost: movement.unitCost !== null ? Number(movement.unitCost) : null,
        reason: movement.reason,
        referenceType: movement.referenceType,
        referenceId: movement.referenceId,
        userName: movement.user.name,
        createdAt: movement.createdAt.toISOString(),
      },
      productStock: {
        id: productId,
        sku: product.sku,
        currentStock: resultingStock,
        minStock: product.minStock,
        isLowStock: resultingStock <= product.minStock,
      },
    };
  });
}
