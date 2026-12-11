import { prisma } from "./db";

/**
 * Redondeo Half-Up exacto a 2 decimales preservando el signo (para márgenes, resultado operativo y flujo de caja negativos).
 */
export function roundSignedMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const rounded = Math.floor(Math.abs(value) * 100 + 0.5 + 1e-10) / 100;
  return rounded === 0 ? 0 : sign * rounded;
}

export type FinancePeriodKey = "today" | "7d" | "30d" | "month" | "all";

export interface PeriodRange {
  period: FinancePeriodKey;
  start: Date | null;
  end: Date | null;
  prevStart: Date | null;
  prevEnd: Date | null;
}

export function resolvePeriodRange(
  periodParam?: string | null,
  dateFrom?: string | null,
  dateTo?: string | null
): PeriodRange {
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  if (dateFrom || dateTo) {
    const start = dateFrom
      ? new Date(dateFrom.length === 10 ? `${dateFrom}T00:00:00.000` : dateFrom)
      : null;
    const end = dateTo
      ? new Date(dateTo.length === 10 ? `${dateTo}T23:59:59.999` : dateTo)
      : endOfToday;
    const validStart = start && !Number.isNaN(start.getTime()) ? start : null;
    const validEnd = end && !Number.isNaN(end.getTime()) ? end : endOfToday;
    let prevStart: Date | null = null;
    let prevEnd: Date | null = null;
    if (validStart && validEnd) {
      const durationMs = Math.max(86400000, validEnd.getTime() - validStart.getTime() + 1);
      prevEnd = new Date(validStart.getTime() - 1);
      prevStart = new Date(prevEnd.getTime() - durationMs + 1);
    }
    return { period: "30d", start: validStart, end: validEnd, prevStart, prevEnd };
  }

  const normalized = (periodParam || "30d").toLowerCase().trim() as FinancePeriodKey;

  if (normalized === "all") {
    return { period: "all", start: null, end: null, prevStart: null, prevEnd: null };
  }

  if (normalized === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setHours(0, 0, 0, 0);
    return { period: "today", start, end: endOfToday, prevStart, prevEnd };
  }

  if (normalized === "7d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - 6);
    prevStart.setHours(0, 0, 0, 0);
    return { period: "7d", start, end: endOfToday, prevStart, prevEnd };
  }

  if (normalized === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), 1, 0, 0, 0, 0);
    return { period: "month", start, end: endOfToday, prevStart, prevEnd };
  }

  // Default: 30d
  const start = new Date(now);
  start.setDate(start.getDate() - 29);
  start.setHours(0, 0, 0, 0);
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - 29);
  prevStart.setHours(0, 0, 0, 0);
  return { period: "30d", start, end: endOfToday, prevStart, prevEnd };
}

const DEFAULT_CATEGORIES: Array<{
  name: string;
  type: "INCOME" | "EXPENSE";
  nature: "OPERATING" | "INVENTORY_PURCHASE" | "OTHER";
  isSystem: boolean;
}> = [
  { name: "Ventas", type: "INCOME", nature: "OPERATING", isSystem: true },
  { name: "Otros ingresos", type: "INCOME", nature: "OTHER", isSystem: false },
  { name: "Alquiler y servicios", type: "EXPENSE", nature: "OPERATING", isSystem: false },
  { name: "Nómina y personal", type: "EXPENSE", nature: "OPERATING", isSystem: false },
  { name: "Marketing y publicidad", type: "EXPENSE", nature: "OPERATING", isSystem: false },
  { name: "Compra de inventario", type: "EXPENSE", nature: "INVENTORY_PURCHASE", isSystem: false },
  { name: "Otros gastos", type: "EXPENSE", nature: "OTHER", isSystem: false },
];

export async function ensureDefaultFinancialCategories(companyId: string) {
  const existing = await prisma.financialCategory.findMany({
    where: { companyId },
    orderBy: [{ isSystem: "desc" }, { type: "asc" }, { name: "asc" }],
  });

  const existingKeys = new Set(existing.map((c) => `${c.type}:${c.name.toLowerCase()}`));
  const toCreate = DEFAULT_CATEGORIES.filter(
    (def) => !existingKeys.has(`${def.type}:${def.name.toLowerCase()}`)
  );

  if (toCreate.length > 0) {
    await prisma.financialCategory.createMany({
      data: toCreate.map((def) => ({
        companyId,
        name: def.name,
        type: def.type,
        nature: def.nature,
        isSystem: def.isSystem,
      })),
    });

    return prisma.financialCategory.findMany({
      where: { companyId },
      orderBy: [{ isSystem: "desc" }, { type: "asc" }, { name: "asc" }],
    });
  }

  return existing;
}

export interface OperatingResultsSummary {
  netSales: number;
  costOfSales: number;
  grossMargin: number;
  operatingExpenses: number;
  operatingResult: number;
  manualIncome: number;
  inventoryPurchases: number;
  otherExpenses: number;
  totalInflows: number;
  totalOutflows: number;
  netCashflow: number;
  confirmedSalesCount: number;
  voidedSalesCount: number;
}

/**
 * Calcula el Estado de Resultados Operativo y Flujo de Caja Neto del periodo (CA-13.4, CA-13.5).
 * Identidad matemática garantizada:
 * - Ventas netas = Ingresos por ventas (SALE/ONLINE_ORDER) - Contraasientos de anulación (SALE_VOID)
 * - Costo de ventas = SUM(SaleItem.unitCost * SaleItem.quantity) únicamente de ventas CONFIRMED
 * - Margen bruto = Ventas netas - Costo de ventas
 * - Gastos operativos = Gastos manuales en categorías con nature = OPERATING
 * - Resultado operativo = Margen bruto - Gastos operativos
 * - Flujo de caja neto = Total entradas (INCOME) - Total salidas (EXPENSE)
 * Nota: una venta anulada aporta +T en SALE y -T en SALE_VOID => impacto neto = 0 en ventas, costo, margen, resultado y flujo de caja.
 */
export async function computeOperatingResults(
  companyId: string,
  range: { start: Date | null; end: Date | null }
): Promise<OperatingResultsSummary> {
  const dateFilter =
    range.start || range.end
      ? {
          ...(range.start ? { gte: range.start } : {}),
          ...(range.end ? { lte: range.end } : {}),
        }
      : undefined;

  const [transactions, sales] = await Promise.all([
    prisma.financialTransaction.findMany({
      where: {
        companyId,
        ...(dateFilter ? { occurredAt: dateFilter } : {}),
      },
      include: {
        category: { select: { id: true, name: true, nature: true, type: true } },
      },
    }),
    prisma.sale.findMany({
      where: {
        companyId,
        ...(dateFilter ? { createdAt: dateFilter } : {}),
      },
      select: {
        id: true,
        status: true,
        total: true,
        items: {
          select: {
            quantity: true,
            unitCost: true,
          },
        },
      },
    }),
  ]);

  let saleIncome = 0;
  let saleVoidReversals = 0;
  let manualIncome = 0;
  let operatingExpenses = 0;
  let inventoryPurchases = 0;
  let otherExpenses = 0;
  let totalInflows = 0;
  let totalOutflows = 0;

  for (const tx of transactions) {
    const amt = Number(tx.amount);
    if (tx.type === "INCOME") {
      totalInflows += amt;
      if (tx.origin === "SALE" || tx.origin === "ONLINE_ORDER") {
        saleIncome += amt;
      } else {
        manualIncome += amt;
      }
    } else {
      totalOutflows += amt;
      if (tx.origin === "SALE_VOID") {
        saleVoidReversals += amt;
      } else {
        const nature = tx.category?.nature || "OPERATING";
        if (nature === "OPERATING") {
          operatingExpenses += amt;
        } else if (nature === "INVENTORY_PURCHASE") {
          inventoryPurchases += amt;
        } else {
          otherExpenses += amt;
        }
      }
    }
  }

  let costOfSales = 0;
  let confirmedSalesCount = 0;
  let voidedSalesCount = 0;

  for (const s of sales) {
    if (s.status === "CONFIRMED") {
      confirmedSalesCount += 1;
      for (const item of s.items) {
        costOfSales += Number(item.unitCost) * item.quantity;
      }
    } else if (s.status === "VOIDED") {
      voidedSalesCount += 1;
    }
  }

  const netSales = roundSignedMoney(saleIncome - saleVoidReversals);
  const roundedCostOfSales = roundSignedMoney(costOfSales);
  const grossMargin = roundSignedMoney(netSales - roundedCostOfSales);
  const roundedOpEx = roundSignedMoney(operatingExpenses);
  const operatingResult = roundSignedMoney(grossMargin - roundedOpEx);
  const netCashflow = roundSignedMoney(totalInflows - totalOutflows);

  return {
    netSales,
    costOfSales: roundedCostOfSales,
    grossMargin,
    operatingExpenses: roundedOpEx,
    operatingResult,
    manualIncome: roundSignedMoney(manualIncome),
    inventoryPurchases: roundSignedMoney(inventoryPurchases),
    otherExpenses: roundSignedMoney(otherExpenses),
    totalInflows: roundSignedMoney(totalInflows),
    totalOutflows: roundSignedMoney(totalOutflows),
    netCashflow,
    confirmedSalesCount,
    voidedSalesCount,
  };
}
