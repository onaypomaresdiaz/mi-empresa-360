import { NextRequest, NextResponse } from "next/server";
import { getPublicCatalogBySlug } from "@/server/public-catalog";

/**
 * Endpoint público sin autenticación del catálogo digital (CA-15.3, CA-15.4, CA-15.6).
 * Devuelve únicamente datos públicos saneados (sin costos, sin stock numérico exacto, sin datos internos).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q") || undefined;
    const categoryId = sp.get("categoryId") || undefined;

    const catalog = await getPublicCatalogBySlug(slug, { q, categoryId });

    if (!catalog) {
      return NextResponse.json(
        { error: "Catálogo no disponible o no encontrado" },
        { status: 404 }
      );
    }

    return NextResponse.json(catalog, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error al consultar catálogo público:", error);
    return NextResponse.json(
      { error: "Error interno al cargar el catálogo público" },
      { status: 500 }
    );
  }
}
