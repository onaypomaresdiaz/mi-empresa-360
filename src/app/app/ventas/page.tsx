import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { SalesHistoryClient } from "./client";

export default async function VentasPage() {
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
              <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                Su rol actual (<span className="font-semibold text-slate-800">{role}</span>) no cuenta con autorización para consultar el historial de ventas.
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

  const where = {
    companyId: company.id,
    ...(role === "SELLER" ? { userId: session.user.id } : {}),
  };

  const [total, sales, memberships] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      include: {
        customer: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        payments: { take: 1 },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    role === "SELLER"
      ? Promise.resolve([])
      : prisma.membership.findMany({
          where: { companyId: company.id },
          include: { user: { select: { id: true, name: true, email: true } } },
          orderBy: { createdAt: "asc" },
        }),
  ]);

  const sellers =
    role === "SELLER"
      ? [{ id: session.user.id, name: session.user.name }]
      : memberships.map((m) => ({
          id: m.user.id,
          name: m.user.name,
        }));

  const serializedSales = sales.map((s) => ({
    id: s.id,
    saleNumber: s.saleNumber,
    channel: s.channel,
    status: s.status,
    total: Number(s.total),
    subtotal: Number(s.subtotal),
    discountTotal: Number(s.discountTotal),
    taxTotal: Number(s.taxTotal),
    customerId: s.customerId,
    customerName: s.customer?.name ?? "Consumidor final",
    sellerId: s.userId,
    sellerName: s.user.name,
    paymentMethod: s.payments[0]?.method ?? "CASH",
    itemCount: s._count.items,
    voidReason: s.voidReason,
    voidedAt: s.voidedAt ? s.voidedAt.toISOString() : null,
    createdAt: s.createdAt.toISOString(),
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
          <SalesHistoryClient
            initialSales={serializedSales}
            initialTotal={total}
            sellers={sellers}
            role={role}
            canVoid={hasPermission(role, "sales.void")}
            company={{
              id: company.id,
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
