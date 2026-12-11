import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import { getEffectiveQuoteStatus } from "@/server/quotes";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { CustomerDetailClient } from "./client";

export default async function ClienteDetailPage({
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

  if (!hasPermission(role, "customers.manage")) {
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
                Su rol actual ({role}) no tiene acceso a las fichas de clientes.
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

  const customer = await prisma.customer.findFirst({
    where: { id, companyId: company.id },
  });

  if (!customer) {
    notFound();
  }

  const [sales, quotes, onlineOrders] = await Promise.all([
    prisma.sale.findMany({
      where: { companyId: company.id, customerId: customer.id },
      include: {
        payments: { take: 1 },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.quote.findMany({
      where: { companyId: company.id, customerId: customer.id },
      include: {
        convertedSale: { select: { id: true, saleNumber: true } },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.onlineOrder.findMany({
      where: { companyId: company.id, customerId: customer.id },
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

  const serializedSales = sales.map((s) => ({
    id: s.id,
    saleNumber: s.saleNumber,
    status: s.status,
    channel: s.channel,
    total: Number(s.total),
    paymentMethod: s.payments[0]?.method ?? "CASH",
    itemCount: s._count.items,
    createdAt: s.createdAt.toISOString(),
  }));

  const serializedQuotes = quotes.map((q) => ({
    id: q.id,
    quoteNumber: q.quoteNumber,
    status: getEffectiveQuoteStatus(q.status, q.validUntil),
    total: Number(q.total),
    validUntil: q.validUntil.toISOString(),
    itemCount: q._count.items,
    convertedSaleId: q.convertedSaleId,
    convertedSaleNumber: q.convertedSale?.saleNumber ?? null,
    createdAt: q.createdAt.toISOString(),
  }));

  const serializedOrders = onlineOrders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    paymentStatus: o.paymentStatus,
    deliveryType: o.deliveryType,
    total: Number(o.total),
    createdAt: o.createdAt.toISOString(),
  }));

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
        <main className="flex-1 min-w-0 p-6 sm:p-8 max-w-7xl mx-auto w-full">
          <CustomerDetailClient
            initialCustomer={{
              id: customer.id,
              name: customer.name,
              email: customer.email,
              phone: customer.phone,
              taxId: customer.taxId,
              address: customer.address,
              notes: customer.notes,
              isActive: customer.isActive,
              createdAt: customer.createdAt.toISOString(),
            }}
            metrics={{
              totalSpent: Math.round(totalSpent * 100) / 100,
              purchaseCount,
              averageTicket,
              lastPurchaseAt,
            }}
            salesHistory={serializedSales}
            quotesHistory={serializedQuotes}
            ordersHistory={serializedOrders}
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
