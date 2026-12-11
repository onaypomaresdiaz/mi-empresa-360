import { redirect, notFound } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import { getPendingOrdersCount, serializeOrder } from "@/server/orders";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { OrderDetailClient } from "./client";

export const dynamic = "force-dynamic";

export default async function PedidoDetailPage({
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
  const { id } = await params;

  const [order, pendingOrdersCount, lowStockCount] = await Promise.all([
    prisma.onlineOrder.findFirst({
      where: { id, companyId: company.id },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            slug: true,
            currency: true,
            logoUrl: true,
            primaryColor: true,
            secondaryColor: true,
          },
        },
        customer: { select: { id: true, name: true, email: true, phone: true, source: true } },
        convertedSale: { select: { id: true, saleNumber: true, status: true } },
        items: true,
      },
    }),
    getPendingOrdersCount(company.id),
    role === "OWNER" || role === "ADMIN" || role === "WAREHOUSE"
      ? getLowStockCount(company.id)
      : Promise.resolve(undefined),
  ]);

  if (!order) {
    notFound();
  }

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
        <main className="flex-1 min-w-0 p-6 sm:p-8 max-w-5xl mx-auto w-full">
          <OrderDetailClient
            initialOrder={serializeOrder(order)}
            canManage={hasPermission(role, "orders.manage")}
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
