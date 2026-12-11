import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { roundMoney } from "@/lib/sales-calculator";

const updateTxSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]).optional(),
  categoryId: z.string().trim().min(1).optional(),
  amount: z.coerce.number().gt(0, "El monto debe ser mayor a 0").max(999999999).optional(),
  occurredAt: z.string().trim().optional(),
  description: z.string().trim().min(2, "Descripción muy corta").max(300).optional(),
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
    if (!hasPermission(tenant.role, "finance.view")) {
      return NextResponse.json({ error: "Sin permiso para consultar finanzas" }, { status: 403 });
    }

    const { id } = await params;
    const tx = await prisma.financialTransaction.findFirst({
      where: { id, companyId: tenant.companyId },
      include: {
        category: { select: { id: true, name: true, nature: true, type: true } },
        user: { select: { id: true, name: true } },
        sale: { select: { id: true, saleNumber: true, status: true } },
      },
    });

    if (!tx) {
      return NextResponse.json({ error: "Movimiento financiero no encontrado" }, { status: 404 });
    }

    return NextResponse.json({
      transaction: {
        id: tx.id,
        type: tx.type,
        origin: tx.origin,
        isManual: tx.origin === "MANUAL",
        amount: Number(tx.amount),
        description: tx.description,
        occurredAt: tx.occurredAt.toISOString(),
        createdAt: tx.createdAt.toISOString(),
        categoryId: tx.categoryId,
        categoryName: tx.category.name,
        categoryNature: tx.category.nature,
        userName: tx.user.name,
        saleId: tx.saleId,
        saleNumber: tx.sale?.saleNumber ?? null,
      },
    });
  } catch (error) {
    console.error("Error al consultar movimiento financiero:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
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
    if (!hasPermission(tenant.role, "finance.manage")) {
      return NextResponse.json({ error: "Sin permiso para editar movimientos" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.financialTransaction.findFirst({
      where: { id, companyId: tenant.companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Movimiento financiero no encontrado" }, { status: 404 });
    }

    // CA-13.1: Asientos automáticos de ventas y anulaciones son inmutables
    if (existing.origin !== "MANUAL") {
      return NextResponse.json(
        {
          error:
            "Los movimientos generados automáticamente por ventas o anulaciones son inmutables y no pueden editarse",
        },
        { status: 409 }
      );
    }

    const body = await req.json();
    const parsed = updateTxSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const nextType = parsed.data.type ?? existing.type;
    const nextCategoryId = parsed.data.categoryId ?? existing.categoryId;

    const category = await prisma.financialCategory.findFirst({
      where: { id: nextCategoryId, companyId: tenant.companyId },
    });
    if (!category) {
      return NextResponse.json({ error: "Categoría financiera no encontrada" }, { status: 404 });
    }
    if (category.type !== nextType) {
      return NextResponse.json(
        { error: "La categoría seleccionada no coincide con el tipo de movimiento" },
        { status: 400 }
      );
    }

    let nextOccurredAt = existing.occurredAt;
    if (parsed.data.occurredAt) {
      const candidate =
        parsed.data.occurredAt.length === 10
          ? new Date(`${parsed.data.occurredAt}T12:00:00.000`)
          : new Date(parsed.data.occurredAt);
      if (Number.isNaN(candidate.getTime())) {
        return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
      }
      nextOccurredAt = candidate;
    }

    const nextAmount =
      parsed.data.amount !== undefined ? roundMoney(parsed.data.amount) : Number(existing.amount);

    const updated = await prisma.financialTransaction.update({
      where: { id: existing.id },
      data: {
        type: nextType,
        categoryId: category.id,
        amount: new Prisma.Decimal(nextAmount.toFixed(2)),
        description: parsed.data.description ?? existing.description,
        occurredAt: nextOccurredAt,
      },
      include: {
        category: { select: { id: true, name: true, nature: true, type: true } },
        user: { select: { id: true, name: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "FINANCE_TX_UPDATED",
        entity: "FinancialTransaction",
        entityId: updated.id,
        metadata: { type: updated.type, amount: nextAmount, description: updated.description },
      },
    });

    return NextResponse.json({
      success: true,
      transaction: {
        id: updated.id,
        type: updated.type,
        origin: updated.origin,
        isManual: true,
        amount: Number(updated.amount),
        description: updated.description,
        occurredAt: updated.occurredAt.toISOString(),
        createdAt: updated.createdAt.toISOString(),
        categoryId: updated.categoryId,
        categoryName: updated.category.name,
        categoryNature: updated.category.nature,
        userName: updated.user.name,
        saleId: null,
        saleNumber: null,
        saleStatus: null,
      },
    });
  } catch (error) {
    console.error("Error al actualizar movimiento financiero:", error);
    return NextResponse.json({ error: "Error interno al actualizar movimiento" }, { status: 500 });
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
    if (!hasPermission(tenant.role, "finance.manage")) {
      return NextResponse.json({ error: "Sin permiso para eliminar movimientos" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.financialTransaction.findFirst({
      where: { id, companyId: tenant.companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Movimiento financiero no encontrado" }, { status: 404 });
    }

    // CA-13.1: Asientos automáticos de ventas y anulaciones son inmutables
    if (existing.origin !== "MANUAL") {
      return NextResponse.json(
        {
          error:
            "Los movimientos generados automáticamente por ventas o anulaciones son inmutables y no pueden eliminarse",
        },
        { status: 409 }
      );
    }

    await prisma.financialTransaction.delete({ where: { id: existing.id } });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "FINANCE_TX_DELETED",
        entity: "FinancialTransaction",
        entityId: existing.id,
        metadata: {
          type: existing.type,
          amount: Number(existing.amount),
          description: existing.description,
        },
      },
    });

    return NextResponse.json({ success: true, id: existing.id });
  } catch (error) {
    console.error("Error al eliminar movimiento financiero:", error);
    return NextResponse.json({ error: "Error interno al eliminar movimiento" }, { status: 500 });
  }
}
