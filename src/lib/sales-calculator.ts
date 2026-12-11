export type DiscountType = "PERCENT" | "AMOUNT";

export interface CartLineInput {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number; // Precio final con impuesto incluido (DC-05)
  taxRate: number; // Fracción decimal 0..1 (ej. 0.16 para 16%)
  quantity: number;
  discountType?: DiscountType;
  discountValue?: number;
}

export interface CartCalculationInput {
  lines: CartLineInput[];
  globalDiscountType?: DiscountType;
  globalDiscountValue?: number;
}

export interface CalculatedLine {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number;
  taxRate: number;
  quantity: number;
  grossTotal: number;
  lineDiscountAmount: number;
  lineDiscountPercent: number;
  allocatedGlobalDiscount: number;
  netTotal: number; // Precio final de línea después de todos los descuentos (impuesto incluido)
  taxBase: number; // Base imponible informativa
  taxAmount: number; // Impuesto incluido desglosado
}

export interface CartCalculationResult {
  lines: CalculatedLine[];
  subtotal: number; // Suma de brutos (unitPrice * quantity) antes de descuentos
  lineDiscountTotal: number;
  globalDiscountAmount: number;
  discountTotal: number; // lineDiscountTotal + globalDiscountAmount
  taxBaseTotal: number;
  taxTotal: number; // Impuestos incluidos totales
  total: number; // Total final a pagar (nunca negativo)
  effectiveDiscountPercent: number; // Porcentaje efectivo total sobre subtotal
  maxLineDiscountPercent: number; // Mayor porcentaje de descuento aplicado en una línea
}

/**
 * Redondeo Half-Up exacto a entero (para trabajar en centavos y evitar errores binarios IEEE-754).
 * Ej.: 100.5 -> 101; 100.499 -> 100.
 */
export function roundHalfUpInt(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value + 0.5 + 1e-10);
}

/**
 * Redondeo Half-Up a 2 decimales exactos.
 */
export function roundMoney(value: number): number {
  return roundHalfUpInt(value * 100) / 100;
}

/**
 * Motor determinista de cálculo de totales del carrito POS (CA-09.3, CA-09.5, DC-05).
 * - Precios finales con impuesto incluido.
 * - Descuentos por línea (porcentaje o importe) y descuento global (porcentaje o importe).
 * - Redondeo half-up en centavos enteros.
 * - Garantiza totales y desgloses nunca negativos.
 */
export function calculateCartTotals(input: CartCalculationInput): CartCalculationResult {
  const rawLines = input.lines || [];
  if (rawLines.length === 0) {
    return {
      lines: [],
      subtotal: 0,
      lineDiscountTotal: 0,
      globalDiscountAmount: 0,
      discountTotal: 0,
      taxBaseTotal: 0,
      taxTotal: 0,
      total: 0,
      effectiveDiscountPercent: 0,
      maxLineDiscountPercent: 0,
    };
  }

  let subtotalCents = 0;
  let lineDiscountTotalCents = 0;
  let maxLineDiscountPercent = 0;

  // Paso 1: Calcular bruto y descuento por línea
  const intermediate = rawLines.map((line) => {
    const qty = Math.max(0, Math.floor(line.quantity));
    const unitPriceCents = roundHalfUpInt(Math.max(0, line.unitPrice) * 100);
    const grossCents = unitPriceCents * qty;

    const dType: DiscountType = line.discountType === "AMOUNT" ? "AMOUNT" : "PERCENT";
    const rawDVal = Number.isFinite(line.discountValue) ? Math.max(0, line.discountValue || 0) : 0;

    let lineDiscountCents = 0;
    if (grossCents > 0 && rawDVal > 0) {
      if (dType === "PERCENT") {
        const clampedPct = Math.min(100, rawDVal);
        lineDiscountCents = roundHalfUpInt((grossCents * clampedPct) / 100);
      } else {
        lineDiscountCents = Math.min(grossCents, roundHalfUpInt(rawDVal * 100));
      }
    }

    const afterLineCents = Math.max(0, grossCents - lineDiscountCents);
    const lineDiscountPercent =
      grossCents > 0 ? roundMoney((lineDiscountCents / grossCents) * 100) : 0;

    if (lineDiscountPercent > maxLineDiscountPercent) {
      maxLineDiscountPercent = lineDiscountPercent;
    }

    subtotalCents += grossCents;
    lineDiscountTotalCents += lineDiscountCents;

    return {
      line,
      qty,
      unitPriceCents,
      grossCents,
      lineDiscountCents,
      lineDiscountPercent,
      afterLineCents,
    };
  });

  // Paso 2: Calcular descuento global sobre el neto después de descuentos por línea
  const netAfterLinesCents = Math.max(0, subtotalCents - lineDiscountTotalCents);
  const gType: DiscountType = input.globalDiscountType === "AMOUNT" ? "AMOUNT" : "PERCENT";
  const rawGVal = Number.isFinite(input.globalDiscountValue)
    ? Math.max(0, input.globalDiscountValue || 0)
    : 0;

  let globalDiscountCents = 0;
  if (netAfterLinesCents > 0 && rawGVal > 0) {
    if (gType === "PERCENT") {
      const clampedPct = Math.min(100, rawGVal);
      globalDiscountCents = roundHalfUpInt((netAfterLinesCents * clampedPct) / 100);
    } else {
      globalDiscountCents = Math.min(netAfterLinesCents, roundHalfUpInt(rawGVal * 100));
    }
  }

  // Paso 3: Prorratear descuento global entre líneas para desglose exacto de impuestos incluidos
  let remainingGlobalCents = globalDiscountCents;
  const positiveIndices = intermediate
    .map((item, idx) => (item.afterLineCents > 0 ? idx : -1))
    .filter((idx) => idx >= 0);
  const lastPositiveIdx =
    positiveIndices.length > 0 ? positiveIndices[positiveIndices.length - 1] : -1;

  let taxBaseTotalCents = 0;
  let taxTotalCents = 0;
  let finalTotalCents = 0;

  const calculatedLines: CalculatedLine[] = intermediate.map((item, idx) => {
    let allocatedGlobalCents = 0;
    if (globalDiscountCents > 0 && item.afterLineCents > 0 && netAfterLinesCents > 0) {
      if (idx === lastPositiveIdx) {
        allocatedGlobalCents = Math.min(item.afterLineCents, remainingGlobalCents);
      } else {
        allocatedGlobalCents = Math.min(
          item.afterLineCents,
          roundHalfUpInt((globalDiscountCents * item.afterLineCents) / netAfterLinesCents)
        );
        remainingGlobalCents = Math.max(0, remainingGlobalCents - allocatedGlobalCents);
      }
    }

    const netCents = Math.max(0, item.afterLineCents - allocatedGlobalCents);
    const rate = Number.isFinite(item.line.taxRate) ? Math.max(0, item.line.taxRate) : 0;

    // Precio incluye impuesto: base = net / (1 + rate), tax = net - base
    const baseCents = rate > 0 ? roundHalfUpInt(netCents / (1 + rate)) : netCents;
    const taxCents = Math.max(0, netCents - baseCents);

    taxBaseTotalCents += baseCents;
    taxTotalCents += taxCents;
    finalTotalCents += netCents;

    return {
      productId: item.line.productId,
      sku: item.line.sku,
      name: item.line.name,
      unitPrice: item.unitPriceCents / 100,
      taxRate: rate,
      quantity: item.qty,
      grossTotal: item.grossCents / 100,
      lineDiscountAmount: item.lineDiscountCents / 100,
      lineDiscountPercent: item.lineDiscountPercent,
      allocatedGlobalDiscount: allocatedGlobalCents / 100,
      netTotal: netCents / 100,
      taxBase: baseCents / 100,
      taxAmount: taxCents / 100,
    };
  });

  const totalDiscountCents = lineDiscountTotalCents + globalDiscountCents;
  const effectiveDiscountPercent =
    subtotalCents > 0 ? roundMoney((totalDiscountCents / subtotalCents) * 100) : 0;

  return {
    lines: calculatedLines,
    subtotal: subtotalCents / 100,
    lineDiscountTotal: lineDiscountTotalCents / 100,
    globalDiscountAmount: globalDiscountCents / 100,
    discountTotal: totalDiscountCents / 100,
    taxBaseTotal: taxBaseTotalCents / 100,
    taxTotal: taxTotalCents / 100,
    total: finalTotalCents / 100,
    effectiveDiscountPercent,
    maxLineDiscountPercent,
  };
}

export interface DiscountValidationResult {
  allowed: boolean;
  error?: string;
}

/**
 * Valida límites de descuento según rol y configuración de la empresa (CA-09.4).
 * - OWNER / ADMIN (con `sales.discount_override`): pueden superar `maxSellerDiscount`.
 * - SELLER: ni el porcentaje de una línea ni el porcentaje efectivo total pueden superar `maxSellerDiscount`.
 */
export function validateDiscountLimits(
  calc: CartCalculationResult,
  canOverrideDiscount: boolean,
  maxSellerDiscount: number
): DiscountValidationResult {
  if (canOverrideDiscount) {
    return { allowed: true };
  }

  const limit = Math.max(0, Number(maxSellerDiscount) || 0);
  if (calc.maxLineDiscountPercent > limit + 1e-6) {
    return {
      allowed: false,
      error: `El descuento por línea (${calc.maxLineDiscountPercent}%) supera el límite máximo permitido para vendedores (${limit}%).`,
    };
  }

  if (calc.effectiveDiscountPercent > limit + 1e-6) {
    return {
      allowed: false,
      error: `El descuento total aplicado (${calc.effectiveDiscountPercent}%) supera el límite máximo permitido para vendedores (${limit}%).`,
    };
  }

  return { allowed: true };
}
