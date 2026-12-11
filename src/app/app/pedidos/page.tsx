import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import { getPendingOrdersCount } from "@/server/orders";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { OrdersListClient } from "./client";

export const dynamic = "force-dynamic";

export default async function PedidosPage() {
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

  const [total, orders, pendingOrdersCount, lowStockCount] = await Promise.all([
    prisma.onlineOrder.count({ where: { companyId: company.id } }),
    prisma.onlineOrder.findMany({
      where: { companyId: company.id },
      include: {
        convertedSale: { select: { id: true, saleNumber: true } },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    getPendingOrdersCount(company.id),
    role === "OWNER" || role === "ADMIN" || role === "WAREHOUSE"
      ? getLowStockCount(company.id)
      : Promise.resolve(undefined),
  ]);

  const serialized = orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    trackingToken: o.trackingToken,
    status: o.status,
    deliveryType: o.deliveryType,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    paymentMode: o.paymentMode,
    paymentStatus: o.paymentStatus,
    total: Number(o.total),
    itemCount: o._count.items,
    convertedSaleId: o.convertedSaleId,
    convertedSaleNumber: o.convertedSale?.saleNumber ?? null,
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
        <SidebarNav
          role={role}
          initialLowStockCount={lowStockCount}
          initialPendingOrdersCount={pendingOrdersCount}
        />
        <main className="flex-1 min-w-0 p-6 sm:p-8 max-w-7xl mx-auto w-full">
          <OrdersListClient
            initialOrders={serialized}
            initialTotal={total}
            canManage={hasPermission(role, "orders.manage")}
            role={role}
            company={{
              name: company.name,
              slug: company.slug,
              currency: company.currency,
              primaryColor: company.primaryColor,
            }}
          />
        </main>
      </div>
    </div>
  );
}
