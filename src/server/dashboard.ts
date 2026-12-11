import { Role } from "@prisma/client";
import { prisma } from "./db";
import { computeOperatingResults, resolvePeriodRange, type FinancePeriodKey } from "./finance";
import { getLowStockCount } from "./inventory";
import { roundMoney } from "@/lib/sales-calculator";

function calcVariationPercent(current: number, previous: number): number | null {
  if (Math.abs(previous) < 1e-9) {
    if (Math.abs(current) < 1e-9) return 0;
    return 100;
  }
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

function toDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toShortLabel(dayKey: string): string {
  const parts = dayKey.split("-");
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}/${parts[1]}`;
}

function enumerateDays(start: Date, end: Date): string[] {
  const days: string[] = [];
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const last = new Date(end);
  last.setHours(0, 0, 0, 0);
  let guard = 0;
  while (cur <= last && guard < 90) {
    days.push(toDayKey(cur));
    cur.setDate(cur.getDate() + 1);
    guard += 1;
  }
  return days;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Efectivo",
  CARD: "Tarjeta",
  TRANSFER: "Transferencia",
  STRIPE: "Pago Online",
};

export interface DashboardPayload {
  role: Role;
  period: FinancePeriodKey;
  isEmpty: boolean;
  kpis: {
    salesTotal?: number;
    salesTotalVariation?: number | null;
    salesCount?: number;
    salesCountVariation?: number | null;
    avgTicket?: number;
    avgTicketVariation?: number | null;
    operatingResult?: number;
    operatingResultVariation?: number | null;
    lowStockCount?: number;
    openQuotesCount?: number;
    pendingOrdersCount?: number;
    customersCount?: number;
    trackedProductsCount?: number;
    totalUnitsInStock?: number;
  };
  charts: {
    salesByDay?: Array<{ date: string; label: string; total: number; count: number }>;
    incomeVsExpense?: Array<{ date: string; label: string; income: number; expense: number }>;
    topProducts?: Array<{ productId: string; name: string; sku: string; quantity: number; revenue: number }>;
    paymentMethods?: Array<{ method: string; label: string; total: number; count: number }>;
  };
  recentSales?: Array<{
    id: string;
    saleNumber: string;
    customerName: string;
    sellerName: string;
    status: string;
    total: number;
    paymentMethod: string;
    createdAt: string;
  }>;
  lowStockProducts?: Array<{
    id: string;
    name: string;
    sku: string;
    currentStock: number;
    minStock: number;
  }>;
  recentMovements?: Array<{
    id: string;
    type: string;
    quantity: number;
    resultingStock: number;
    productName: string;
    productSku: string;
    reason: string | null;
    createdAt: string;
  }>;
}

export async function getDashboardMetrics(input: {
  companyId: string;
  userId: string;
  role: Role;
  period?: string | null;
}): Promise<DashboardPayload> {
  const normalizedPeriod: FinancePeriodKey =
    input.period === "today" || input.period === "7d" || input.period === "month"
      ? input.period
      : "30d";

  const range = resolvePeriodRange(normalizedPeriod);

  // Detectar empresa recién creada sin actividad ni catálogo (CA-03.1 y CA-14.6)
  const [productsCount, salesAllCount, quotesAllCount, finAllCount, ordersAllCount, pendingOrdersCount] =
    await Promise.all([
      prisma.product.count({ where: { companyId: input.companyId, isActive: true } }),
      prisma.sale.count({ where: { companyId: input.companyId } }),
      prisma.quote.count({ where: { companyId: input.companyId } }),
      prisma.financialTransaction.count({ where: { companyId: input.companyId } }),
      prisma.onlineOrder.count({ where: { companyId: input.companyId } }),
      prisma.onlineOrder.count({
        where: {
          companyId: input.companyId,
          status: { in: ["RECEIVED", "CONFIRMED", "READY"] },
        },
      }),
    ]);

  const isEmpty =
    productsCount === 0 &&
    salesAllCount === 0 &&
    quotesAllCount === 0 &&
    finAllCount === 0 &&
    ordersAllCount === 0;

  // 1. Vista adaptada para rol WAREHOUSE (CA-14.4: únicamente existencias e inventario)
  if (input.role === "WAREHOUSE") {
    const [trackedProducts, recentMovements] = await Promise.all([
      prisma.product.findMany({
        where: {
          companyId: input.companyId,
          type: "PRODUCT",
          trackStock: true,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          sku: true,
          currentStock: true,
          minStock: true,
        },
        orderBy: { currentStock: "asc" },
      }),
      prisma.inventoryMovement.findMany({
        where: { companyId: input.companyId },
        include: { product: { select: { name: true, sku: true } } },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
    ]);

    const lowStockProducts = trackedProducts.filter((p) => p.currentStock <= p.minStock);
    const totalUnitsInStock = trackedProducts.reduce((acc, p) => acc + p.currentStock, 0);

    return {
      role: input.role,
      period: normalizedPeriod,
      isEmpty,
      kpis: {
        lowStockCount: lowStockProducts.length,
        trackedProductsCount: trackedProducts.length,
        totalUnitsInStock,
        pendingOrdersCount,
      },
      charts: {},
      lowStockProducts: lowStockProducts.slice(0, 10),
      recentMovements: recentMovements.map((m) => ({
        id: m.id,
        type: m.type,
        quantity: m.quantity,
        resultingStock: m.resultingStock,
        productName: m.product.name,
        productSku: m.product.sku,
        reason: m.reason,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  // 2. Consultas de ventas para OWNER, ADMIN y SELLER (SELLER filtrado estrictamente a sus propias ventas)
  const sellerFilter = input.role === "SELLER" ? { userId: input.userId } : {};

  const currentSalesWhere = {
    companyId: input.companyId,
    status: "CONFIRMED" as const,
    ...sellerFilter,
    ...(range.start && range.end
      ? { createdAt: { gte: range.start, lte: range.end } }
      : {}),
  };

  const prevSalesWhere = {
    companyId: input.companyId,
    status: "CONFIRMED" as const,
    ...sellerFilter,
    ...(range.prevStart && range.prevEnd
      ? { createdAt: { gte: range.prevStart, lte: range.prevEnd } }
      : {}),
  };

  const now = new Date();

  const [currentSales, prevSales, openQuotesCount, recentSalesRaw] = await Promise.all([
    prisma.sale.findMany({
      where: currentSalesWhere,
      include: {
        items: {
          select: {
            productId: true,
            productName: true,
            productSku: true,
            quantity: true,
            netTotal: true,
          },
        },
        payments: { take: 1, select: { method: true, amount: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.sale.findMany({
      where: prevSalesWhere,
      select: { id: true, total: true },
    }),
    prisma.quote.count({
      where: {
        companyId: input.companyId,
        status: { in: ["DRAFT", "SENT", "ACCEPTED"] },
        validUntil: { gte: now },
        ...(input.role === "SELLER" ? { userId: input.userId } : {}),
      },
    }),
    prisma.sale.findMany({
      where: {
        companyId: input.companyId,
        ...sellerFilter,
      },
      include: {
        customer: { select: { name: true } },
        user: { select: { name: true } },
        payments: { take: 1, select: { method: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  const salesTotal = roundMoney(currentSales.reduce((acc, s) => acc + Number(s.total), 0));
  const salesCount = currentSales.length;
  const avgTicket = salesCount > 0 ? roundMoney(salesTotal / salesCount) : 0;

  const prevSalesTotal = roundMoney(prevSales.reduce((acc, s) => acc + Number(s.total), 0));
  const prevSalesCount = prevSales.length;
  const prevAvgTicket = prevSalesCount > 0 ? roundMoney(prevSalesTotal / prevSalesCount) : 0;

  // Serie diaria de ventas confirmadas
  const dayKeys =
    range.start && range.end ? enumerateDays(range.start, range.end) : [toDayKey(now)];
  const salesDayMap = new Map<string, { total: number; count: number }>();
  for (const key of dayKeys) {
    salesDayMap.set(key, { total: 0, count: 0 });
  }

  const productAgg = new Map<
    string,
    { productId: string; name: string; sku: string; quantity: number; revenue: number }
  >();
  const paymentAgg = new Map<string, { method: string; label: string; total: number; count: number }>();

  for (const sale of currentSales) {
    const dk = toDayKey(sale.createdAt);
    const bucket = salesDayMap.get(dk);
    if (bucket) {
      bucket.total = roundMoney(bucket.total + Number(sale.total));
      bucket.count += 1;
    }

    for (const item of sale.items) {
      const existing = productAgg.get(item.productId) || {
        productId: item.productId,
        name: item.productName,
        sku: item.productSku,
        quantity: 0,
        revenue: 0,
      };
      existing.quantity += item.quantity;
      existing.revenue = roundMoney(existing.revenue + Number(item.netTotal));
      productAgg.set(item.productId, existing);
    }

    const method = sale.payments[0]?.method ?? "CASH";
    const payBucket = paymentAgg.get(method) || {
      method,
      label: PAYMENT_METHOD_LABELS[method] || method,
      total: 0,
      count: 0,
    };
    payBucket.total = roundMoney(payBucket.total + Number(sale.total));
    payBucket.count += 1;
    paymentAgg.set(method, payBucket);
  }

  const salesByDay = dayKeys.map((dk) => ({
    date: dk,
    label: toShortLabel(dk),
    total: salesDayMap.get(dk)?.total ?? 0,
    count: salesDayMap.get(dk)?.count ?? 0,
  }));

  const topProducts = Array.from(productAgg.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const paymentMethods = Array.from(paymentAgg.values()).sort((a, b) => b.total - a.total);

  const recentSales = recentSalesRaw.map((s) => ({
    id: s.id,
    saleNumber: s.saleNumber,
    customerName: s.customer?.name ?? "Consumidor final",
    sellerName: s.user.name,
    status: s.status,
    total: Number(s.total),
    paymentMethod: s.payments[0]?.method ?? "CASH",
    createdAt: s.createdAt.toISOString(),
  }));

  // Vista SELLER (CA-14.4): únicamente sus ventas y cotizaciones, sin finanzas ni stock
  if (input.role === "SELLER") {
    return {
      role: input.role,
      period: normalizedPeriod,
      isEmpty,
      kpis: {
        salesTotal,
        salesTotalVariation: calcVariationPercent(salesTotal, prevSalesTotal),
        salesCount,
        salesCountVariation: calcVariationPercent(salesCount, prevSalesCount),
        avgTicket,
        avgTicketVariation: calcVariationPercent(avgTicket, prevAvgTicket),
        openQuotesCount,
        pendingOrdersCount,
      },
      charts: {
        salesByDay,
        topProducts,
        paymentMethods,
      },
      recentSales,
    };
  }

  // 3. Vista completa para OWNER y ADMIN: agrega finanzas, resultado operativo, ingresos vs gastos, stock bajo y clientes
  const [currentResults, prevResults, lowStockCount, customersCount, finTxs] = await Promise.all([
    computeOperatingResults(input.companyId, range),
    computeOperatingResults(input.companyId, { start: range.prevStart, end: range.prevEnd }),
    getLowStockCount(input.companyId),
    prisma.customer.count({ where: { companyId: input.companyId, isActive: true } }),
    prisma.financialTransaction.findMany({
      where: {
        companyId: input.companyId,
        ...(range.start && range.end
          ? { occurredAt: { gte: range.start, lte: range.end } }
          : {}),
      },
      select: {
        type: true,
        origin: true,
        amount: true,
        occurredAt: true,
      },
    }),
  ]);

  // Ingresos efectivos vs gastos reales por día (neutralizando SALE_VOID en ingresos del día sin inflar gastos)
  const finDayMap = new Map<string, { income: number; expense: number }>();
  for (const dk of dayKeys) {
    finDayMap.set(dk, { income: 0, expense: 0 });
  }
  for (const tx of finTxs) {
    const dk = toDayKey(tx.occurredAt);
    const bucket = finDayMap.get(dk);
    if (!bucket) continue;
    const amt = Number(tx.amount);
    if (tx.type === "INCOME") {
      bucket.income = roundMoney(bucket.income + amt);
    } else if (tx.origin === "SALE_VOID") {
      bucket.income = roundMoney(Math.max(0, bucket.income - amt));
    } else {
      bucket.expense = roundMoney(bucket.expense + amt);
    }
  }

  const incomeVsExpense = dayKeys.map((dk) => ({
    date: dk,
    label: toShortLabel(dk),
    income: finDayMap.get(dk)?.income ?? 0,
    expense: finDayMap.get(dk)?.expense ?? 0,
  }));

  return {
    role: input.role,
    period: normalizedPeriod,
    isEmpty,
    kpis: {
      salesTotal,
      salesTotalVariation: calcVariationPercent(salesTotal, prevSalesTotal),
      salesCount,
      salesCountVariation: calcVariationPercent(salesCount, prevSalesCount),
      avgTicket,
      avgTicketVariation: calcVariationPercent(avgTicket, prevAvgTicket),
      operatingResult: currentResults.operatingResult,
      operatingResultVariation: calcVariationPercent(
        currentResults.operatingResult,
        prevResults.operatingResult
      ),
      lowStockCount,
      openQuotesCount,
      pendingOrdersCount,
      customersCount,
    },
    charts: {
      salesByDay,
      incomeVsExpense,
      topProducts,
      paymentMethods,
    },
    recentSales,
  };
}
