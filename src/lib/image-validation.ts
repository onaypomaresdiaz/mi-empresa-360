export interface ImageValidationResult {
  valid: boolean;
  ext?: "png" | "jpg" | "webp";
  error?: string;
}

const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

export function validateImageBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  sizeBytes: number
): ImageValidationResult {
  if (sizeBytes > MAX_IMAGE_SIZE_BYTES) {
    return {
      valid: false,
      error:
        "El archivo excede el tamaño máximo permitido de 2 MB. Por favor optimice la imagen.",
    };
  }

  const rawHead = buffer.subarray(0, 256).toString("utf-8").toLowerCase();
  const isSvg =
    fileName.toLowerCase().endsWith(".svg") ||
    mimeType === "image/svg+xml" ||
    rawHead.includes("<svg") ||
    rawHead.includes("<?xml");

  if (isSvg) {
    return {
      valid: false,
      error:
        "Formato SVG no permitido por razones de seguridad. Únicamente se admiten imágenes JPG, PNG o WebP de hasta 2 MB.",
    };
  }

  let ext: "png" | "jpg" | "webp" | undefined;
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    ext = "png";
  } else if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    ext = "jpg";
  } else if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    ext = "webp";
  }

  if (!ext) {
    return {
      valid: false,
      error:
        "El archivo subido no es una imagen válida o su extensión no coincide con su contenido. Se admiten únicamente formatos JPG, PNG y WebP.",
    };
  }

  return { valid: true, ext };
}
