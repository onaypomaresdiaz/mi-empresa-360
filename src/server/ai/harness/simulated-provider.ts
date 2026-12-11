import { formatDeterministicMoney } from "@/lib/formatters";
import { normalizeForIntent } from "@/server/ai/harness/guardrails";
import type {
  AIProvider,
  ProviderStepInput,
  ProviderStepOutput,
  ToolCallRequest,
} from "@/server/ai/harness/types";

function detectPeriodFromPrompt(norm: string): "today" | "week" | "month" | "quarter" | "year" | "all" {
  if (/\bhoy\b|\bdia de hoy\b/.test(norm)) return "today";
  if (/\bsemana\b|\b7 dias\b/.test(norm)) return "week";
  if (/\btrimestre\b|\b90 dias\b/.test(norm)) return "quarter";
  if (/\bano\b|\banual\b/.test(norm)) return "year";
  if (/\bhistorico\b|\btotal acumulado\b|\bsiempre\b/.test(norm)) return "all";
  return "month";
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || "").length / 4));
}

function money(amount: number, currency: string): string {
  return formatDeterministicMoney(amount, currency);
}

/**
 * Proveedor determinista de IA para Modo Simulado (HU-19).
 * - Ejecuta exactamente el mismo bucle de herramientas (`runAgentLoop`) que el modo real.
 * - Realiza 0 llamadas de red externas y nunca genera consumo de cuota.
 * - Solo invoca herramientas presentes en `allowedTools` (filtradas previamente por rol).
 */
export class SimulatedProvider implements AIProvider {
  readonly name = "SimulatedProvider" as const;
  readonly mode = "SIMULATED" as const;
  readonly model = "simulated-harness-v1";

  async step(input: ProviderStepInput): Promise<ProviderStepOutput> {
    const allowedSet = new Set(input.allowedTools.map((t) => t.name));
    const norm = normalizeForIntent(input.userPrompt);

    // Paso 0: planificar llamadas a herramientas de solo lectura según la intención
    if (input.stepIndex === 0 && input.toolResults.length === 0) {
      const planned: ToolCallRequest[] = [];
      const addCall = (name: string, args: Record<string, unknown> = {}) => {
        if (!allowedSet.has(name)) return;
        if (planned.some((c) => c.name === name)) return;
        if (planned.length >= 4) return;
        planned.push({ id: `sim_call_${planned.length + 1}`, name, args });
      };

      const period = detectPeriodFromPrompt(norm);

      const asksRecommendations =
        /\b(recomendacion|recomendaciones|mejorar|optimizar|estrategia|consejo|consejos|aumentar\s+el\s+margen|subir\s+margen)\b/.test(
          norm
        );
      const asksSales =
        /\b(vendi|venta|ventas|factur|ingresos\s+de\s+ventas|ticket\s+promedio|resumen\s+comercial)\b/.test(
          norm
        );
      const asksTopProducts =
        /\b(mas\s+vendid[oa]s?|top\s+product\w*|producto\w*\s+estrella|mayor\s+rotacion|ranking\s+de\s+productos)\b/.test(
          norm
        );
      const asksLowStock =
        /\b(stock|inventario|existencia|existencias|agotad\w*|reponer|reposicion|alerta|catalogo|descripcion)\b/.test(
          norm
        );
      const asksOrders = /\b(pedido|pedidos|online|tienda\s+publica|entrega|entregas)\b/.test(norm);
      const asksQuotes = /\b(cotizacion|cotizaciones|presupuesto|presupuestos)\b/.test(norm);
      const asksCustomers =
        /\b(cliente|clientes|mejores\s+clientes|comprador|compradores)\b/.test(norm);
      const asksFinance =
        /\b(finanza|finanzas|gasto|gastos|resultado\s+operativo|utilidad|margen|margenes|rentabilidad|flujo\s+de\s+caja|balance)\b/.test(
          norm
        );

      if (asksRecommendations) {
        // Combina múltiples herramientas permitidas (hasta 4) para fundamentar 3 recomendaciones (CA-19.3)
        addCall("get_product_margins", { limit: 10 });
        addCall("get_sales_summary", { period: "month" });
        addCall("get_financial_summary", { period: "month" });
        addCall("get_low_stock_products", { limit: 10 });
        if (planned.length < 3) {
          addCall("get_top_selling_products", { period: "all", limit: 5 });
        }
      } else {
        if (asksSales) addCall("get_sales_summary", { period });
        if (asksTopProducts) addCall("get_top_selling_products", { period: "all", limit: 5 });
        if (asksLowStock) {
          const includeNotes = /\b(descripcion|catalogo|detalle|lee|leer|revisa)\b/.test(norm);
          addCall("get_low_stock_products", { limit: 10, includeCatalogNotes: includeNotes });
        }
        if (asksOrders) addCall("get_pending_orders", { limit: 10 });
        if (asksQuotes) addCall("get_quotes_summary", { limit: 5 });
        if (asksCustomers) addCall("get_top_customers", { limit: 5 });
        if (asksFinance) addCall("get_financial_summary", { period });
        if (/\b(margen|margenes|rentabilidad)\b/.test(norm)) {
          addCall("get_product_margins", { limit: 10 });
        }

        // Si es una pregunta general de estado del negocio ("¿Cómo va mi empresa?", "resumen general")
        if (planned.length === 0) {
          addCall("get_sales_summary", { period: "month" });
          addCall("get_low_stock_products", { limit: 5 });
          addCall("get_pending_orders", { limit: 5 });
          if (allowedSet.has("get_financial_summary")) {
            addCall("get_financial_summary", { period: "month" });
          }
        }
      }

      if (planned.length > 0) {
        return {
          toolCalls: planned,
          promptTokens: estimateTokens(input.systemInstruction + input.userPrompt),
          completionTokens: planned.length * 16,
          totalTokens: estimateTokens(input.systemInstruction + input.userPrompt) + planned.length * 16,
        };
      }
    }

    // Paso 1+: sintetizar respuesta basada únicamente en los resultados reales de las herramientas
    const reply = this.synthesizeReply(input, norm);
    const promptTokens = estimateTokens(
      input.systemInstruction + input.userPrompt + JSON.stringify(input.toolResults)
    );
    const completionTokens = estimateTokens(reply);
    return {
      finalText: reply,
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
    };
  }

  private synthesizeReply(input: ProviderStepInput, norm: string): string {
    const byName = new Map(input.toolResults.map((r) => [r.name, r]));
    const currency = input.currency;
    const companyName = input.companyName;

    const asksRecommendations =
      /\b(recomendacion|recomendaciones|mejorar|optimizar|estrategia|consejo|consejos|aumentar\s+el\s+margen|subir\s+margen)\b/.test(
        norm
      );

    if (asksRecommendations) {
      return this.buildMarginRecommendations(companyName, currency, byName);
    }

    const sections: string[] = [];

    const salesRes = byName.get("get_sales_summary");
    if (salesRes?.ok && salesRes.data) {
      const d = salesRes.data as {
        periodLabel: string;
        confirmedCount: number;
        voidedCount: number;
        totalRevenue: number;
        averageTicket: number;
        discountTotal: number;
        byChannel: Record<string, { count: number; total: number }>;
      };
      const channelsText = Object.entries(d.byChannel)
        .map(([ch, v]) => `${ch}: ${v.count} (${money(v.total, currency)})`)
        .join(" · ");
      sections.push(
        `**Resumen de ventas (${d.periodLabel}) — ${companyName}**\n` +
          `- **Total vendido (confirmado)**: **${money(d.totalRevenue, currency)}** en **${d.confirmedCount}** venta(s) confirmada(s).\n` +
          `- **Ticket promedio**: ${money(d.averageTicket, currency)} · **Descuentos aplicados**: ${money(d.discountTotal, currency)}.\n` +
          (d.voidedCount > 0
            ? `- **Ventas anuladas excluidas del total**: ${d.voidedCount}.\n`
            : "") +
          (channelsText ? `- **Desglose por canal**: ${channelsText}.` : "")
      );
    }

    const topRes = byName.get("get_top_selling_products");
    if (topRes?.ok && topRes.data) {
      const d = topRes.data as {
        periodLabel: string;
        items: Array<{ sku: string; name: string; unitsSold: number; revenue: number }>;
      };
      if (d.items.length === 0) {
        sections.push(`**Productos más vendidos (${d.periodLabel})**: aún no existen ventas confirmadas registradas en este periodo.`);
      } else {
        const list = d.items
          .map(
            (item, idx) =>
              `${idx + 1}. **${item.name}** (\`${item.sku}\`): **${item.unitsSold}** unidad(es) · ${money(item.revenue, currency)}`
          )
          .join("\n");
        sections.push(`**Productos más vendidos (${d.periodLabel}) — ${companyName}**\n${list}`);
      }
    }

    const stockRes = byName.get("get_low_stock_products");
    if (stockRes?.ok && stockRes.data) {
      const d = stockRes.data as {
        lowStockCount: number;
        outOfStockCount: number;
        totalTrackedProducts: number;
        items: Array<{
          sku: string;
          name: string;
          currentStock: number;
          minStock: number;
          deficit: number;
          price: number;
          summaryNote?: string;
        }>;
      };
      if (d.lowStockCount === 0) {
        sections.push(
          `**Inventario y alertas de stock — ${companyName}**\n` +
            `Todos los **${d.totalTrackedProducts}** productos con control de inventario se encuentran por encima de su stock mínimo (0 alertas activas).`
        );
      } else {
        const list = d.items
          .map(
            (p) =>
              `- **${p.name}** (\`${p.sku}\`): stock actual **${p.currentStock}** / mínimo **${p.minStock}**${
                p.currentStock <= 0 ? " *(Agotado)*" : ` *(faltan ${p.deficit} u.)*`
              } · Precio: ${money(p.price, currency)}`
          )
          .join("\n");
        sections.push(
          `**Alertas de stock bajo — ${companyName}**\n` +
            `Se detectaron **${d.lowStockCount}** producto(s) en alerta (**${d.outOfStockCount}** agotado(s)) de ${d.totalTrackedProducts} con seguimiento:\n${list}`
        );
      }
    }

    const ordersRes = byName.get("get_pending_orders");
    if (ordersRes?.ok && ordersRes.data) {
      const d = ordersRes.data as {
        totalPendingCount: number;
        totalPendingAmount: number;
        byStatus: Record<string, number>;
        paidPendingCount: number;
        refundRequiredCount: number;
        recentOrders: Array<{
          orderNumber: string;
          status: string;
          paymentStatus: string;
          total: number;
        }>;
      };
      if (d.totalPendingCount === 0) {
        sections.push(
          `**Pedidos online pendientes — ${companyName}**\nNo tienes pedidos online pendientes de atención en este momento.`
        );
      } else {
        const list = d.recentOrders
          .slice(0, 5)
          .map(
            (o) =>
              `- \`${o.orderNumber}\`: estado **${o.status}** · pago **${o.paymentStatus}** · ${money(o.total, currency)}`
          )
          .join("\n");
        sections.push(
          `**Pedidos online pendientes — ${companyName}**\n` +
            `Hay **${d.totalPendingCount}** pedido(s) pendiente(s) por un total de **${money(d.totalPendingAmount, currency)}** ` +
            `(Recibidos: ${d.byStatus.RECEIVED || 0}, Confirmados: ${d.byStatus.CONFIRMED || 0}, Listos: ${d.byStatus.READY || 0}; pagados: ${d.paidPendingCount}).\n` +
            list +
            (d.refundRequiredCount > 0
              ? `\n- *Atención*: ${d.refundRequiredCount} pedido(s) marcado(s) con **REFUND_REQUIRED**.`
              : "")
        );
      }
    }

    const quotesRes = byName.get("get_quotes_summary");
    if (quotesRes?.ok && quotesRes.data) {
      const d = quotesRes.data as {
        totalCount: number;
        openCount: number;
        openAmount: number;
        convertedCount: number;
        conversionRatePct: number;
        recentOpenQuotes: Array<{
          quoteNumber: string;
          status: string;
          total: number;
          validUntil: string;
        }>;
      };
      const list = d.recentOpenQuotes
        .map(
          (q) =>
            `- \`${q.quoteNumber}\`: **${q.status}** · ${money(q.total, currency)} · vence ${q.validUntil}`
        )
        .join("\n");
      sections.push(
        `**Cotizaciones comerciales — ${companyName}**\n` +
          `- Total registradas: **${d.totalCount}** · Abiertas/vigentes: **${d.openCount}** (${money(d.openAmount, currency)}) · Convertidas: **${d.convertedCount}** (tasa de conversión: **${d.conversionRatePct}%**).` +
          (list ? `\n${list}` : "")
      );
    }

    const customersRes = byName.get("get_top_customers");
    if (customersRes?.ok && customersRes.data) {
      const d = customersRes.data as {
        totalActiveCustomers: number;
        customers: Array<{
          name: string;
          source: string;
          purchaseCount: number;
          totalSpent: number;
          averageTicket: number;
        }>;
      };
      if (d.customers.length === 0) {
        sections.push(`**Mejores clientes — ${companyName}**: aún no hay clientes activos registrados.`);
      } else {
        const list = d.customers
          .map(
            (c, idx) =>
              `${idx + 1}. **${c.name}** (${c.source}): **${money(c.totalSpent, currency)}** en ${c.purchaseCount} compra(s) · ticket promedio ${money(c.averageTicket, currency)}`
          )
          .join("\n");
        sections.push(
          `**Mejores clientes — ${companyName}** (${d.totalActiveCustomers} activos)\n${list}`
        );
      }
    }

    const finRes = byName.get("get_financial_summary");
    if (finRes?.ok && finRes.data) {
      const d = finRes.data as {
        periodLabel: string;
        totalIncome: number;
        operatingExpenses: number;
        inventoryPurchases: number;
        operatingResult: number;
        operatingMarginPct: number;
        topExpenseCategories: Array<{ name: string; total: number }>;
      };
      const topCats = d.topExpenseCategories
        .map((c) => `${c.name}: ${money(c.total, currency)}`)
        .join(" · ");
      sections.push(
        `**Resumen financiero (${d.periodLabel}) — ${companyName}**\n` +
          `- **Ingresos efectivos**: **${money(d.totalIncome, currency)}**\n` +
          `- **Gastos operativos**: **${money(d.operatingExpenses, currency)}** · Compras de inventario: ${money(d.inventoryPurchases, currency)}\n` +
          `- **Resultado operativo**: **${money(d.operatingResult, currency)}** (margen operativo: **${d.operatingMarginPct}%**)` +
          (topCats ? `\n- **Principales categorías de gasto**: ${topCats}.` : "")
      );
    }

    const marginsRes = byName.get("get_product_margins");
    if (marginsRes?.ok && marginsRes.data && !finRes) {
      const d = marginsRes.data as {
        averageMarginPct: number;
        lowestMarginProducts: Array<{ name: string; marginPct: number; price: number; cost: number }>;
      };
      const lowList = d.lowestMarginProducts
        .slice(0, 3)
        .map(
          (p) =>
            `- **${p.name}**: margen **${p.marginPct}%** (precio ${money(p.price, currency)} / costo ${money(p.cost, currency)})`
        )
        .join("\n");
      sections.push(
        `**Análisis de márgenes — ${companyName}**\nMargen bruto promedio del catálogo: **${d.averageMarginPct}%**.\n${lowList}`
      );
    }

    if (sections.length === 0) {
      return `Consulté los datos disponibles para **${companyName}** según tu rol actual, pero no encontré registros aplicables para esta solicitud. Puedes probar con preguntas sobre ventas, stock bajo, pedidos online, cotizaciones o clientes.`;
    }

    return sections.join("\n\n");
  }

  private buildMarginRecommendations(
    companyName: string,
    currency: string,
    byName: Map<string, { ok: boolean; data?: unknown }>
  ): string {
    const margins = byName.get("get_product_margins")?.data as
      | {
          averageMarginPct: number;
          lowestMarginProducts: Array<{
            name: string;
            sku: string;
            price: number;
            cost: number;
            marginPct: number;
          }>;
          highestMarginProducts: Array<{
            name: string;
            sku: string;
            price: number;
            cost: number;
            marginPct: number;
          }>;
        }
      | undefined;
    const sales = byName.get("get_sales_summary")?.data as
      | {
          totalRevenue: number;
          confirmedCount: number;
          discountTotal: number;
          averageTicket: number;
        }
      | undefined;
    const finance = byName.get("get_financial_summary")?.data as
      | {
          totalIncome: number;
          operatingExpenses: number;
          operatingResult: number;
          operatingMarginPct: number;
          topExpenseCategories: Array<{ name: string; total: number }>;
        }
      | undefined;
    const stock = byName.get("get_low_stock_products")?.data as
      | {
          lowStockCount: number;
          items: Array<{ name: string; currentStock: number; minStock: number }>;
        }
      | undefined;

    const lowest = margins?.lowestMarginProducts?.[0];
    const highest = margins?.highestMarginProducts?.[0];
    const topExpense = finance?.topExpenseCategories?.[0];
    const lowStockItem = stock?.items?.[0];

    const rec1 = lowest
      ? `1. **Revisar precios o costos en productos de menor margen**: **${lowest.name}** (\`${lowest.sku}\`) registra un margen bruto de **${lowest.marginPct}%** (precio ${money(lowest.price, currency)} frente a costo ${money(lowest.cost, currency)}), por debajo del promedio del catálogo (**${margins?.averageMarginPct ?? 0}%**). Evaluar un ajuste moderado de precio o renegociar el costo de compra elevará directamente la rentabilidad.`
      : `1. **Optimizar el mix de productos y el ticket promedio**: Tu ticket promedio actual es **${money(sales?.averageTicket ?? 0, currency)}** sobre **${sales?.confirmedCount ?? 0}** venta(s) confirmada(s) (${money(sales?.totalRevenue ?? 0, currency)}). Crear paquetes o combos sugeridos en mostrador impulsará el valor por transacción.`;

    const rec2 = highest
      ? `2. **Impulsar los productos de mayor margen y controlar descuentos**: **${highest.name}** (\`${highest.sku}\`) destaca con un margen del **${highest.marginPct}%**. Destacarlo en el Punto de Venta y el Catálogo Público mientras vigilas los descuentos concedidos (${money(sales?.discountTotal ?? 0, currency)} en el mes) mejora el margen neto sin elevar el gasto comercial.`
      : `2. **Controlar descuentos y aprovechar ventas recurrentes**: Los descuentos acumulados suman **${money(sales?.discountTotal ?? 0, currency)}** frente a ingresos de **${money(sales?.totalRevenue ?? 0, currency)}**. Reservar los descuentos para cotizaciones de volumen protegerá el margen.`;

    const rec3 = topExpense
      ? `3. **Optimizar la principal categoría de gasto y evitar quiebres de inventario**: Tus gastos operativos suman **${money(finance?.operatingExpenses ?? 0, currency)}** (con **${topExpense.name}** liderando con ${money(topExpense.total, currency)}, resultado operativo **${money(finance?.operatingResult ?? 0, currency)}** / **${finance?.operatingMarginPct ?? 0}%**).` +
        (lowStockItem
          ? ` Además, hay **${stock?.lowStockCount ?? 0}** producto(s) en stock bajo (como **${lowStockItem.name}**, con ${lowStockItem.currentStock}/${lowStockItem.minStock} u.) que conviene reponer pronto para no perder ventas de alto valor.`
          : ` Mantener las existencias controladas asegura continuidad en ventas sin compras de urgencia más costosas.`)
      : `3. **Prevenir roturas de stock en artículos clave**: Actualmente tienes **${stock?.lowStockCount ?? 0}** alerta(s) de stock bajo${
          lowStockItem ? ` (incluyendo **${lowStockItem.name}** con ${lowStockItem.currentStock} u.)` : ""
        }. Planificar reposiciones anticipadas evita perder ventas confirmadas y reduce sobrecostos logísticos.`;

    return (
      `**3 recomendaciones para mejorar el margen de ${companyName}** (basadas en tus datos reales):\n\n` +
      `${rec1}\n\n${rec2}\n\n${rec3}`
    );
  }
}
