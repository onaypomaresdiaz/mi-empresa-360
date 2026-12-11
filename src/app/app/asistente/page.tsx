import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { getLowStockCount } from "@/server/inventory";
import { getPendingOrdersCount } from "@/server/orders";
import { getUserAISettingsView } from "@/server/ai/settings";
import {
  getSuggestedPromptsForRole,
  listUserConversations,
} from "@/server/ai/harness/service";
import { getToolsForRole } from "@/server/ai/harness/tools";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { AssistantClient } from "./client";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/ingresar");
  }

  const tenant = await getTenantContext();
  if (!tenant) {
    redirect("/app/onboarding");
  }

  const role = tenant.role;
  const company = tenant.company;

  const [companies, lowStockCount, pendingOrdersCount, aiSettings, conversations] =
    await Promise.all([
      getUserCompanies(session.user.id),
      role === "OWNER" || role === "ADMIN" || role === "WAREHOUSE"
        ? getLowStockCount(company.id)
        : Promise.resolve(undefined),
      getPendingOrdersCount(company.id),
      getUserAISettingsView(session.user.id, {
        id: company.id,
        name: company.name,
        aiRealModeAllowed: company.aiRealModeAllowed,
      }),
      listUserConversations(tenant),
    ]);

  const suggestions = getSuggestedPromptsForRole(role);
  const allowedToolCount = getToolsForRole(role).length;
  const canViewAudit = hasPermission(role, "audit.view");

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader
        user={session.user}
        companies={companies}
        activeCompanyId={company.id}
        activeCompanyName={company.name}
        activeCompanySlug={company.slug}
        activeCompanyLogo={company.logoUrl}
      />

      <div className="flex flex-1 min-h-0">
        <SidebarNav
          role={role}
          initialLowStockCount={lowStockCount}
          initialPendingOrdersCount={pendingOrdersCount}
        />

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto w-full">
          <AssistantClient
            company={{
              id: company.id,
              name: company.name,
              currency: company.currency,
              primaryColor: company.primaryColor,
            }}
            userRole={role}
            initialMode={aiSettings.effectiveMode}
            initialModel={aiSettings.model}
            isTestEnv={aiSettings.isTestEnv}
            canViewAudit={canViewAudit}
            allowedToolCount={allowedToolCount}
            suggestions={suggestions}
            initialConversations={conversations.map((c) => ({
              id: c.id,
              title: c.title,
              messageCount: c._count.messages,
              createdAt: c.createdAt.toISOString(),
              updatedAt: c.updatedAt.toISOString(),
            }))}
          />
        </main>
      </div>
    </div>
  );
}
