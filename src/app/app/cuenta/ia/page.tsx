import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies } from "@/server/tenant";
import { getLowStockCount } from "@/server/inventory";
import { getPendingOrdersCount } from "@/server/orders";
import { getUserAISettingsView } from "@/server/ai/settings";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { AISettingsClient } from "./client";

export const dynamic = "force-dynamic";

export default async function PersonalAISettingsPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/ingresar");
  }

  const [tenant, userCompanies] = await Promise.all([
    getTenantContext(),
    getUserCompanies(session.user.id),
  ]);

  const company = tenant?.company ?? null;
  const role = tenant?.role ?? "OWNER";

  const [lowStockCount, pendingOrdersCount, initialSettings] = await Promise.all([
    company && (role === "OWNER" || role === "ADMIN" || role === "WAREHOUSE")
      ? getLowStockCount(company.id)
      : Promise.resolve(undefined),
    company ? getPendingOrdersCount(company.id) : Promise.resolve(undefined),
    getUserAISettingsView(
      session.user.id,
      company
        ? {
            id: company.id,
            name: company.name,
            aiRealModeAllowed: company.aiRealModeAllowed,
          }
        : null
    ),
  ]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader
        user={session.user}
        companies={userCompanies}
        activeCompanyId={company?.id}
        activeCompanyName={company?.name}
        activeCompanySlug={company?.slug}
        activeCompanyLogo={company?.logoUrl}
      />
      <div className="flex-1 flex min-w-0">
        {company && (
          <SidebarNav
            role={role}
            initialLowStockCount={lowStockCount}
            initialPendingOrdersCount={pendingOrdersCount}
          />
        )}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto w-full">
          <AISettingsClient
            initialSettings={initialSettings}
            company={
              company
                ? {
                    name: company.name,
                    primaryColor: company.primaryColor,
                    canConfigureCompany: role === "OWNER" || role === "ADMIN",
                  }
                : null
            }
          />
        </main>
      </div>
    </div>
  );
}
