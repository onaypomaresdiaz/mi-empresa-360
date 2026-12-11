import { Role } from "@prisma/client";

/**
 * Matriz de permisos oficial de Mi Empresa 360 (módulo puro sin dependencia de Next.js).
 */
export const PERMISSIONS = {
  "company.settings": ["OWNER", "ADMIN"],
  "company.ai_policy": ["OWNER"],
  "team.manage": ["OWNER", "ADMIN"],
  "products.manage": ["OWNER", "ADMIN"],
  "products.view": ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"],
  "inventory.manage": ["OWNER", "ADMIN", "WAREHOUSE"],
  "inventory.view": ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"],
  "customers.manage": ["OWNER", "ADMIN", "SELLER"],
  "sales.create": ["OWNER", "ADMIN", "SELLER"],
  "sales.view": ["OWNER", "ADMIN", "SELLER"],
  "sales.void": ["OWNER", "ADMIN"],
  "sales.discount_override": ["OWNER", "ADMIN"],
  "quotes.manage": ["OWNER", "ADMIN", "SELLER"],
  "orders.view": ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"],
  "orders.manage": ["OWNER", "ADMIN", "SELLER"],
  "finance.view": ["OWNER", "ADMIN"],
  "finance.manage": ["OWNER", "ADMIN"],
  "catalog.configure": ["OWNER", "ADMIN"],
  "assistant.use": ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"],
  "audit.view": ["OWNER", "ADMIN"],
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: PermissionKey): boolean {
  const allowed = PERMISSIONS[permission];
  return allowed ? (allowed as readonly Role[]).includes(role) : false;
}
