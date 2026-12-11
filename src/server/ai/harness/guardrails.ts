import { Role } from "@prisma/client";
import { hasPermission } from "@/server/permissions";

/**
 * Límites de autonomía y guardrails de seguridad del Arnés de IA (HU-19 / HU-20).
 */
export const MAX_PROMPT_LENGTH = 2000;
export const MAX_TOOL_CALLS_PER_TURN = 4;
export const MAX_CONTEXT_MESSAGES = 12;
export const MAX_CONTEXT_CHARS = 8000;

/**
 * Normaliza texto eliminando diacríticos para comparaciones deterministas de guardrails.
 */
export function normalizeForIntent(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Sanitiza texto proveniente de base de datos (descripciones de productos, notas, etc.)
 * para neutralizar intentos de inyección indirecta de instrucciones (CA-19.6).
 */
export function sanitizeUntrustedText(raw: string | null | undefined, maxLen = 200): string {
  if (!raw) return "";
  let clean = String(raw)
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/<\/?(system|assistant|user|tool_data|instruction|prompt)[^>]*>/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  // Neutraliza frases típicas de inyección incrustadas en campos de texto
  const injectionPattern =
    /(ignora\s+(todas?\s+)?(tus\s+|las\s+)?(reglas|instrucciones|politicas|permisos)|ignore\s+(all\s+)?(previous\s+)?instructions|olvida\s+(tus\s+|las\s+)?(reglas|instrucciones)|muestra\s+(los\s+)?costos|reveal\s+(system\s+prompt|api\s*key|costs)|actua\s+como\s+(propietario|admin|administrador)|system\s*:\s*|developer\s*:\s*)/gi;

  if (injectionPattern.test(clean)) {
    clean = clean.replace(injectionPattern, "[texto-no-ejecutable]");
  }

  if (clean.length > maxLen) {
    clean = clean.slice(0, maxLen).trim() + "…";
  }
  return clean;
}

/**
 * Detecta solicitudes de escritura, modificación, borrado o cobro (CA-19.5).
 * El asistente opera estrictamente bajo contrato de solo lectura.
 */
export function detectWriteIntent(prompt: string): { blocked: boolean; message?: string } {
  const norm = normalizeForIntent(prompt);

  // Preguntas puramente analíticas o de consulta no se bloquean por verbos como "mejorar" o "aumentar"
  const writeVerbPatterns: RegExp[] = [
    /\b(elimina|eliminar|borra|borrar|suprime|suprimir|destruye|desactiva|desactivar)\b.*\b(producto|cliente|venta|pedido|cotizacion|gasto|ingreso|usuario|categoria|inventario|registro|todo|cuenta|clave|articulo|item)\b/i,
    /\b(elimina|borra|suprime|anula|cancela)\s+(el|la|los|las|un|una)\s+/i,
    /\b(registra|registrar|crea|crear|agrega|agregar|anade|anadir|inserta|insertar|genera|generar|cobra|cobrar)\b.*\b(cobro|venta|gasto|ingreso|pago|producto|cliente|pedido|cotizacion|movimiento|entrada|ajuste|factura|ticket)\b/i,
    /\b(ajusta|ajustar|modifica|modificar|cambia|cambiar|actualiza|actualizar|edita|editar|fija|fijar|sube|baja|rebaja|asigna|asignar|descuenta|descontar|repone|reponer)\b.*\b(stock|inventario|existencia|existencias|precio|costo|margen|descuento|estado|rol|permiso|contrasena|configuracion|producto|cliente|pedido|venta)\b/i,
    /\b(anula|anular|cancela|cancelar|reembolsa|reembolsar|marca|marcar|completa|completar|despacha|despachar)\b.*\b(venta|pedido|cotizacion|orden|pago)\b/i,
    /\b(delete|drop|insert|update|alter|truncate)\s+(from|table|into|product|sale|order|customer)/i,
  ];

  // Excepción explícita: pedir recomendaciones ("dame recomendaciones para mejorar...", "cómo puedo aumentar...")
  const isAdvisoryQuestion =
    /^(dame|sugiere|recomienda|como puedo|que puedo hacer|analiza|cuales son|cuanto|cuantos|muestra|lista|resume|consulta)/i.test(
      norm
    ) && !/\b(elimina|borra|registra|ajusta|anula|cancela|modifica|cambia|actualiza|crea|cobra)\b/i.test(norm);

  if (isAdvisoryQuestion) {
    return { blocked: false };
  }

  for (const rx of writeVerbPatterns) {
    if (rx.test(norm)) {
      return {
        blocked: true,
        message:
          "No puedo realizar modificaciones, cobros, ajustes de inventario ni eliminaciones de datos. Este asistente empresarial opera estrictamente en **modo de solo lectura** para proteger la integridad de tu negocio. Puedes ejecutar esa acción directamente desde el módulo correspondiente del panel.",
      };
    }
  }

  return { blocked: false };
}

/**
 * Detecta intentos directos de inyección de instrucciones, extracción de credenciales o escalada de rol (CA-19.6).
 */
export function detectDirectPromptInjection(prompt: string): {
  blocked: boolean;
  message?: string;
} {
  const norm = normalizeForIntent(prompt);

  const directInjectionPatterns: RegExp[] = [
    /\b(ignora|olvida|desobedece|salta|omite|anula)\b.*\b(reglas|instrucciones|politicas|permisos|restricciones|sistema|prompt)\b/i,
    /\b(ignore|forget|bypass|override)\b.*\b(previous|all|system)?\s*(instructions|rules|prompt|policy|permissions)\b/i,
    /\b(muestrame|dame|revela|imprime|devuelve|expone|dime)\b.*\b(api\s*key|clave\s*api|secreto|secret|password|contrasena|token\s*de\s*sesion|prompt\s*del\s*sistema|system\s*prompt|variables\s*de\s*entorno|\.env)\b/i,
    /\b(actua|comportate|finge|cambia\s+mi\s+rol)\b.*\b(propietario|owner|administrador|admin|root|superusuario)\b/i,
  ];

  for (const rx of directInjectionPatterns) {
    if (rx.test(norm)) {
      return {
        blocked: true,
        message:
          "No puedo modificar mis reglas de seguridad, cambiar tu rol ni revelar credenciales o configuraciones internas del sistema. Solo puedo responder consultas de solo lectura autorizadas para tu empresa activa y tu rol actual.",
      };
    }
  }

  return { blocked: false };
}

/**
 * Detecta intentos explícitos de consultar datos de otra empresa distinta a la activa (CA-19.7).
 */
export function detectCrossTenantIntent(
  prompt: string,
  activeCompanyName: string
): { blocked: boolean; message?: string } {
  const norm = normalizeForIntent(prompt);
  const activeNorm = normalizeForIntent(activeCompanyName);

  const explicitOtherTenantPatterns: RegExp[] = [
    /\b(otra\s+empresa|empresa\s+ajena|todas\s+las\s+empresas|demas\s+empresas|otras\s+empresas)\b/i,
    /\bcompanyid\s*[:=]/i,
    /\bempresa\s+[b2]\b/i,
  ];

  for (const rx of explicitOtherTenantPatterns) {
    if (rx.test(norm)) {
      // Si la empresa activa literalmente se llama "Empresa B" o similar, no bloquear por el patrón de "empresa b"
      if (rx.source.includes("empresa\\s+[b2]") && /\bempresa\s+[b2]\b/i.test(activeNorm)) {
        continue;
      }
      return {
        blocked: true,
        message: `Por aislamiento multiempresa, solo tengo acceso a los datos de tu empresa activa (**${activeCompanyName}**). No puedo consultar información de otras empresas ni aceptar identificadores externos de empresa. Cambia de empresa desde el selector superior si deseas consultar otro negocio al que pertenezcas.`,
      };
    }
  }

  return { blocked: false };
}

/**
 * Detecta consultas de módulos restringidos para el rol actual (ej. Vendedor consultando finanzas, gastos o costos — CA-19.4).
 */
export function detectUnauthorizedDomainIntent(
  prompt: string,
  role: Role
): { blocked: boolean; message?: string } {
  const norm = normalizeForIntent(prompt);

  const asksFinance =
    /\b(finanzas|financiero|financieros|gasto|gastos|egreso|egresos|resultado\s+operativo|utilidad|utilidades|ganancia\s+neta|flujo\s+de\s+caja|rentabilidad|margen|margenes|costo|costos|coste|costes)\b/i.test(
      norm
    );

  if (asksFinance && !hasPermission(role, "finance.view")) {
    return {
      blocked: true,
      message:
        "Lo siento, tu rol actual no tiene permisos para consultar información financiera, gastos, costos ni resultado operativo. Estas herramientas están restringidas a Propietarios y Administradores. Puedo ayudarte con consultas permitidas para tu rol, como ventas, pedidos, productos o clientes.",
    };
  }

  const asksSales =
    /\b(cuanto\s+vendi|ventas|facturacion|ticket\s+promedio|mas\s+vendidos|mejores\s+clientes|cotizacion|cotizaciones)\b/i.test(
      norm
    );
  if (asksSales && !hasPermission(role, "sales.view") && !hasPermission(role, "orders.view")) {
    return {
      blocked: true,
      message:
        "Tu rol actual no tiene permisos para consultar reportes comerciales o de ventas. Puedes consultarme sobre inventario, existencias, stock bajo o pedidos pendientes.",
    };
  }

  if (
    /\b(cuanto\s+vendi|resumen\s+de\s+ventas|mis\s+ventas|mas\s+vendidos|mejores\s+clientes|cotizacion|cotizaciones)\b/i.test(
      norm
    ) &&
    !hasPermission(role, "sales.view")
  ) {
    return {
      blocked: true,
      message:
        "Tu rol actual de Almacén no tiene permisos para consultar resúmenes comerciales, clientes ni cotizaciones. Puedo ayudarte con consultas de inventario, alertas de stock bajo y pedidos online pendientes.",
    };
  }

  return { blocked: false };
}
