import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import { getEffectiveQuoteStatus } from "@/server/quotes";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { QuotesClient } from "./client";

export default async function CotizacionesPage() {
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

  if (!hasPermission(role, "quotes.manage")) {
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
              <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                Su rol actual (<span className="font-semibold text-slate-800">{role}</span>) no cuenta con autorización para gestionar cotizaciones.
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

  const [total, quotes, customers, products] = await Promise.all([
    prisma.quote.count({ where: { companyId: company.id } }),
    prisma.quote.findMany({
      where: { companyId: company.id },
      include: {
        customer: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        convertedSale: { select: { id: true, saleNumber: true } },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.customer.findMany({
      where: { companyId: company.id, isActive: true },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
      take: 200,
    }),
    prisma.product.findMany({
      where: { companyId: company.id, isActive: true },
      select: {
        id: true,
        name: true,
        sku: true,
        type: true,
        price: true,
        taxRate: true,
        trackStock: true,
        currentStock: true,
      },
      orderBy: { name: "asc" },
      take: 200,
    }),
  ]);

  const serializedQuotes = quotes.map((qt) => {
    const effectiveStatus = getEffectiveQuoteStatus(qt.status, qt.validUntil);
    return {
      id: qt.id,
      quoteNumber: qt.quoteNumber,
      status: effectiveStatus,
      validUntil: qt.validUntil.toISOString(),
      total: Number(qt.total),
      customerId: qt.customerId,
      customerName: qt.customer.name,
      sellerName: qt.user.name,
      itemCount: qt._count.items,
      convertedSaleId: qt.convertedSaleId,
      convertedSaleNumber: qt.convertedSale?.saleNumber ?? null,
      createdAt: qt.createdAt.toISOString(),
    };
  });

  const serializedProducts = products.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    type: p.type,
    price: Number(p.price),
    taxRate: Number(p.taxRate),
    trackStock: p.trackStock,
    currentStock: p.currentStock,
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
          <QuotesClient
            initialQuotes={serializedQuotes}
            initialTotal={total}
            customers={customers}
            products={serializedProducts}
            role={role}
            company={{
              id: company.id,
              name: company.name,
              currency: company.currency,
              primaryColor: company.primaryColor,
              quoteValidityDays: company.quoteValidityDays,
              maxSellerDiscount: company.maxSellerDiscount,
            }}
          />
        </main>
      </div>
    </div>
  );
}
