import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/server/db";
import { normalizeSlug } from "@/server/public-catalog";

/**
 * Sirve públicamente la imagen de un producto activo y publicado perteneciente a un catálogo activo.
 * Evita exponer companyId en URLs públicas y funciona sin conflictos aunque el visitante tenga sesión activa en otra empresa.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string; productId: string }> }
) {
  try {
    const { slug: rawSlug, productId } = await params;
    const slug = normalizeSlug(rawSlug);
    if (!slug || !productId) {
      return NextResponse.json({ error: "Imagen no encontrada" }, { status: 404 });
    }

    const product = await prisma.product.findFirst({
      where: {
        id: productId,
        isActive: true,
        isPublished: true,
        imageUrl: { not: null },
        company: {
          slug,
          isCatalogActive: true,
        },
      },
      select: {
        imageUrl: true,
      },
    });

    if (!product?.imageUrl || !product.imageUrl.startsWith("/api/v1/storage/")) {
      return NextResponse.json({ error: "Imagen no encontrada" }, { status: 404 });
    }

    const relativeSegments = product.imageUrl
      .replace(/^\/api\/v1\/storage\//, "")
      .split("/")
      .filter(Boolean);

    const storageRoot = path.resolve(process.cwd(), process.env.STORAGE_DIR || "storage/dev");
    const safePath = path.normalize(path.join(storageRoot, ...relativeSegments));

    if (!safePath.startsWith(storageRoot) || !fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
      return NextResponse.json({ error: "Imagen no encontrada" }, { status: 404 });
    }

    const ext = path.extname(safePath).toLowerCase();
    let contentType = "application/octet-stream";
    if (ext === ".png") contentType = "image/png";
    else if (ext === ".jpg" || ext === ".jpeg") contentType = "image/jpeg";
    else if (ext === ".webp") contentType = "image/webp";

    const fileBuffer = fs.readFileSync(safePath);
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error) {
    console.error("Error al servir imagen pública de producto:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
