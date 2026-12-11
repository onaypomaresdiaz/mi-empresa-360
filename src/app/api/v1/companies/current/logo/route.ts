import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // 1. Verificación de permiso (OWNER o ADMIN)
    if (!hasPermission(tenant.role, "company.settings")) {
      return NextResponse.json(
        { error: "No dispone de permisos para modificar el logotipo de la empresa" },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("logo") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No se proporcionó ningún archivo de imagen" }, { status: 400 });
    }

    // 2. Validación estricta de tamaño máximo: 2 MB (CA-04.3)
    const MAX_SIZE = 2 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        {
          error: "El archivo excede el tamaño máximo permitido de 2 MB. Por favor optimice la imagen.",
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 3. Detección y rechazo explícito de SVG (CA-04.3)
    const rawHead = buffer.subarray(0, 256).toString("utf-8").toLowerCase();
    const isSvg =
      file.name.toLowerCase().endsWith(".svg") ||
      file.type === "image/svg+xml" ||
      rawHead.includes("<svg") ||
      rawHead.includes("<?xml");

    if (isSvg) {
      return NextResponse.json(
        {
          error:
            "Formato SVG no permitido por razones de seguridad. Únicamente se admiten imágenes JPG, PNG o WebP de hasta 2 MB.",
        },
        { status: 400 }
      );
    }

    // 4. Validación de bytes mágicos de encabezado
    let ext = "";
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      ext = "png";
    } else if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      ext = "jpg";
    } else if (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
      ext = "webp";
    }

    if (!ext) {
      return NextResponse.json(
        {
          error:
            "El archivo subido no es una imagen válida o su extensión no coincide con su contenido. Se admiten únicamente formatos JPG, PNG y WebP.",
        },
        { status: 400 }
      );
    }

    // 5. Guardar en almacenamiento seguro del entorno
    const storageDir = path.resolve(process.cwd(), process.env.STORAGE_DIR || "storage/dev");
    const logosDir = path.join(storageDir, "logos");
    if (!fs.existsSync(logosDir)) {
      fs.mkdirSync(logosDir, { recursive: true });
    }

    const filename = `${tenant.companyId}-${Date.now()}.${ext}`;
    const destination = path.join(logosDir, filename);
    fs.writeFileSync(destination, buffer);

    const logoUrl = `/api/v1/storage/logos/${filename}`;

    // 6. Actualizar empresa en la base de datos
    await prisma.company.update({
      where: { id: tenant.companyId },
      data: { logoUrl },
    });

    // 7. Auditoría
    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "COMPANY_SETTINGS_UPDATED",
        entity: "Company",
        entityId: tenant.companyId,
        metadata: {
          field: "logoUrl",
          logoUrl,
          filename,
          sizeBytes: file.size,
        },
      },
    });

    return NextResponse.json({
      success: true,
      logoUrl,
    });
  } catch (error) {
    console.error("Error al subir logotipo:", error);
    return NextResponse.json(
      { error: "Error interno al procesar el logotipo" },
      { status: 500 }
    );
  }
}
