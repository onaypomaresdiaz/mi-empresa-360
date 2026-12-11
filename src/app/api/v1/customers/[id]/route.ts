import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getTenantContext, hasPermission } from "@/server/tenant";
import { getEffectiveQuoteStatus } from "@/server/quotes";

const updateCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(150)
    .optional(),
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
  isActive: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "customers.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para consultar la ficha de clientes" },
        { status: 403 }
      );
    }

    const { id } = await params;

    // Aislamiento estricto: cliente de otra empresa -> 404 (CA-08.6)
    const customer = await prisma.customer.findFirst({
      where: { id, companyId: tenant.companyId },
    });

    if (!customer) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }

    // Consultar ventas, cotizaciones y pedidos online del cliente (CA-10.2, CA-12.7, CA-16.3)
    const [sales, quotes, onlineOrders] = await Promise.all([
      prisma.sale.findMany({
        where: { companyId: tenant.companyId, customerId: customer.id },
        include: {
          payments: { take: 1 },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.quote.findMany({
        where: { companyId: tenant.companyId, customerId: customer.id },
        include: {
          convertedSale: { select: { id: true, saleNumber: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.onlineOrder.findMany({
        where: { companyId: tenant.companyId, customerId: customer.id },
        include: { _count: { select: { items: true } } },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);

    const confirmedSales = sales.filter((s) => s.status === "CONFIRMED");
    const totalSpent = confirmedSales.reduce((acc, s) => acc + Number(s.total), 0);
    const purchaseCount = confirmedSales.length;
    const averageTicket = purchaseCount > 0 ? Math.round((totalSpent / purchaseCount) * 100) / 100 : 0;
    const lastPurchaseAt = confirmedSales[0]?.createdAt.toISOString() ?? null;

    return NextResponse.json({
      customer: {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        taxId: customer.taxId,
        address: customer.address,
        notes: customer.notes,
        isActive: customer.isActive,
        createdAt: customer.createdAt.toISOString(),
        updatedAt: customer.updatedAt.toISOString(),
      },
      metrics: {
        totalSpent: Math.round(totalSpent * 100) / 100,
        purchaseCount,
        averageTicket,
        lastPurchaseAt,
      },
      history: {
        sales: sales.map((s) => ({
          id: s.id,
          saleNumber: s.saleNumber,
          status: s.status,
          channel: s.channel,
          total: Number(s.total),
          paymentMethod: s.payments[0]?.method ?? "CASH",
          itemCount: s._count.items,
          createdAt: s.createdAt.toISOString(),
        })),
        quotes: quotes.map((q) => ({
          id: q.id,
          quoteNumber: q.quoteNumber,
          status: getEffectiveQuoteStatus(q.status, q.validUntil),
          total: Number(q.total),
          validUntil: q.validUntil.toISOString(),
          itemCount: q._count.items,
          convertedSaleId: q.convertedSaleId,
          convertedSaleNumber: q.convertedSale?.saleNumber ?? null,
          createdAt: q.createdAt.toISOString(),
        })),
        orders: onlineOrders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          status: o.status,
          paymentStatus: o.paymentStatus,
          deliveryType: o.deliveryType,
          total: Number(o.total),
          itemCount: o._count.items,
          createdAt: o.createdAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    console.error("Error al consultar cliente:", error);
    return NextResponse.json({ error: "Error interno al obtener cliente" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "customers.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para editar clientes" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const existing = await prisma.customer.findFirst({
      where: { id, companyId: tenant.companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }

    const body = await req.json();
    const result = updateCustomerSchema.safeParse(body);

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
    const nextEmail =
      data.email !== undefined ? (data.email ? data.email.toLowerCase().trim() : null) : undefined;

    if (nextEmail && nextEmail !== existing.email) {
      const duplicate = await prisma.customer.findUnique({
        where: {
          companyId_email: {
            companyId: tenant.companyId,
            email: nextEmail,
          },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          {
            error: `El correo "${nextEmail}" ya está registrado en esta empresa`,
            fieldErrors: { email: "Ya existe otro cliente con este correo en tu empresa" },
          },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.customer.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(nextEmail !== undefined ? { email: nextEmail } : {}),
        ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
        ...(data.taxId !== undefined ? { taxId: data.taxId || null } : {}),
        ...(data.address !== undefined ? { address: data.address || null } : {}),
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: data.isActive === false ? "CUSTOMER_DEACTIVATED" : "CUSTOMER_UPDATED",
        entity: "Customer",
        entityId: updated.id,
        metadata: { name: updated.name, isActive: updated.isActive },
      },
    });

    return NextResponse.json({
      success: true,
      customer: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        taxId: updated.taxId,
        address: updated.address,
        notes: updated.notes,
        isActive: updated.isActive,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error al actualizar cliente:", error);
    return NextResponse.json({ error: "Error interno al actualizar cliente" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenantContext();
    if (!tenant) {
      return NextResponse.json({ error: "Empresa no encontrada o sesión inválida" }, { status: 404 });
    }

    if (!hasPermission(tenant.role, "customers.manage")) {
      return NextResponse.json(
        { error: "No dispone de permisos para desactivar clientes" },
        { status: 403 }
      );
    }

    const { id } = await params;

    const existing = await prisma.customer.findFirst({
      where: { id, companyId: tenant.companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }

    // CA-08.5: Desactivación lógica preservando historial
    await prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });

    await prisma.auditLog.create({
      data: {
        companyId: tenant.companyId,
        userId: tenant.userId,
        action: "CUSTOMER_DEACTIVATED",
        entity: "Customer",
        entityId: id,
        metadata: { name: existing.name },
      },
    });

    return NextResponse.json({ success: true, id, isActive: false });
  } catch (error) {
    console.error("Error al desactivar cliente:", error);
    return NextResponse.json({ error: "Error interno al desactivar cliente" }, { status: 500 });
  }
}
