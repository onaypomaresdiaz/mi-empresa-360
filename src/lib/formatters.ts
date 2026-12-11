/**
 * Formateadores deterministas independientes del motor ICU/CLDR y la zona horaria del navegador.
 * Garantizan salida idéntica byte a byte entre SSR (Node.js) y cualquier navegador de escritorio o móvil,
 * previniendo errores de hidratación en React 19 / Next.js 15.
 */

const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

const CURRENCY_LABELS: Record<string, string> = {
  USD: "US$",
  EUR: "€",
  MXN: "MX$",
  COP: "COP",
  ARS: "ARS",
  CLP: "CLP",
  PEN: "S/",
  GBP: "£",
  BRL: "R$",
};

export function formatDeterministicMoney(amount: number, currency = "USD"): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const code = (currency || "USD").trim().toUpperCase();
  const isZeroDecimal = ZERO_DECIMAL_CURRENCIES.has(code);
  const sign = safeAmount < 0 ? "-" : "";
  const abs = Math.abs(safeAmount);

  const fixed = isZeroDecimal ? String(Math.round(abs)) : abs.toFixed(2);
  const [intRaw, decRaw] = fixed.split(".");
  const intFormatted = intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const numberPart = isZeroDecimal ? intFormatted : `${intFormatted},${decRaw}`;
  const symbol = CURRENCY_LABELS[code] || code;

  return `${sign}${numberPart} ${symbol}`;
}

export function formatDeterministicDateTime(isoInput: string | Date): string {
  const date = isoInput instanceof Date ? isoInput : new Date(isoInput);
  if (Number.isNaN(date.getTime())) return "";

  const pad = (n: number) => String(n).padStart(2, "0");
  // Formato ISO-UTC estable entre SSR y cliente sin depender de la zona horaria del dispositivo
  const day = pad(date.getUTCDate());
  const month = pad(date.getUTCMonth() + 1);
  const year = date.getUTCFullYear();
  const hours = pad(date.getUTCHours());
  const minutes = pad(date.getUTCMinutes());
  return `${day}/${month}/${year} ${hours}:${minutes} UTC`;
}
