import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { getLowStockCount } from "@/server/inventory";
import { getPendingOrdersCount } from "@/server/orders";
import { prisma } from "@/server/db";
import { redactString } from "@/server/logger";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { AIAuditClient } from "./client";

export const dynamic = "force-dynamic";

export default async function AIAuditPage() {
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
  const canViewAudit = hasPermission(role, "audit.view");

  const [companies, lowStockCount, pendingOrdersCount] = await Promise.all([
    getUserCompanies(session.user.id),
    role === "OWNER" || role === "ADMIN" || role === "WAREHOUSE"
      ? getLowStockCount(company.id)
      : Promise.resolve(undefined),
    getPendingOrdersCount(company.id),
  ]);

  if (!canViewAudit) {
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
          <main className="flex-1 p-6 max-w-3xl mx-auto flex items-center justify-center">
            <div
              data-testid="ai-audit-forbidden"
              className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3 shadow-xs"
            >
              <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
              <h1 className="text-lg font-extrabold text-slate-900">Acceso restringido</h1>
              <p className="text-sm text-slate-600">
                La vista de auditoría de actividad de IA está disponible únicamente para
                Propietarios y Administradores de la empresa.
              </p>
              <Link
                href="/app/asistente"
                className="inline-block px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white"
              >
                Volver al Asistente IA
              </Link>
            </div>
          </main>
        </div>
      </div>
    );
  }

  const [logs, totalCount, aggregate] = await Promise.all([
    prisma.aIInteractionLog.findMany({
      where: { companyId: company.id },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.aIInteractionLog.count({ where: { companyId: company.id } }),
    prisma.aIInteractionLog.aggregate({
      where: { companyId: company.id },
      _avg: { latencyMs: true },
      _sum: { totalTokens: true },
    }),
  ]);

  const initialItems = logs.map((l) => ({
    traceId: l.traceId,
    userName: l.user?.name || "Usuario",
    userRole: l.userRole,
    mode: l.mode,
    provider: l.provider,
    model: l.model,
    toolsUsed: Array.isArray(l.toolsUsed)
      ? (l.toolsUsed as Array<{ name: string; durationMs?: number; rowCount?: number }>)
      : [],
    toolCallCount: l.toolCallCount,
    promptTokens: l.promptTokens,
    completionTokens: l.completionTokens,
    totalTokens: l.totalTokens,
    latencyMs: l.latencyMs,
    status: l.status,
    errorCode: l.errorCode,
    errorMessage: l.errorMessage ? redactString(l.errorMessage) : null,
    createdAt: l.createdAt.toISOString(),
  }));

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
          <AIAuditClient
            company={{ name: company.name, primaryColor: company.primaryColor }}
            initialSummary={{
              totalInteractions: totalCount,
              avgLatencyMs: Math.round(aggregate._avg.latencyMs ?? 0),
              totalTokens: aggregate._sum.totalTokens ?? 0,
            }}
            initialItems={initialItems}
          />
        </main>
      </div>
    </div>
  );
}
