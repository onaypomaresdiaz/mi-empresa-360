import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";

const createCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre del cliente es obligatorio (mínimo 2 caracteres)")
    .max(150, "El nombre no puede superar 150 caracteres"),
  email: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      "Ingrese un correo electrónico válido"
    ),
  phone: z.string().trim().max(40).optional().nullable(),
  taxId: z.string().trim().max(60).optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    // CA-08.6: Rol WAREHOUSE no tiene customers.manage -> 403
    if (!hasPermission(tenant.role, "customers.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para consultar el directorio de clientes" },
        { status: 403 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const status = sp.get("status") || "active"; // active | inactive | all
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "20", 10) || 20));

    const where: Prisma.CustomerWhereInput = {
      companyId: tenant.companyId,
    };

    if (status === "active") where.isActive = true;
    else if (status === "inactive") where.isActive = false;

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { taxId: { contains: search, mode: "insensitive" } },
      ];
    }

    const [total, customers] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return NextResponse.json({
      customers: customers.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        taxId: c.taxId,
        address: c.address,
        notes: c.notes,
        isActive: c.isActive,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    console.error("Error al listar clientes:", error);
    return NextResponse.json({ error: "Error interno al obtener clientes" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "customers.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para registrar clientes" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = createCustomerSchema.safeParse(body);

    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of result.error.errors) {
        const key = String(issue.path[0] || "general");
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return NextResponse.json(
        { error: result.error.errors[0]?.message || "Datos inválidos", fieldErrors },
        { status: 400 }
      );
    }

    const data = result.data;
    const normalizedEmail = data.email ? data.email.toLowerCase().trim() : null;

    // CA-08.2: Correo único por empresa (admitido en empresas distintas)
    if (normalizedEmail) {
      const existing = await prisma.customer.findUnique({
        where: {
          companyId_email: {
            companyId: tenant.companyId,
            email: normalizedEmail,
          },
        },
      });
      if (existing) {
        return NextResponse.json(
          {
            error: `El correo "${normalizedEmail}" ya está registrado en esta empresa`,
            fieldErrors: { email: "Ya existe un cliente registrado con este correo en tu empresa" },
          },
          { status: 409 }
        );
      }
    }

    const created = await prisma.customer.create({
      data: {
        companyId: tenant.companyId,
        name: data.name,
        email: normalizedEmail,
        phone: data.phone || null,
        taxId: data.taxId || null,
        address: data.address || null,
        notes: data.notes || null,
        isActive: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "CUSTOMER_CREATED",
        entity: "Customer",
        entityId: created.id,
        metadata: { name: created.name, email: created.email },
      },
    });

    return NextResponse.json(
      {
        success: true,
        customer: {
          id: created.id,
          name: created.name,
          email: created.email,
          phone: created.phone,
          taxId: created.taxId,
          address: created.address,
          notes: created.notes,
          isActive: created.isActive,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error al crear cliente:", error);
    return NextResponse.json({ error: "Error interno al crear cliente" }, { status: 500 });
  }
}
