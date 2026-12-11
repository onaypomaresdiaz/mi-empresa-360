import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { SaleDetailClient } from "./client";

export default async function VentaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/ingresar");
  }

  const tenant = await getTenantContext();
  if (!tenant) {
    redirect("/app/onboarding");
  }

  const userCompanies = await getUserCompanies(session.user.id);
  const { company, role } = tenant;

  const lowStockCount =
    role === "OWNER" || role === "ADMIN" || role === "WAREHOUSE"
      ? await getLowStockCount(company.id)
      : undefined;

  if (!hasPermission(role, "sales.view")) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <AppHeader
          user={session.user}
          companies={userCompanies}
          activeCompanyId={company.id}
          activeCompanyName={company.name}
          activeCompanySlug={company.slug}
          activeCompanyLogo={company.logoUrl}
        />
        <div className="flex-1 flex min-w-0">
          <SidebarNav role={role} initialLowStockCount={lowStockCount} />
          <main className="flex-1 min-w-0 p-6 sm:p-12 flex items-center justify-center">
            <div
              data-testid="forbidden-page"
              className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-8 text-center shadow-xs"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <h1 className="text-xl font-bold text-slate-900 mb-2">Sin permiso</h1>
              <p className="text-sm text-slate-600 mb-6">
                Su rol actual ({role}) no tiene acceso al detalle de ventas.
              </p>
              <Link
                href="/app/dashboard"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition"
              >
                Volver al Panel Principal
              </Link>
            </div>
          </main>
        </div>
      </div>
    );
  }

  const { id } = await params;

  const sale = await prisma.sale.findFirst({
    where: {
      id,
      companyId: company.id,
      ...(role === "SELLER" ? { userId: session.user.id } : {}),
    },
    include: {
      customer: { select: { id: true, name: true, email: true, phone: true } },
      user: { select: { id: true, name: true } },
      items: true,
      payments: true,
    },
  });

  if (!sale) {
    notFound();
  }

  const firstPayment = sale.payments[0] || null;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader
        user={session.user}
        companies={userCompanies}
        activeCompanyId={company.id}
        activeCompanyName={company.name}
        activeCompanySlug={company.slug}
        activeCompanyLogo={company.logoUrl}
      />
      <div className="flex-1 flex min-w-0">
        <SidebarNav role={role} initialLowStockCount={lowStockCount} />
        <main className="flex-1 min-w-0 p-6 sm:p-8 max-w-5xl mx-auto w-full">
          <SaleDetailClient
            initialSale={{
              id: sale.id,
              saleNumber: sale.saleNumber,
              channel: sale.channel,
              status: sale.status,
              subtotal: Number(sale.subtotal),
              discountTotal: Number(sale.discountTotal),
              taxBaseTotal: Number(sale.taxBaseTotal),
              taxTotal: Number(sale.taxTotal),
              total: Number(sale.total),
              customerId: sale.customerId,
              customerName: sale.customer?.name ?? "Consumidor final",
              customerEmail: sale.customer?.email ?? null,
              customerPhone: sale.customer?.phone ?? null,
              sellerName: sale.user.name,
              voidReason: sale.voidReason,
              voidedAt: sale.voidedAt ? sale.voidedAt.toISOString() : null,
              createdAt: sale.createdAt.toISOString(),
              payment: firstPayment
                ? {
                    method: firstPayment.method,
                    amount: Number(firstPayment.amount),
                    amountReceived:
                      firstPayment.amountReceived !== null
                        ? Number(firstPayment.amountReceived)
                        : null,
                    changeAmount: Number(firstPayment.changeAmount),
                    reference: firstPayment.reference,
                  }
                : null,
              items: sale.items.map((item) => ({
                id: item.id,
                productName: item.productName,
                productSku: item.productSku,
                productType: item.productType,
                quantity: item.quantity,
                unitPrice: Number(item.unitPrice),
                taxRate: item.taxRate,
                discountAmount: Number(item.discountAmount),
                grossTotal: Number(item.grossTotal),
                netTotal: Number(item.netTotal),
                taxBase: Number(item.taxBase),
                taxAmount: Number(item.taxAmount),
              })),
            }}
            canVoid={hasPermission(role, "sales.void")}
            company={{
              name: company.name,
              currency: company.currency,
              primaryColor: company.primaryColor,
            }}
          />
        </main>
      </div>
    </div>
  );
}
