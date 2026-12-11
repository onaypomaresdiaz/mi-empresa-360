import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { FinancialTransactionType, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import {
  computeOperatingResults,
  ensureDefaultFinancialCategories,
  resolvePeriodRange,
} from "@/server/finance";
import { roundMoney } from "@/lib/sales-calculator";

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "finance.view")) {
      return NextResponse.json(
        { error: "No dispone de permisos para consultar movimientos financieros" },
        { status: 403 }
      );
    }

    await ensureDefaultFinancialCategories(tenant.companyId);

    const sp = req.nextUrl.searchParams;
    const period = sp.get("period") || "30d";
    const dateFrom = sp.get("dateFrom");
    const dateTo = sp.get("dateTo");
    const type = (sp.get("type") || "").trim();
    const categoryId = (sp.get("categoryId") || "").trim();
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "25", 10) || 25));

    const range = resolvePeriodRange(period, dateFrom, dateTo);

    const where: Prisma.FinancialTransactionWhereInput = {
      companyId: tenant.companyId,
    };

    if (range.start || range.end) {
      where.occurredAt = {
        ...(range.start ? { gte: range.start } : {}),
        ...(range.end ? { lte: range.end } : {}),
      };
    }

    if (type === "INCOME" || type === "EXPENSE") {
      where.type = type as FinancialTransactionType;
    }

    if (categoryId && categoryId !== "ALL") {
      where.categoryId = categoryId;
    }

    const [total, transactions, results] = await Promise.all([
      prisma.financialTransaction.count({ where }),
      prisma.financialTransaction.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, nature: true, type: true } },
          user: { select: { id: true, name: true } },
          sale: { select: { id: true, saleNumber: true, status: true } },
        },
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      computeOperatingResults(tenant.companyId, range),
    ]);

    return NextResponse.json({
      transactions: transactions.map((tx) => ({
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
        saleStatus: tx.sale?.status ?? null,
      })),
      results,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    console.error("Error al listar movimientos financieros:", error);
    return NextResponse.json(
      { error: "Error interno al consultar movimientos financieros" },
      { status: 500 }
    );
  }
}

const createTxSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  categoryId: z.string().trim().min(1, "Debe seleccionar una categoría"),
  amount: z.coerce.number().gt(0, "El monto debe ser mayor a 0").max(999999999),
  occurredAt: z.string().trim().optional(),
  description: z.string().trim().min(2, "Ingrese una descripción (mínimo 2 caracteres)").max(300),
});

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "finance.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para registrar movimientos financieros" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = createTxSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Datos de movimiento inválidos" },
        { status: 400 }
      );
    }

    const { type, categoryId, amount, occurredAt, description } = parsed.data;

    // Aislamiento de categoría por empresa
    const category = await prisma.financialCategory.findFirst({
      where: { id: categoryId, companyId: tenant.companyId },
    });
    if (!category) {
      return NextResponse.json({ error: "Categoría financiera no encontrada" }, { status: 404 });
    }
    if (category.type !== type) {
      return NextResponse.json(
        { error: "La categoría seleccionada no corresponde al tipo de movimiento" },
        { status: 400 }
      );
    }

    let parsedDate = new Date();
    if (occurredAt) {
      const candidate =
        occurredAt.length === 10 ? new Date(`${occurredAt}T12:00:00.000`) : new Date(occurredAt);
      if (Number.isNaN(candidate.getTime())) {
        return NextResponse.json({ error: "La fecha indicada no es válida" }, { status: 400 });
      }
      parsedDate = candidate;
    }

    const roundedAmount = roundMoney(amount);

    const created = await prisma.financialTransaction.create({
      data: {
        companyId: tenant.companyId,
        categoryId: category.id,
        userId: tenant.userId,
        type,
        origin: "MANUAL",
        amount: new Prisma.Decimal(roundedAmount.toFixed(2)),
        description,
        occurredAt: parsedDate,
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
        action: "FINANCE_TX_CREATED",
        entity: "FinancialTransaction",
        entityId: created.id,
        metadata: { type, amount: roundedAmount, categoryName: category.name, description },
      },
    });

    return NextResponse.json(
      {
        success: true,
        transaction: {
          id: created.id,
          type: created.type,
          origin: created.origin,
          isManual: true,
          amount: Number(created.amount),
          description: created.description,
          occurredAt: created.occurredAt.toISOString(),
          createdAt: created.createdAt.toISOString(),
          categoryId: created.categoryId,
          categoryName: created.category.name,
          categoryNature: created.category.nature,
          userName: created.user.name,
          saleId: null,
          saleNumber: null,
          saleStatus: null,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error al registrar movimiento financiero:", error);
    return NextResponse.json(
      { error: "Error interno al registrar movimiento financiero" },
      { status: 500 }
    );
  }
}
