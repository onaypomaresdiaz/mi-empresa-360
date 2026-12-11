import React from "react";
import fs from "node:fs";
import path from "node:path";
import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
  renderToBuffer,
} from "@react-pdf/renderer";

export interface QuotePdfData {
  company: {
    name: string;
    slug: string;
    currency: string;
    primaryColor: string;
    secondaryColor: string;
    logoUrl: string | null;
    ticketFooter: string;
  };
  quote: {
    quoteNumber: string;
    status: string;
    createdAt: Date;
    validUntil: Date;
    sellerName: string;
    notes: string | null;
    subtotal: number;
    discountTotal: number;
    taxBaseTotal: number;
    taxTotal: number;
    total: number;
    customer: {
      name: string;
      email: string | null;
      phone: string | null;
      taxId: string | null;
      address: string | null;
    };
    items: Array<{
      productName: string;
      productSku: string;
      quantity: number;
      unitPrice: number;
      discountAmount: number;
      netTotal: number;
    }>;
  };
}

function formatMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toFixed(2)}`;
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Borrador",
  SENT: "Enviada",
  ACCEPTED: "Aceptada",
  REJECTED: "Rechazada",
  EXPIRED: "Vencida",
  CONVERTED: "Convertida en venta",
};

function resolveLogoBuffer(logoUrl: string | null): Buffer | null {
  if (!logoUrl || !logoUrl.startsWith("/api/v1/storage/")) return null;
  try {
    const rel = logoUrl.replace(/^\/api\/v1\/storage\//, "");
    const ext = path.extname(rel).toLowerCase();
    if (ext !== ".png" && ext !== ".jpg" && ext !== ".jpeg") return null;
    const storageRoot = path.resolve(process.cwd(), process.env.STORAGE_DIR || "storage/dev");
    const safePath = path.normalize(path.join(storageRoot, rel));
    if (!safePath.startsWith(storageRoot)) return null;
    if (!fs.existsSync(safePath)) return null;
    return fs.readFileSync(safePath);
  } catch {
    return null;
  }
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 32,
    paddingBottom: 42,
    paddingHorizontal: 38,
    fontFamily: "Helvetica",
    fontSize: 9.5,
    color: "#111827",
    backgroundColor: "#ffffff",
  },
  accentBar: {
    height: 6,
    borderRadius: 3,
    marginBottom: 18,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 18,
  },
  brandCol: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "60%",
  },
  logo: {
    width: 48,
    height: 48,
    objectFit: "contain",
    marginRight: 12,
  },
  companyName: {
    fontSize: 16,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
    marginBottom: 2,
  },
  companySub: {
    fontSize: 8.5,
    color: "#475569",
  },
  docBadgeCol: {
    alignItems: "flex-end",
  },
  docTitle: {
    fontSize: 15,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 0.8,
  },
  docNumber: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
    marginTop: 2,
  },
  docMeta: {
    fontSize: 8.5,
    color: "#475569",
    marginTop: 2,
  },
  infoGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 6,
    padding: 12,
    marginBottom: 18,
  },
  infoBox: {
    width: "48%",
  },
  infoHeading: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    color: "#64748b",
    textTransform: "uppercase",
    marginBottom: 4,
  },
  infoPrimary: {
    fontSize: 10.5,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
    marginBottom: 2,
  },
  infoLine: {
    fontSize: 8.5,
    color: "#334155",
    marginBottom: 2,
  },
  tableHeader: {
    flexDirection: "row",
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 4,
    marginBottom: 4,
  },
  thText: {
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: "#ffffff",
  },
  colDesc: { flex: 1, paddingRight: 8 },
  colQty: { width: 40, textAlign: "center" },
  colUnit: { width: 72, textAlign: "right" },
  colDisc: { width: 66, textAlign: "right" },
  colTotal: { width: 80, textAlign: "right" },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    alignItems: "center",
  },
  itemName: {
    fontSize: 9.2,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
  },
  itemSku: {
    fontSize: 7.5,
    color: "#64748b",
    marginTop: 1,
  },
  cellText: {
    fontSize: 8.8,
    color: "#1e293b",
  },
  cellBold: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
  },
  totalsWrap: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 14,
  },
  totalsBox: {
    width: 230,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 6,
    padding: 10,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  totalLabel: {
    fontSize: 8.8,
    color: "#475569",
  },
  totalVal: {
    fontSize: 8.8,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1.5,
    borderTopColor: "#0f172a",
  },
  grandTotalLabel: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
  },
  grandTotalVal: {
    fontSize: 11.5,
    fontFamily: "Helvetica-Bold",
  },
  notesBox: {
    marginTop: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 6,
    backgroundColor: "#fffbeb",
  },
  notesTitle: {
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: "#92400e",
    marginBottom: 3,
  },
  notesText: {
    fontSize: 8.5,
    color: "#78350f",
    lineHeight: 1.4,
  },
  footer: {
    marginTop: 22,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    alignItems: "center",
  },
  footerMsg: {
    fontSize: 8.5,
    color: "#475569",
    marginBottom: 6,
    textAlign: "center",
  },
  nonFiscalBox: {
    borderWidth: 1,
    borderColor: "#94a3b8",
    borderRadius: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    width: "100%",
  },
  nonFiscalText: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    color: "#334155",
    textAlign: "center",
  },
});

export async function renderQuotePdf(data: QuotePdfData): Promise<Buffer> {
  const { company, quote } = data;
  const logoBuffer = resolveLogoBuffer(company.logoUrl);
  const accentColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(company.primaryColor)
    ? company.primaryColor
    : "#2563eb";

  const issuedDate = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" }).format(
    quote.createdAt
  );
  const validDate = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" }).format(
    quote.validUntil
  );

  const doc = (
    <Document
      title={`Cotización ${quote.quoteNumber} - ${company.name}`}
      author={company.name}
    >
      <Page size="A4" style={styles.page}>
        <View style={[styles.accentBar, { backgroundColor: accentColor }]} />

        <View style={styles.headerRow}>
          <View style={styles.brandCol}>
            {logoBuffer && (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={logoBuffer} style={styles.logo} />
            )}
            <View>
              <Text style={styles.companyName}>{company.name}</Text>
              <Text style={styles.companySub}>Catálogo oficial · /c/{company.slug}</Text>
              <Text style={styles.companySub}>Moneda: {company.currency}</Text>
            </View>
          </View>

          <View style={styles.docBadgeCol}>
            <Text style={[styles.docTitle, { color: accentColor }]}>COTIZACIÓN COMERCIAL</Text>
            <Text style={styles.docNumber}>{quote.quoteNumber}</Text>
            <Text style={styles.docMeta}>
              Estado: {STATUS_LABELS[quote.status] || quote.status}
            </Text>
          </View>
        </View>

        <View style={styles.infoGrid}>
          <View style={styles.infoBox}>
            <Text style={styles.infoHeading}>Preparado para</Text>
            <Text style={styles.infoPrimary}>{quote.customer.name}</Text>
            {quote.customer.taxId ? (
              <Text style={styles.infoLine}>Documento / NIT: {quote.customer.taxId}</Text>
            ) : null}
            {quote.customer.email ? (
              <Text style={styles.infoLine}>Correo: {quote.customer.email}</Text>
            ) : null}
            {quote.customer.phone ? (
              <Text style={styles.infoLine}>Teléfono: {quote.customer.phone}</Text>
            ) : null}
            {quote.customer.address ? (
              <Text style={styles.infoLine}>Dirección: {quote.customer.address}</Text>
            ) : null}
          </View>

          <View style={styles.infoBox}>
            <Text style={styles.infoHeading}>Condiciones del documento</Text>
            <Text style={styles.infoLine}>Fecha de emisión: {issuedDate}</Text>
            <Text style={styles.infoLine}>Válida hasta: {validDate}</Text>
            <Text style={styles.infoLine}>Asesor comercial: {quote.sellerName}</Text>
            <Text style={styles.infoLine}>Precios sujetos a disponibilidad de stock</Text>
          </View>
        </View>

        <View style={[styles.tableHeader, { backgroundColor: accentColor }]}>
          <Text style={[styles.thText, styles.colDesc]}>Producto / Servicio</Text>
          <Text style={[styles.thText, styles.colQty]}>Cant.</Text>
          <Text style={[styles.thText, styles.colUnit]}>P. Unitario</Text>
          <Text style={[styles.thText, styles.colDisc]}>Descuento</Text>
          <Text style={[styles.thText, styles.colTotal]}>Subtotal</Text>
        </View>

        {quote.items.map((item, idx) => (
          <View key={idx} style={styles.tableRow}>
            <View style={styles.colDesc}>
              <Text style={styles.itemName}>{item.productName}</Text>
              <Text style={styles.itemSku}>SKU: {item.productSku}</Text>
            </View>
            <Text style={[styles.cellText, styles.colQty]}>{item.quantity}</Text>
            <Text style={[styles.cellText, styles.colUnit]}>
              {formatMoney(item.unitPrice, company.currency)}
            </Text>
            <Text style={[styles.cellText, styles.colDisc]}>
              {item.discountAmount > 0
                ? `-${formatMoney(item.discountAmount, company.currency)}`
                : "—"}
            </Text>
            <Text style={[styles.cellBold, styles.colTotal]}>
              {formatMoney(item.netTotal, company.currency)}
            </Text>
          </View>
        ))}

        <View style={styles.totalsWrap}>
          <View style={styles.totalsBox}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Subtotal bruto:</Text>
              <Text style={styles.totalVal}>
                {formatMoney(quote.subtotal, company.currency)}
              </Text>
            </View>
            {quote.discountTotal > 0 && (
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Descuentos:</Text>
                <Text style={styles.totalVal}>
                  -{formatMoney(quote.discountTotal, company.currency)}
                </Text>
              </View>
            )}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Base imponible:</Text>
              <Text style={styles.totalVal}>
                {formatMoney(quote.taxBaseTotal, company.currency)}
              </Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Impuestos incluidos:</Text>
              <Text style={styles.totalVal}>
                {formatMoney(quote.taxTotal, company.currency)}
              </Text>
            </View>
            <View style={styles.grandTotalRow}>
              <Text style={styles.grandTotalLabel}>TOTAL:</Text>
              <Text style={[styles.grandTotalVal, { color: accentColor }]}>
                {formatMoney(quote.total, company.currency)}
              </Text>
            </View>
          </View>
        </View>

        {quote.notes ? (
          <View style={styles.notesBox}>
            <Text style={styles.notesTitle}>Notas y Condiciones Comerciales</Text>
            <Text style={styles.notesText}>{quote.notes}</Text>
          </View>
        ) : null}

        <View style={styles.footer}>
          {company.ticketFooter ? (
            <Text style={styles.footerMsg}>{company.ticketFooter}</Text>
          ) : null}
          <View style={styles.nonFiscalBox}>
            <Text style={styles.nonFiscalText}>
              Documento no válido como factura fiscal · Cotización vigente hasta el {validDate}
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );

  return renderToBuffer(doc);
}
