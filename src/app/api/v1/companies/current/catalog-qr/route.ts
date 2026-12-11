import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { buildPublicCatalogUrl } from "@/server/public-catalog";

/**
 * Generación 100% local del código QR en formato PNG para el catálogo público de la empresa activa (CA-15.2).
 * Usa APP_URL configurado en el entorno (sin dependencias ni llamadas externas).
 */
export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "catalog.configure")) {
      return NextResponse.json(
        { error: "No dispone de permisos para generar el código QR del catálogo" },
        { status: 403 }
      );
    }

    const publicUrl = buildPublicCatalogUrl(tenant.company.slug);
    const pngBuffer = await QRCode.toBuffer(publicUrl, {
      type: "png",
      width: 512,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    });

    const isDownload = req.nextUrl.searchParams.get("download") === "1";
    const filename = `qr-catalogo-${tenant.company.slug}.png`;

    return new NextResponse(new Uint8Array(pngBuffer), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": isDownload
          ? `attachment; filename="${filename}"`
          : `inline; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Catalog-Url": publicUrl,
      },
    });
  } catch (error) {
    console.error("Error al generar código QR del catálogo:", error);
    return NextResponse.json(
      { error: "Error interno al generar el código QR" },
      { status: 500 }
    );
  }
}
