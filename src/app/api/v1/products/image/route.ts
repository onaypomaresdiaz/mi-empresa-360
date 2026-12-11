import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { validateImageBuffer } from "@/lib/image-validation";

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "products.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para subir imágenes de productos" },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = (formData.get("image") || formData.get("file")) as File | null;

    if (!file) {
      return NextResponse.json({ error: "No se proporcionó ningún archivo de imagen" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const validation = validateImageBuffer(buffer, file.name, file.type, file.size);
    if (!validation.valid || !validation.ext) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const storageDir = path.resolve(process.cwd(), process.env.STORAGE_DIR || "storage/dev");
    const companyProductsDir = path.join(storageDir, "products", tenant.companyId);
    if (!fs.existsSync(companyProductsDir)) {
      fs.mkdirSync(companyProductsDir, { recursive: true });
    }

    const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${validation.ext}`;
    const destination = path.join(companyProductsDir, filename);
    fs.writeFileSync(destination, buffer);

    const imageUrl = `/api/v1/storage/products/${tenant.companyId}/${filename}`;

    return NextResponse.json({
      success: true,
      imageUrl,
    });
  } catch (error) {
    console.error("Error al subir imagen de producto:", error);
    return NextResponse.json(
      { error: "Error interno al procesar la imagen del producto" },
      { status: 500 }
    );
  }
}
