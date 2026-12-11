import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { FinancialTransactionType, Prisma } from "@prisma/client";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import {
  computeOperatingResults,
  ensureDefaultFinancialCategories,
  resolvePeriodRange,
} from "@/server/finance";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { FinanceClient } from "./client";

export default async function FinanzasPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; type?: string; categoryId?: string }>;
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

  // CA-13.6: Finanzas restringido a Propietario y Administrador
  if (!hasPermission(role, "finance.view")) {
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
                Su rol actual (<span className="font-semibold text-slate-800">{role}</span>) no cuenta con autorización para acceder al módulo de gestión financiera.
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

  const sp = await searchParams;
  const initialPeriod = sp.period || "30d";
  const initialType = sp.type === "INCOME" || sp.type === "EXPENSE" ? sp.type : "ALL";
  const initialCategoryId = sp.categoryId || "ALL";

  const categories = await ensureDefaultFinancialCategories(company.id);
  const range = resolvePeriodRange(initialPeriod);

  const where: Prisma.FinancialTransactionWhereInput = {
    companyId: company.id,
  };
  if (range.start || range.end) {
    where.occurredAt = {
      ...(range.start ? { gte: range.start } : {}),
      ...(range.end ? { lte: range.end } : {}),
    };
  }
  if (initialType === "INCOME" || initialType === "EXPENSE") {
    where.type = initialType as FinancialTransactionType;
  }
  if (initialCategoryId !== "ALL") {
    where.categoryId = initialCategoryId;
  }

  const [total, transactions, results] = await Promise.all([
    prisma.financialTransaction.count({ where }),
    prisma.financialTransaction.findMany({
      where,
      include: {
        category: { select: { id: true, name: true, nature: true, type: true } },
        user: { select: { id: true, name: true } },
        sale: { select: { id: true, saleNumber: true, status: true } },
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: 25,
    }),
    computeOperatingResults(company.id, range),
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
        <SidebarNav role={role} initialLowStockCount={lowStockCount} />
        <main className="flex-1 min-w-0 p-6 sm:p-8 max-w-7xl mx-auto w-full">
          <FinanceClient
            initialTransactions={transactions.map((tx) => ({
              id: tx.id,
              type: tx.type,
              origin: tx.origin,
              isManual: tx.origin === "MANUAL",
              amount: Number(tx.amount),
              description: tx.description,
              occurredAt: tx.occurredAt.toISOString(),
              createdAt: tx.createdAt.toISOString(),
              categoryId: tx.categoryId,
              categoryName: tx.category.name,
              categoryNature: tx.category.nature,
              userName: tx.user.name,
              saleId: tx.saleId,
              saleNumber: tx.sale?.saleNumber ?? null,
              saleStatus: tx.sale?.status ?? null,
            }))}
            initialTotal={total}
            initialResults={results}
            initialCategories={categories.map((c) => ({
              id: c.id,
              name: c.name,
              type: c.type as "INCOME" | "EXPENSE",
              nature: c.nature as "OPERATING" | "INVENTORY_PURCHASE" | "OTHER",
              isSystem: c.isSystem,
            }))}
            initialFilters={{
              period: range.period,
              type: initialType,
              categoryId: initialCategoryId,
            }}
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
