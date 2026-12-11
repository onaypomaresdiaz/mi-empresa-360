import { cookies } from "next/headers";
import { prisma } from "./db";
import { getCurrentSession } from "./auth";
import { Role, MembershipStatus } from "@prisma/client";
import { PERMISSIONS, hasPermission, type PermissionKey } from "./permissions";

export { PERMISSIONS, hasPermission, type PermissionKey };

export const ACTIVE_COMPANY_COOKIE = "active_company_id";

export interface TenantContext {
  userId: string;
  companyId: string;
  role: Role;
  status: MembershipStatus;
  company: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    timezone: string;
    taxRate: number;
    logoUrl: string | null;
    primaryColor: string;
    secondaryColor: string;
    ticketFooter: string;
    maxSellerDiscount: number;
    quoteValidityDays: number;
    aiRealModeAllowed: boolean;
    isCatalogActive: boolean;
    catalogMessage: string | null;
  };
}

export async function getTenantContext(): Promise<TenantContext | null> {
  const sessionData = await getCurrentSession();
  if (!sessionData) return null;

  const { user } = sessionData;
  const cookieStore = await cookies();
  const activeCompanyIdCookie = cookieStore.get(ACTIVE_COMPANY_COOKIE)?.value;

  // Buscar todas las membresías activas del usuario
  const memberships = await prisma.membership.findMany({
    where: {
      userId: user.id,
      status: "ACTIVE",
    },
    include: {
      company: {
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          timezone: true,
          taxRate: true,
          logoUrl: true,
          primaryColor: true,
          secondaryColor: true,
          ticketFooter: true,
          maxSellerDiscount: true,
          quoteValidityDays: true,
          aiRealModeAllowed: true,
          isCatalogActive: true,
          catalogMessage: true,
        },
      },
    },
  });

  if (memberships.length === 0) {
    return null; // El usuario no pertenece a ninguna empresa activa
  }

  // 1. Intentar seleccionar la empresa indicada en la cookie si el usuario tiene membresía en ella
  let activeMembership = activeCompanyIdCookie
    ? memberships.find((m) => m.companyId === activeCompanyIdCookie)
    : null;

  // 2. Si no hay cookie o la cookie apunta a una empresa no autorizada, usar la primera empresa
  if (!activeMembership) {
    activeMembership = memberships[0];
  }

  if (!activeMembership) return null;

  return {
    userId: user.id,
    companyId: activeMembership.companyId,
    role: activeMembership.role,
    status: activeMembership.status,
    company: activeMembership.company,
  };
}

export async function getUserCompanies(userId: string) {
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      status: "ACTIVE",
    },
    include: {
      company: true,
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  return memberships.map((m) => ({
    ...m.company,
    role: m.role,
  }));
}
