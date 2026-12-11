import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies } from "@/server/tenant";
import { getLowStockCount } from "@/server/inventory";
import { getAppBaseUrl } from "@/server/public-catalog";
import { CompanySettingsClient } from "./client";
import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";

export const dynamic = "force-dynamic";

export default async function EmpresaConfigPage() {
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
  const appUrl = getAppBaseUrl();

  // CA-04.5: Restricción para roles SELLER o WAREHOUSE
  if (role === "SELLER" || role === "WAREHOUSE") {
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
        <div className="flex-1 flex">
          <SidebarNav role={role} />
          <main className="flex-1 p-6 sm:p-12 flex items-center justify-center">
            <div
              data-testid="forbidden-page"
              className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-8 text-center shadow-xs"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <h1 className="text-xl font-bold text-slate-900 mb-2">Acceso Restringido</h1>
              <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                Su rol actual (<span className="font-semibold text-slate-800">{role}</span>) no cuenta con permisos para consultar o modificar la configuración empresarial.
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
        <main className="flex-1 min-w-0 p-6 sm:p-8 max-w-5xl mx-auto w-full">
          <CompanySettingsClient company={company} role={role} appUrl={appUrl} />
        </main>
      </div>
    </div>
  );
}
