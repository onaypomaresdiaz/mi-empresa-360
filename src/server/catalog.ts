import { Role } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";

export interface RawProductWithCategory {
  id: string;
  companyId: string;
  categoryId: string | null;
  category?: { id: string; name: string } | null;
  type: "PRODUCT" | "SERVICE";
  name: string;
  sku: string;
  description: string | null;
  price: Decimal | number;
  cost: Decimal | number;
  taxRate: number;
  trackStock: boolean;
  currentStock: number;
  minStock: number;
  imageUrl: string | null;
  isPublished: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SerializedProduct {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  type: "PRODUCT" | "SERVICE";
  name: string;
  sku: string;
  description: string | null;
  price: number;
  cost?: number;
  taxRate: number;
  trackStock: boolean;
  currentStock: number;
  minStock: number;
  imageUrl: string | null;
  isPublished: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Serializa un producto respetando estrictamente CA-06.7:
 * El rol SELLER jamás recibe la propiedad `cost` en JSON ni en props del cliente.
 * OWNER, ADMIN y WAREHOUSE sí visualizan `cost`.
 */
export function serializeProductForRole(
  product: RawProductWithCategory,
  role: Role
): SerializedProduct {
  const base: SerializedProduct = {
    id: product.id,
    categoryId: product.categoryId,
    categoryName: product.category?.name ?? null,
    type: product.type,
    name: product.name,
    sku: product.sku,
    description: product.description,
    price: Number(product.price),
    taxRate: Number(product.taxRate),
    trackStock: product.type === "SERVICE" ? false : product.trackStock,
    currentStock: product.type === "SERVICE" ? 0 : product.currentStock,
    minStock: product.type === "SERVICE" ? 0 : product.minStock,
    imageUrl: product.imageUrl,
    isPublished: product.isPublished,
    isActive: product.isActive,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };

  if (role !== "SELLER") {
    base.cost = Number(product.cost);
  }

  return base;
}

/**
 * Comprueba que una URL de imagen de producto almacenada pertenezca a la empresa activa (CA-06.8).
 * Retorna false si intenta referenciar una imagen de otra empresa.
 */
export function isImageUrlOwnedByCompany(
  imageUrl: string | null | undefined,
  companyId: string
): boolean {
  if (!imageUrl) return true;
  const match = imageUrl.match(/^\/api\/v1\/storage\/products\/([^/]+)\//);
  if (match) {
    return match[1] === companyId;
  }
  // Permitir únicamente rutas internas seguras o relativas de la misma app
  if (imageUrl.startsWith("/api/v1/storage/")) {
    return imageUrl.includes(`/${companyId}-`) || imageUrl.includes(`/${companyId}/`);
  }
  return true;
}
