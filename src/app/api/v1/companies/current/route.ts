import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { buildPublicCatalogUrl, validateCatalogSlug } from "@/server/public-catalog";

const updateSettingsSchema = z.object({
  name: z.string().min(2, "El nombre debe tener al menos 2 caracteres").optional(),
  currency: z.string().min(2).optional(),
  timezone: z.string().min(2).optional(),
  taxRate: z.number().min(0, "El impuesto no puede ser negativo").max(1).optional(),
  maxSellerDiscount: z.number().min(0, "El descuento no puede ser negativo").max(100).optional(),
  quoteValidityDays: z.number().int().min(1, "La vigencia debe ser de al menos 1 día").optional(),
  ticketFooter: z.string().optional(),
  primaryColor: z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Color hexadecimal inválido").optional(),
  secondaryColor: z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Color hexadecimal inválido").optional(),
  aiRealModeAllowed: z.boolean().optional(),
  isCatalogActive: z.boolean().optional(),
  slug: z.string().trim().optional(),
  catalogMessage: z.string().trim().max(300, "El mensaje del catálogo no puede superar 300 caracteres").optional().nullable(),
});

export async function GET() {
  const tenant = await getTenantContext();
  if (!tenant) {
    return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
  }

  // Comprobar permiso de lectura de configuración
  if (!hasPermission(tenant.role, "company.settings")) {
    return NextResponse.json(
      { error: "No dispone de permisos para consultar la configuración de la empresa" },
      { status: 403 }
    );
  }

  return NextResponse.json({
    company: tenant.company,
    role: tenant.role,
  });
}

export async function PATCH(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // 1. Verificación de permiso general para modificar configuración (OWNER o ADMIN)
    if (!hasPermission(tenant.role, "company.settings")) {
      return NextResponse.json(
        { error: "No dispone de permisos para modificar la configuración de la empresa" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = updateSettingsSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Datos de configuración inválidos", details: result.error.errors },
        { status: 400 }
      );
    }

    const data = result.data;

    // 2. Verificación estricta: Solo el OWNER puede modificar la política de IA (CA-04.6)
    if (data.aiRealModeAllowed !== undefined && tenant.role !== "OWNER") {
      return NextResponse.json(
        { error: "Solo el Propietario tiene permisos para modificar la política de IA en modo real" },
        { status: 403 }
      );
    }

    const isAiPolicyChange =
      data.aiRealModeAllowed !== undefined &&
      data.aiRealModeAllowed !== tenant.company.aiRealModeAllowed;

    // 2.5 Validación de slug único del catálogo público (CA-15.1)
    let normalizedSlug: string | undefined;
    if (data.slug !== undefined) {
      if (!hasPermission(tenant.role, "catalog.configure")) {
        return NextResponse.json(
          { error: "No dispone de permisos para configurar el catálogo público" },
          { status: 403 }
        );
      }
      const slugCheck = validateCatalogSlug(data.slug);
      if (!slugCheck.valid) {
        return NextResponse.json(
          { error: slugCheck.error || "Slug inválido", field: "slug" },
          { status: 400 }
        );
      }
      if (slugCheck.slug !== tenant.company.slug) {
        const collision = await prisma.company.findFirst({
          where: {
            slug: slugCheck.slug,
            id: { not: tenant.companyId },
          },
          select: { id: true },
        });
        if (collision) {
          return NextResponse.json(
            {
              error: `El enlace "/c/${slugCheck.slug}" ya está en uso por otra empresa. Elige otro slug.`,
              field: "slug",
            },
            { status: 409 }
          );
        }
      }
      normalizedSlug = slugCheck.slug;
    }

    // 3. Persistir cambios en la base de datos
    const updatedCompany = await prisma.company.update({
      where: { id: tenant.companyId },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.currency ? { currency: data.currency } : {}),
        ...(data.timezone ? { timezone: data.timezone } : {}),
        ...(data.taxRate !== undefined ? { taxRate: data.taxRate } : {}),
        ...(data.maxSellerDiscount !== undefined ? { maxSellerDiscount: data.maxSellerDiscount } : {}),
        ...(data.quoteValidityDays !== undefined ? { quoteValidityDays: data.quoteValidityDays } : {}),
        ...(data.ticketFooter !== undefined ? { ticketFooter: data.ticketFooter } : {}),
        ...(data.primaryColor ? { primaryColor: data.primaryColor } : {}),
        ...(data.secondaryColor ? { secondaryColor: data.secondaryColor } : {}),
        ...(data.aiRealModeAllowed !== undefined ? { aiRealModeAllowed: data.aiRealModeAllowed } : {}),
        ...(data.isCatalogActive !== undefined ? { isCatalogActive: data.isCatalogActive } : {}),
        ...(normalizedSlug !== undefined ? { slug: normalizedSlug } : {}),
        ...(data.catalogMessage !== undefined
          ? { catalogMessage: data.catalogMessage ? data.catalogMessage.trim() : null }
          : {}),
      },
    });

    // 4. Registrar en Auditoría (CA-04.7 / CA-15.1)
    const isCatalogChange =
      data.isCatalogActive !== undefined ||
      normalizedSlug !== undefined ||
      data.catalogMessage !== undefined;
    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: isAiPolicyChange
          ? "COMPANY_AI_POLICY_UPDATED"
          : isCatalogChange
          ? "COMPANY_CATALOG_UPDATED"
          : "COMPANY_SETTINGS_UPDATED",
        entity: "Company",
        entityId: tenant.companyId,
        metadata: {
          changes: { ...data, ...(normalizedSlug ? { slug: normalizedSlug } : {}) },
          updatedByRole: tenant.role,
        },
      },
    });

    return NextResponse.json({
      success: true,
      company: updatedCompany,
      publicCatalogUrl: buildPublicCatalogUrl(updatedCompany.slug),
    });
  } catch (error) {
    console.error("Error al actualizar configuración:", error);
    return NextResponse.json(
      { error: "Error interno al guardar los cambios de configuración" },
      { status: 500 }
    );
  }
}
