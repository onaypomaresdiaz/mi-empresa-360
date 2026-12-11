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

export interface TicketPdfData {
  company: {
    name: string;
    slug: string;
    currency: string;
    primaryColor: string;
    logoUrl: string | null;
    ticketFooter: string;
  };
  sale: {
    saleNumber: string;
    createdAt: Date;
    sellerName: string;
    customerName: string;
    subtotal: number;
    discountTotal: number;
    taxBaseTotal: number;
    taxTotal: number;
    total: number;
    paymentMethod: string;
    amountReceived: number | null;
    changeAmount: number;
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

function formatTicketMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toFixed(2)}`;
}

function formatPaymentMethodLabel(method: string): string {
  switch (method) {
    case "CASH":
      return "Efectivo";
    case "CARD":
      return "Tarjeta (terminal externa)";
    case "TRANSFER":
      return "Transferencia";
    case "STRIPE":
      return "Pago online (Stripe)";
    default:
      return method;
  }
}

function resolveLogoBuffer(logoUrl: string | null): Buffer | null {
  if (!logoUrl || !logoUrl.startsWith("/api/v1/storage/")) return null;
  try {
    const rel = logoUrl.replace(/^\/api\/v1\/storage\//, "");
    const ext = path.extname(rel).toLowerCase();
    // @react-pdf/renderer soporta PNG y JPG nativamente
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
    paddingTop: 14,
    paddingBottom: 18,
    paddingHorizontal: 12,
    fontFamily: "Helvetica",
    fontSize: 8.5,
    color: "#111827",
    backgroundColor: "#ffffff",
  },
  accentBar: {
    height: 4,
    borderRadius: 2,
    marginBottom: 8,
  },
  header: {
    alignItems: "center",
    marginBottom: 8,
  },
  logo: {
    width: 44,
    height: 44,
    objectFit: "contain",
    marginBottom: 5,
  },
  companyName: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    marginBottom: 2,
  },
  subtleText: {
    fontSize: 7.5,
    color: "#4b5563",
    textAlign: "center",
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: "#d1d5db",
    borderBottomStyle: "dashed",
    marginVertical: 6,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 2.5,
  },
  metaLabel: {
    fontSize: 7.5,
    color: "#4b5563",
  },
  metaValue: {
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    color: "#111827",
  },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#9ca3af",
    paddingBottom: 3,
    marginBottom: 4,
  },
  thDesc: { flex: 1, fontSize: 7.5, fontFamily: "Helvetica-Bold" },
  thQty: { width: 24, fontSize: 7.5, fontFamily: "Helvetica-Bold", textAlign: "center" },
  thTotal: { width: 54, fontSize: 7.5, fontFamily: "Helvetica-Bold", textAlign: "right" },
  itemBlock: {
    marginBottom: 4,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  itemName: {
    flex: 1,
    fontSize: 8,
    paddingRight: 4,
  },
  itemQty: {
    width: 24,
    fontSize: 8,
    textAlign: "center",
  },
  itemTotal: {
    width: 54,
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    textAlign: "right",
  },
  itemSub: {
    fontSize: 7,
    color: "#6b7280",
    marginTop: 1,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 2.5,
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: "#111827",
  },
  grandTotalLabel: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
  },
  grandTotalValue: {
    fontSize: 10.5,
    fontFamily: "Helvetica-Bold",
  },
  footer: {
    marginTop: 10,
    alignItems: "center",
  },
  footerMessage: {
    fontSize: 8,
    textAlign: "center",
    color: "#374151",
    marginBottom: 6,
  },
  nonFiscalBox: {
    borderWidth: 1,
    borderColor: "#9ca3af",
    borderRadius: 3,
    paddingVertical: 4,
    paddingHorizontal: 6,
    width: "100%",
  },
  nonFiscalText: {
    fontSize: 7.2,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    color: "#374151",
  },
});

export async function renderSaleTicketPdf(data: TicketPdfData): Promise<Buffer> {
  const { company, sale } = data;
  const logoBuffer = resolveLogoBuffer(company.logoUrl);
  const accentColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(company.primaryColor)
    ? company.primaryColor
    : "#2563eb";

  // 80 mm = 226.77 pt; altura dinámica según número de líneas
  const pageHeight = Math.max(420, 320 + sale.items.length * 28);
  const formattedDate = new Intl.DateTimeFormat("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(sale.createdAt);

  const doc = (
    <Document
      title={`Ticket ${sale.saleNumber} - ${company.name}`}
      author={company.name}
    >
      <Page size={[226.77, pageHeight]} style={styles.page}>
        <View style={[styles.accentBar, { backgroundColor: accentColor }]} />

        <View style={styles.header}>
          {logoBuffer && (
            // eslint-disable-next-line jsx-a11y/alt-text
            <Image src={logoBuffer} style={styles.logo} />
          )}
          <Text style={styles.companyName}>{company.name}</Text>
          <Text style={styles.subtleText}>Comprobante de Venta · /c/{company.slug}</Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Ticket Nº:</Text>
          <Text style={styles.metaValue}>{sale.saleNumber}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Fecha:</Text>
          <Text style={styles.metaValue}>{formattedDate}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Cliente:</Text>
          <Text style={styles.metaValue}>{sale.customerName}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Atendido por:</Text>
          <Text style={styles.metaValue}>{sale.sellerName}</Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.tableHeader}>
          <Text style={styles.thDesc}>Descripción</Text>
          <Text style={styles.thQty}>Cant</Text>
          <Text style={styles.thTotal}>Importe</Text>
        </View>

        {sale.items.map((item, i) => (
          <View key={i} style={styles.itemBlock}>
            <View style={styles.itemRow}>
              <Text style={styles.itemName}>{item.productName}</Text>
              <Text style={styles.itemQty}>{item.quantity}</Text>
              <Text style={styles.itemTotal}>
                {formatTicketMoney(item.netTotal, company.currency)}
              </Text>
            </View>
            <Text style={styles.itemSub}>
              {item.productSku} · {formatTicketMoney(item.unitPrice, company.currency)} c/u
              {item.discountAmount > 0
                ? ` · Desc -${formatTicketMoney(item.discountAmount, company.currency)}`
                : ""}
            </Text>
          </View>
        ))}

        <View style={styles.divider} />

        <View style={styles.totalRow}>
          <Text style={styles.metaLabel}>Subtotal:</Text>
          <Text style={styles.metaValue}>
            {formatTicketMoney(sale.subtotal, company.currency)}
          </Text>
        </View>

        {sale.discountTotal > 0 && (
          <View style={styles.totalRow}>
            <Text style={styles.metaLabel}>Descuentos:</Text>
            <Text style={styles.metaValue}>
              -{formatTicketMoney(sale.discountTotal, company.currency)}
            </Text>
          </View>
        )}

        <View style={styles.totalRow}>
          <Text style={styles.metaLabel}>Impuestos incluidos:</Text>
          <Text style={styles.metaValue}>
            {formatTicketMoney(sale.taxTotal, company.currency)}
          </Text>
        </View>

        <View style={styles.grandTotalRow}>
          <Text style={styles.grandTotalLabel}>TOTAL:</Text>
          <Text style={styles.grandTotalValue}>
            {formatTicketMoney(sale.total, company.currency)}
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Método de pago:</Text>
          <Text style={styles.metaValue}>{formatPaymentMethodLabel(sale.paymentMethod)}</Text>
        </View>

        {sale.paymentMethod === "CASH" && sale.amountReceived !== null && (
          <>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Recibido:</Text>
              <Text style={styles.metaValue}>
                {formatTicketMoney(sale.amountReceived, company.currency)}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Cambio:</Text>
              <Text style={styles.metaValue}>
                {formatTicketMoney(sale.changeAmount, company.currency)}
              </Text>
            </View>
          </>
        )}

        <View style={styles.footer}>
          {company.ticketFooter ? (
            <Text style={styles.footerMessage}>{company.ticketFooter}</Text>
          ) : null}
          <View style={styles.nonFiscalBox}>
            <Text style={styles.nonFiscalText}>
              Documento no válido como factura fiscal
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );

  return renderToBuffer(doc);
}
