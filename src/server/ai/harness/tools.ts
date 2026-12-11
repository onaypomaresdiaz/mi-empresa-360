import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/server/db";
import { hasPermission } from "@/server/permissions";
import { sanitizeUntrustedText } from "@/server/ai/harness/guardrails";
import type { ReadOnlyToolDefinition, ToolExecutionContext } from "@/server/ai/harness/types";

/**
 * Registro oficial de herramientas de SOLO LECTURA del Arnés de IA (HU-19 / HU-20).
 * Reglas de contrato:
 * 1. Todas las herramientas son estrictamente `access: "READ_ONLY"`.
 * 2. El `companyId` jamás se acepta como parámetro de entrada (`.strict()` rechaza campos extra);
 *    siempre se inyecta desde `ToolExecutionContext` resuelto en el servidor.
 * 3. Jamás exponen correos, teléfonos ni direcciones de clientes (CA-19.10).
 * 4. Jamás exponen costos ni márgenes al rol `SELLER` (CA-06.7 / CA-19.4 / CA-19.6).
 * 5. Todo texto libre de la BD se sanitiza contra inyección de instrucciones (CA-19.6).
 */

type PeriodKey = "today" | "week" | "month" | "quarter" | "year" | "all";

function resolvePeriodRange(period: PeriodKey): { start: Date | null; label: string } {
  const now = new Date();
  switch (period) {
    case "today": {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      return { start, label: "hoy" };
    }
    case "week": {
      const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      return { start, label: "últimos 7 días" };
    }
    case "month": {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      return { start, label: "este mes" };
    }
    case "quarter": {
      const start = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      return { start, label: "últimos 90 días" };
    }
    case "year": {
      const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      return { start, label: "este año" };
    }
    case "all":
    default:
      return { start: null, label: "histórico completo" };
  }
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const periodEnumSchema = z.enum(["today", "week", "month", "quarter", "year", "all"]);

export const ASSISTANT_TOOLS: readonly ReadOnlyToolDefinition[] = [
  // 1. Resumen de ventas
  {
    name: "get_sales_summary",
    label: "Resumen de ventas",
    description:
      "Consulta el resumen real de ventas confirmadas, ticket promedio, descuentos, canales y ventas anuladas de la empresa activa en el periodo solicitado.",
    access: "READ_ONLY",
    requiredPermission: "sales.view",
    inputSchema: z
      .object({
        period: periodEnumSchema.optional().default("month"),
      })
      .strict(),
    outputSchema: z.object({
      periodLabel: z.string(),
      currency: z.string(),
      confirmedCount: z.number().int(),
      voidedCount: z.number().int(),
      totalRevenue: z.number(),
      averageTicket: z.number(),
      discountTotal: z.number(),
      byChannel: z.record(z.string(), z.object({ count: z.number(), total: z.number() })),
    }),
    jsonParameters: {
      type: "OBJECT",
      properties: {
        period: {
          type: "STRING",
          description: "Periodo a consultar: today, week, month, quarter, year o all.",
          enum: ["today", "week", "month", "quarter", "year", "all"],
        },
      },
    },
    async execute(args, ctx) {
      const period = (args.period as PeriodKey) || "month";
      const { start, label } = resolvePeriodRange(period);

      const sales = await prisma.sale.findMany({
        where: {
          companyId: ctx.companyId,
          ...(start ? { createdAt: { gte: start } } : {}),
        },
        select: {
          status: true,
          channel: true,
          total: true,
          discountTotal: true,
        },
      });

      const confirmed = sales.filter((s) => s.status === "CONFIRMED");
      const voidedCount = sales.length - confirmed.length;
      let totalRevenue = 0;
      let discountTotal = 0;
      const byChannel: Record<string, { count: number; total: number }> = {};

      for (const s of confirmed) {
        const t = Number(s.total);
        const d = Number(s.discountTotal);
        totalRevenue += t;
        discountTotal += d;
        const ch = String(s.channel);
        if (!byChannel[ch]) byChannel[ch] = { count: 0, total: 0 };
        byChannel[ch].count += 1;
        byChannel[ch].total = round2(byChannel[ch].total + t);
      }

      const confirmedCount = confirmed.length;
      const averageTicket = confirmedCount > 0 ? round2(totalRevenue / confirmedCount) : 0;

      return {
        rowCount: sales.length,
        data: {
          periodLabel: label,
          currency: ctx.currency,
          confirmedCount,
          voidedCount,
          totalRevenue: round2(totalRevenue),
          averageTicket,
          discountTotal: round2(discountTotal),
          byChannel,
        },
      };
    },
  },

  // 2. Productos con stock bajo / alertas de inventario
  {
    name: "get_low_stock_products",
    label: "Stock bajo e inventario",
    description:
      "Lista los productos físicos activos con existencias iguales o inferiores a su stock mínimo (incluidos agotados) y un resumen del inventario de la empresa activa.",
    access: "READ_ONLY",
    requiredPermission: "inventory.view",
    inputSchema: z
      .object({
        limit: z.number().int().min(1).max(25).optional().default(10),
        includeCatalogNotes: z.boolean().optional().default(false),
      })
      .strict(),
    outputSchema: z.object({
      lowStockCount: z.number().int(),
      outOfStockCount: z.number().int(),
      totalTrackedProducts: z.number().int(),
      items: z.array(
        z.object({
          sku: z.string(),
          name: z.string(),
          currentStock: z.number().int(),
          minStock: z.number().int(),
          deficit: z.number().int(),
          price: z.number(),
          summaryNote: z.string().optional(),
        })
      ),
    }),
    jsonParameters: {
      type: "OBJECT",
      properties: {
        limit: {
          type: "INTEGER",
          description: "Cantidad máxima de productos en alerta a devolver (1 a 25).",
        },
        includeCatalogNotes: {
          type: "BOOLEAN",
          description: "Incluye un extracto sanitizado de la descripción del producto.",
        },
      },
    },
    async execute(args, ctx) {
      const limit = typeof args.limit === "number" ? args.limit : 10;
      const includeNotes = Boolean(args.includeCatalogNotes);

      const tracked = await prisma.product.findMany({
        where: {
          companyId: ctx.companyId,
          isActive: true,
          type: "PRODUCT",
          trackStock: true,
        },
        select: {
          sku: true,
          name: true,
          description: true,
          currentStock: true,
          minStock: true,
          price: true,
        },
        orderBy: [{ currentStock: "asc" }, { name: "asc" }],
      });

      const lowStock = tracked.filter((p) => p.currentStock <= p.minStock);
      const outOfStockCount = tracked.filter((p) => p.currentStock <= 0).length;

      const items = lowStock.slice(0, limit).map((p) => ({
        sku: sanitizeUntrustedText(p.sku, 40),
        name: sanitizeUntrustedText(p.name, 80),
        currentStock: p.currentStock,
        minStock: p.minStock,
        deficit: Math.max(0, p.minStock - p.currentStock),
        price: round2(Number(p.price)),
        ...(includeNotes && p.description
          ? { summaryNote: sanitizeUntrustedText(p.description, 120) }
          : {}),
      }));

      return {
        rowCount: lowStock.length,
        data: {
          lowStockCount: lowStock.length,
          outOfStockCount,
          totalTrackedProducts: tracked.length,
          items,
        },
      };
    },
  },

  // 3. Productos más vendidos
  {
    name: "get_top_selling_products",
    label: "Productos más vendidos",
    description:
      "Obtiene el ranking de productos y servicios más vendidos por unidades e ingresos en ventas confirmadas de la empresa activa.",
    access: "READ_ONLY",
    requiredPermission: "sales.view",
    inputSchema: z
      .object({
        period: periodEnumSchema.optional().default("all"),
        limit: z.number().int().min(1).max(20).optional().default(5),
      })
      .strict(),
    outputSchema: z.object({
      periodLabel: z.string(),
      currency: z.string(),
      items: z.array(
        z.object({
          sku: z.string(),
          name: z.string(),
          unitsSold: z.number().int(),
          revenue: z.number(),
        })
      ),
    }),
    jsonParameters: {
      type: "OBJECT",
      properties: {
        period: {
          type: "STRING",
          description: "Periodo del ranking: today, week, month, quarter, year o all.",
          enum: ["today", "week", "month", "quarter", "year", "all"],
        },
        limit: {
          type: "INTEGER",
          description: "Número máximo de productos a listar (1 a 20).",
        },
      },
    },
    async execute(args, ctx) {
      const period = (args.period as PeriodKey) || "all";
      const limit = typeof args.limit === "number" ? args.limit : 5;
      const { start, label } = resolvePeriodRange(period);

      const saleItems = await prisma.saleItem.findMany({
        where: {
          sale: {
            companyId: ctx.companyId,
            status: "CONFIRMED",
            ...(start ? { createdAt: { gte: start } } : {}),
          },
        },
        select: {
          productId: true,
          productSku: true,
          productName: true,
          quantity: true,
          netTotal: true,
        },
      });

      const agg = new Map<
        string,
        { sku: string; name: string; unitsSold: number; revenue: number }
      >();
      for (const item of saleItems) {
        const prev = agg.get(item.productId) || {
          sku: sanitizeUntrustedText(item.productSku, 40),
          name: sanitizeUntrustedText(item.productName, 80),
          unitsSold: 0,
          revenue: 0,
        };
        prev.unitsSold += item.quantity;
        prev.revenue = round2(prev.revenue + Number(item.netTotal));
        agg.set(item.productId, prev);
      }

      const items = Array.from(agg.values())
        .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
        .slice(0, limit);

      return {
        rowCount: items.length,
        data: {
          periodLabel: label,
          currency: ctx.currency,
          items,
        },
      };
    },
  },

  // 4. Pedidos online pendientes (sin PII de contacto)
  {
    name: "get_pending_orders",
    label: "Pedidos online pendientes",
    description:
      "Consulta los pedidos del catálogo digital pendientes de atención o entrega (Recibidos, Confirmados y Listos) de la empresa activa sin datos personales de contacto.",
    access: "READ_ONLY",
    requiredPermission: "orders.view",
    inputSchema: z
      .object({
        limit: z.number().int().min(1).max(20).optional().default(10),
      })
      .strict(),
    outputSchema: z.object({
      currency: z.string(),
      totalPendingCount: z.number().int(),
      totalPendingAmount: z.number(),
      byStatus: z.record(z.string(), z.number().int()),
      paidPendingCount: z.number().int(),
      refundRequiredCount: z.number().int(),
      recentOrders: z.array(
        z.object({
          orderNumber: z.string(),
          status: z.string(),
          paymentStatus: z.string(),
          deliveryType: z.string(),
          total: z.number(),
          itemCount: z.number().int(),
        })
      ),
    }),
    jsonParameters: {
      type: "OBJECT",
      properties: {
        limit: {
          type: "INTEGER",
          description: "Cantidad máxima de pedidos recientes a mostrar (1 a 20).",
        },
      },
    },
    async execute(args, ctx) {
      const limit = typeof args.limit === "number" ? args.limit : 10;

      const [pendingOrders, refundRequiredCount] = await Promise.all([
        prisma.onlineOrder.findMany({
          where: {
            companyId: ctx.companyId,
            status: { in: ["RECEIVED", "CONFIRMED", "READY"] },
          },
          select: {
            orderNumber: true,
            status: true,
            paymentStatus: true,
            deliveryType: true,
            total: true,
            _count: { select: { items: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.onlineOrder.count({
          where: {
            companyId: ctx.companyId,
            paymentStatus: "REFUND_REQUIRED",
          },
        }),
      ]);

      const byStatus: Record<string, number> = { RECEIVED: 0, CONFIRMED: 0, READY: 0 };
      let totalPendingAmount = 0;
      let paidPendingCount = 0;

      for (const o of pendingOrders) {
        byStatus[o.status] = (byStatus[o.status] || 0) + 1;
        totalPendingAmount += Number(o.total);
        if (o.paymentStatus === "PAID") paidPendingCount += 1;
      }

      const recentOrders = pendingOrders.slice(0, limit).map((o) => ({
        orderNumber: o.orderNumber,
        status: o.status,
        paymentStatus: o.paymentStatus,
        deliveryType: o.deliveryType,
        total: round2(Number(o.total)),
        itemCount: o._count.items,
      }));

      return {
        rowCount: pendingOrders.length,
        data: {
          currency: ctx.currency,
          totalPendingCount: pendingOrders.length,
          totalPendingAmount: round2(totalPendingAmount),
          byStatus,
          paidPendingCount,
          refundRequiredCount,
          recentOrders,
        },
      };
    },
  },

  // 5. Resumen de cotizaciones
  {
    name: "get_quotes_summary",
    label: "Cotizaciones comerciales",
    description:
      "Resume las cotizaciones comerciales de la empresa activa por estado, importe pendiente y tasa de conversión a venta.",
    access: "READ_ONLY",
    requiredPermission: "quotes.manage",
    inputSchema: z
      .object({
        limit: z.number().int().min(1).max(20).optional().default(5),
      })
      .strict(),
    outputSchema: z.object({
      currency: z.string(),
      totalCount: z.number().int(),
      openCount: z.number().int(),
      openAmount: z.number(),
      convertedCount: z.number().int(),
      conversionRatePct: z.number(),
      byStatus: z.record(z.string(), z.number().int()),
      recentOpenQuotes: z.array(
        z.object({
          quoteNumber: z.string(),
          status: z.string(),
          total: z.number(),
          validUntil: z.string(),
        })
      ),
    }),
    jsonParameters: {
      type: "OBJECT",
      properties: {
        limit: {
          type: "INTEGER",
          description: "Cantidad máxima de cotizaciones abiertas a devolver (1 a 20).",
        },
      },
    },
    async execute(args, ctx) {
      const limit = typeof args.limit === "number" ? args.limit : 5;
      const now = new Date();

      const quotes = await prisma.quote.findMany({
        where: { companyId: ctx.companyId },
        select: {
          quoteNumber: true,
          status: true,
          total: true,
          validUntil: true,
        },
        orderBy: { createdAt: "desc" },
      });

      const byStatus: Record<string, number> = {};
      let openCount = 0;
      let openAmount = 0;
      let convertedCount = 0;
      const openList: Array<{
        quoteNumber: string;
        status: string;
        total: number;
        validUntil: string;
      }> = [];

      for (const q of quotes) {
        const effectiveStatus =
          (q.status === "DRAFT" || q.status === "SENT" || q.status === "ACCEPTED") &&
          q.validUntil < now
            ? "EXPIRED"
            : q.status;

        byStatus[effectiveStatus] = (byStatus[effectiveStatus] || 0) + 1;
        if (effectiveStatus === "CONVERTED") convertedCount += 1;
        if (
          effectiveStatus === "DRAFT" ||
          effectiveStatus === "SENT" ||
          effectiveStatus === "ACCEPTED"
        ) {
          openCount += 1;
          openAmount += Number(q.total);
          if (openList.length < limit) {
            openList.push({
              quoteNumber: q.quoteNumber,
              status: effectiveStatus,
              total: round2(Number(q.total)),
              validUntil: q.validUntil.toISOString().slice(0, 10),
            });
          }
        }
      }

      const conversionRatePct =
        quotes.length > 0 ? round2((convertedCount / quotes.length) * 100) : 0;

      return {
        rowCount: quotes.length,
        data: {
          currency: ctx.currency,
          totalCount: quotes.length,
          openCount,
          openAmount: round2(openAmount),
          convertedCount,
          conversionRatePct,
          byStatus,
          recentOpenQuotes: openList,
        },
      };
    },
  },

  // 6. Mejores clientes (STRICT: cero correos, teléfonos ni direcciones — CA-19.10)
  {
    name: "get_top_customers",
    label: "Mejores clientes",
    description:
      "Lista los clientes activos con mayor volumen de compra confirmada en la empresa activa (solo nombre comercial, origen y métricas; sin correos, teléfonos ni direcciones).",
    access: "READ_ONLY",
    requiredPermission: "customers.manage",
    inputSchema: z
      .object({
        limit: z.number().int().min(1).max(20).optional().default(5),
      })
      .strict(),
    outputSchema: z.object({
      currency: z.string(),
      totalActiveCustomers: z.number().int(),
      customers: z.array(
        z.object({
          name: z.string(),
          source: z.string(),
          purchaseCount: z.number().int(),
          totalSpent: z.number(),
          averageTicket: z.number(),
        })
      ),
    }),
    jsonParameters: {
      type: "OBJECT",
      properties: {
        limit: {
          type: "INTEGER",
          description: "Cantidad máxima de clientes a devolver (1 a 20).",
        },
      },
    },
    async execute(args, ctx) {
      const limit = typeof args.limit === "number" ? args.limit : 5;

      const customers = await prisma.customer.findMany({
        where: {
          companyId: ctx.companyId,
          isActive: true,
        },
        select: {
          name: true,
          source: true,
          sales: {
            where: { status: "CONFIRMED" },
            select: { total: true },
          },
        },
      });

      const ranked = customers
        .map((c) => {
          const purchaseCount = c.sales.length;
          const totalSpent = round2(c.sales.reduce((acc, s) => acc + Number(s.total), 0));
          return {
            name: sanitizeUntrustedText(c.name, 80),
            source: c.source,
            purchaseCount,
            totalSpent,
            averageTicket: purchaseCount > 0 ? round2(totalSpent / purchaseCount) : 0,
          };
        })
        .sort((a, b) => b.totalSpent - a.totalSpent || b.purchaseCount - a.purchaseCount)
        .slice(0, limit);

      return {
        rowCount: ranked.length,
        data: {
          currency: ctx.currency,
          totalActiveCustomers: customers.length,
          customers: ranked,
        },
      };
    },
  },

  // 7. Resumen financiero y resultado operativo (SOLO OWNER / ADMIN)
  {
    name: "get_financial_summary",
    label: "Resumen financiero",
    description:
      "Calcula ingresos efectivos, gastos operativos, compras de inventario, resultado operativo neto y margen de la empresa activa (restringido a Propietario y Administrador).",
    access: "READ_ONLY",
    requiredPermission: "finance.view",
    inputSchema: z
      .object({
        period: periodEnumSchema.optional().default("month"),
      })
      .strict(),
    outputSchema: z.object({
      periodLabel: z.string(),
      currency: z.string(),
      totalIncome: z.number(),
      operatingExpenses: z.number(),
      inventoryPurchases: z.number(),
      otherExpenses: z.number(),
      operatingResult: z.number(),
      operatingMarginPct: z.number(),
      topExpenseCategories: z.array(
        z.object({
          name: z.string(),
          total: z.number(),
        })
      ),
    }),
    jsonParameters: {
      type: "OBJECT",
      properties: {
        period: {
          type: "STRING",
          description: "Periodo financiero: today, week, month, quarter, year o all.",
          enum: ["today", "week", "month", "quarter", "year", "all"],
        },
      },
    },
    async execute(args, ctx) {
      const period = (args.period as PeriodKey) || "month";
      const { start, label } = resolvePeriodRange(period);

      const txs = await prisma.financialTransaction.findMany({
        where: {
          companyId: ctx.companyId,
          ...(start ? { occurredAt: { gte: start } } : {}),
        },
        select: {
          type: true,
          origin: true,
          amount: true,
          category: { select: { name: true, nature: true } },
        },
      });

      let totalIncome = 0;
      let operatingExpenses = 0;
      let inventoryPurchases = 0;
      let otherExpenses = 0;
      const expenseByCat = new Map<string, number>();

      for (const tx of txs) {
        const amt = Number(tx.amount);
        if (tx.origin === "SALE_VOID") {
          // Contraasiento de anulación descuenta del ingreso efectivo (consistente con HU-13)
          totalIncome -= Math.abs(amt);
          continue;
        }
        if (tx.type === "INCOME") {
          totalIncome += amt;
        } else {
          const nature = tx.category?.nature || "OPERATING";
          if (nature === "INVENTORY_PURCHASE") {
            inventoryPurchases += amt;
          } else if (nature === "OTHER") {
            otherExpenses += amt;
          } else {
            operatingExpenses += amt;
          }
          const catName = sanitizeUntrustedText(tx.category?.name || "Otros", 60);
          expenseByCat.set(catName, round2((expenseByCat.get(catName) || 0) + amt));
        }
      }

      totalIncome = round2(totalIncome);
      operatingExpenses = round2(operatingExpenses);
      inventoryPurchases = round2(inventoryPurchases);
      otherExpenses = round2(otherExpenses);
      const operatingResult = round2(totalIncome - operatingExpenses - otherExpenses);
      const operatingMarginPct =
        totalIncome > 0 ? round2((operatingResult / totalIncome) * 100) : 0;

      const topExpenseCategories = Array.from(expenseByCat.entries())
        .map(([name, total]) => ({ name, total }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 5);

      return {
        rowCount: txs.length,
        data: {
          periodLabel: label,
          currency: ctx.currency,
          totalIncome,
          operatingExpenses,
          inventoryPurchases,
          otherExpenses,
          operatingResult,
          operatingMarginPct,
          topExpenseCategories,
        },
      };
    },
  },

  // 8. Análisis de márgenes por producto (SOLO OWNER / ADMIN)
  {
    name: "get_product_margins",
    label: "Márgenes por producto",
    description:
      "Analiza precio, costo unitario y margen bruto porcentual de los productos activos de la empresa para fundamentar recomendaciones de rentabilidad (restringido a Propietario y Administrador).",
    access: "READ_ONLY",
    requiredPermission: "finance.view",
    inputSchema: z
      .object({
        limit: z.number().int().min(1).max(25).optional().default(10),
      })
      .strict(),
    outputSchema: z.object({
      currency: z.string(),
      averageMarginPct: z.number(),
      lowestMarginProducts: z.array(
        z.object({
          sku: z.string(),
          name: z.string(),
          price: z.number(),
          cost: z.number(),
          marginPct: z.number(),
          currentStock: z.number().int(),
        })
      ),
      highestMarginProducts: z.array(
        z.object({
          sku: z.string(),
          name: z.string(),
          price: z.number(),
          cost: z.number(),
          marginPct: z.number(),
          currentStock: z.number().int(),
        })
      ),
    }),
    jsonParameters: {
      type: "OBJECT",
      properties: {
        limit: {
          type: "INTEGER",
          description: "Cantidad de productos por grupo (1 a 25).",
        },
      },
    },
    async execute(args, ctx) {
      const limit = typeof args.limit === "number" ? args.limit : 10;

      const products = await prisma.product.findMany({
        where: {
          companyId: ctx.companyId,
          isActive: true,
        },
        select: {
          sku: true,
          name: true,
          price: true,
          cost: true,
          currentStock: true,
        },
      });

      const analyzed = products
        .map((p) => {
          const price = round2(Number(p.price));
          const cost = round2(Number(p.cost));
          const marginPct = price > 0 ? round2(((price - cost) / price) * 100) : 0;
          return {
            sku: sanitizeUntrustedText(p.sku, 40),
            name: sanitizeUntrustedText(p.name, 80),
            price,
            cost,
            marginPct,
            currentStock: p.currentStock,
          };
        })
        .filter((p) => p.price > 0);

      const averageMarginPct =
        analyzed.length > 0
          ? round2(analyzed.reduce((acc, p) => acc + p.marginPct, 0) / analyzed.length)
          : 0;

      const lowestMarginProducts = [...analyzed]
        .sort((a, b) => a.marginPct - b.marginPct)
        .slice(0, Math.min(limit, 5));
      const highestMarginProducts = [...analyzed]
        .sort((a, b) => b.marginPct - a.marginPct)
        .slice(0, Math.min(limit, 5));

      return {
        rowCount: analyzed.length,
        data: {
          currency: ctx.currency,
          averageMarginPct,
          lowestMarginProducts,
          highestMarginProducts,
        },
      };
    },
  },
];

/**
 * Devuelve únicamente las herramientas de solo lectura autorizadas para el rol activo.
 */
export function getToolsForRole(role: Role): ReadOnlyToolDefinition[] {
  return ASSISTANT_TOOLS.filter((tool) => hasPermission(role, tool.requiredPermission));
}

export function getToolByName(name: string): ReadOnlyToolDefinition | undefined {
  return ASSISTANT_TOOLS.find((t) => t.name === name);
}

/**
 * Verificación de contrato de solo lectura (usado en pruebas UNIT de CA-19.5).
 */
export function verifyReadOnlyToolContract(): {
  valid: boolean;
  totalTools: number;
  violations: string[];
} {
  const forbiddenNames =
    /(create|update|delete|remove|void|cancel|adjust|charge|pay|write|mutate|set_|edit_|drop)/i;
  const violations: string[] = [];

  for (const tool of ASSISTANT_TOOLS) {
    if (tool.access !== "READ_ONLY") {
      violations.push(`${tool.name}: access debe ser READ_ONLY`);
    }
    if (forbiddenNames.test(tool.name)) {
      violations.push(`${tool.name}: nombre sugiere operación de escritura`);
    }
    if ("companyId" in tool.jsonParameters.properties) {
      violations.push(`${tool.name}: no debe exponer companyId como entrada del modelo`);
    }
  }

  return {
    valid: violations.length === 0,
    totalTools: ASSISTANT_TOOLS.length,
    violations,
  };
}
