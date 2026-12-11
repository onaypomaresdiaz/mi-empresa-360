import { prisma } from "./db";

const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "c",
  "catalogo",
  "configuracion",
  "dashboard",
  "health",
  "ingresar",
  "invitacion",
  "login",
  "onboarding",
  "public",
  "registro",
  "static",
]);

export function normalizeSlug(raw: string): string {
  return raw.toLowerCase().trim();
}

export function validateCatalogSlug(raw: string): { valid: boolean; slug: string; error?: string } {
  const slug = normalizeSlug(raw);
  if (slug.length < 3 || slug.length > 60) {
    return {
      valid: false,
      slug,
      error: "El enlace público (slug) debe tener entre 3 y 60 caracteres",
    };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return {
      valid: false,
      slug,
      error:
        "El slug solo puede contener letras minúsculas, números y guiones medios (sin espacios ni caracteres especiales)",
    };
  }
  if (RESERVED_SLUGS.has(slug)) {
    return {
      valid: false,
      slug,
      error: "Este identificador está reservado por el sistema. Elige otro nombre.",
    };
  }
  return { valid: true, slug };
}

export function getAppBaseUrl(): string {
  const configured = (process.env.APP_URL || "http://localhost:3000").trim();
  return configured.replace(/\/+$/, "");
}

export function buildPublicCatalogUrl(slug: string): string {
  return `${getAppBaseUrl()}/c/${encodeURIComponent(slug)}`;
}

export interface PublicCatalogProduct {
  id: string;
  name: string;
  sku: string;
  type: "PRODUCT" | "SERVICE";
  description: string | null;
  price: number;
  imageUrl: string | null;
  categoryId: string | null;
  categoryName: string | null;
  inStock: boolean;
}

export interface PublicCatalogCategory {
  id: string;
  name: string;
  productCount: number;
}

export interface PublicCatalogPayload {
  company: {
    name: string;
    slug: string;
    currency: string;
    logoUrl: string | null;
    primaryColor: string;
    secondaryColor: string;
    catalogMessage: string | null;
  };
  categories: PublicCatalogCategory[];
  products: PublicCatalogProduct[];
}

/**
 * Consulta pública estrictamente saneada para /c/[slug] y GET /api/v1/public/catalog/[slug] (CA-15.3, CA-15.4, CA-15.6).
 * - Retorna null si el slug no existe o si isCatalogActive === false.
 * - Excluye estrictamente cost, currentStock numérico exacto, minStock, datos de clientes, ventas y productos no publicados o inactivos.
 */
export async function getPublicCatalogBySlug(
  rawSlug: string,
  filters?: { q?: string; categoryId?: string }
): Promise<PublicCatalogPayload | null> {
  const slug = normalizeSlug(rawSlug);
  if (!slug) return null;

  const company = await prisma.company.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      currency: true,
      logoUrl: true,
      primaryColor: true,
      secondaryColor: true,
      isCatalogActive: true,
      catalogMessage: true,
    },
  });

  if (!company || !company.isCatalogActive) {
    return null;
  }

  const q = (filters?.q || "").trim();
  const categoryId = (filters?.categoryId || "").trim();

  const [allPublishedForCategories, products] = await Promise.all([
    prisma.product.findMany({
      where: {
        companyId: company.id,
        isActive: true,
        isPublished: true,
        categoryId: { not: null },
      },
      select: {
        categoryId: true,
        category: { select: { id: true, name: true, isActive: true } },
      },
    }),
    prisma.product.findMany({
      where: {
        companyId: company.id,
        isActive: true,
        isPublished: true,
        ...(categoryId && categoryId !== "ALL" ? { categoryId } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
                { sku: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        sku: true,
        type: true,
        description: true,
        price: true,
        imageUrl: true,
        trackStock: true,
        currentStock: true, // Solo se usa internamente para derivar inStock booleano; JAMÁS se serializa
        categoryId: true,
        category: { select: { name: true } },
      },
      orderBy: [{ name: "asc" }],
    }),
  ]);

  const catCounts = new Map<string, PublicCatalogCategory>();
  for (const row of allPublishedForCategories) {
    if (!row.category || !row.category.isActive) continue;
    const prev = catCounts.get(row.category.id);
    if (prev) {
      prev.productCount += 1;
    } else {
      catCounts.set(row.category.id, {
        id: row.category.id,
        name: row.category.name,
        productCount: 1,
      });
    }
  }

  const categories = Array.from(catCounts.values()).sort((a, b) => a.name.localeCompare(b.name));

  // Serialización estricta: únicamente campos públicos permitidos (CA-15.4)
  const sanitizedProducts: PublicCatalogProduct[] = products.map((p) => {
    const inStock = p.type === "SERVICE" || !p.trackStock || p.currentStock > 0;
    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      type: p.type,
      description: p.description,
      price: Number(p.price),
      imageUrl: p.imageUrl
        ? `/api/v1/public/catalog/${encodeURIComponent(company.slug)}/products/${p.id}/image`
        : null,
      categoryId: p.categoryId,
      categoryName: p.category?.name ?? null,
      inStock,
    };
  });

  return {
    company: {
      name: company.name,
      slug: company.slug,
      currency: company.currency,
      logoUrl: company.logoUrl,
      primaryColor: company.primaryColor,
      secondaryColor: company.secondaryColor,
      catalogMessage: company.catalogMessage,
    },
    categories,
    products: sanitizedProducts,
  };
}
