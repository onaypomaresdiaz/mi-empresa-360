import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies } from "@/server/tenant";
import { getLowStockCount } from "@/server/inventory";
import { getDashboardMetrics } from "@/server/dashboard";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { DashboardClient } from "./client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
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

  const [initialData, lowStockCount] = await Promise.all([
    getDashboardMetrics({
      companyId: company.id,
      userId: session.user.id,
      role,
      period: "30d",
    }),
    role === "OWNER" || role === "ADMIN" || role === "WAREHOUSE"
      ? getLowStockCount(company.id)
      : Promise.resolve(undefined),
  ]);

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
          initialPendingOrdersCount={initialData.kpis.pendingOrdersCount}
        />

        <main className="flex-1 min-w-0 p-6 sm:p-8 max-w-7xl mx-auto w-full">
          <DashboardClient
            initialData={initialData}
            company={{
              id: company.id,
              name: company.name,
              slug: company.slug,
              currency: company.currency,
              timezone: company.timezone,
              primaryColor: company.primaryColor,
              secondaryColor: company.secondaryColor,
            }}
          />
        </main>
      </div>
    </div>
  );
}
