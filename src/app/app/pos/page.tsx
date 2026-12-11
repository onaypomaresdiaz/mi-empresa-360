import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { PosClient } from "./client";

export default async function PosPage() {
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

  // CA-09.8: Almacén (WAREHOUSE) no tiene permiso para operar el Punto de Venta
  if (!hasPermission(role, "sales.create")) {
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
                Su rol actual (<span className="font-semibold text-slate-800">{role}</span>) no tiene autorización para operar el Punto de Venta.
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

  const [products, categories, customers] = await Promise.all([
    prisma.product.findMany({
      where: { companyId: company.id, isActive: true },
      include: { category: { select: { id: true, name: true } } },
      orderBy: [{ name: "asc" }],
    }),
    prisma.productCategory.findMany({
      where: { companyId: company.id, isActive: true },
      orderBy: { name: "asc" },
    }),
    prisma.customer.findMany({
      where: { companyId: company.id, isActive: true },
      orderBy: { name: "asc" },
      take: 200,
    }),
  ]);

  const posProducts = products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    type: p.type,
    categoryId: p.categoryId,
    categoryName: p.category?.name ?? null,
    price: Number(p.price),
    taxRate: Number(p.taxRate),
    trackStock: p.type === "SERVICE" ? false : p.trackStock,
    currentStock: p.type === "SERVICE" ? 0 : p.currentStock,
    imageUrl: p.imageUrl,
  }));

  const posCategories = categories.map((c) => ({
    id: c.id,
    name: c.name,
  }));

  const posCustomers = customers.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
  }));

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col overflow-x-hidden">
      <AppHeader
        user={session.user}
        companies={userCompanies}
        activeCompanyId={company.id}
        activeCompanyName={company.name}
        activeCompanySlug={company.slug}
        activeCompanyLogo={company.logoUrl}
      />
      <div className="flex-1 flex min-w-0">
        {/* En tablets (< xl), el sidebar se oculta para brindar máxima ergonomía táctil sin desbordamiento horizontal */}
        <div className="hidden xl:flex shrink-0">
          <SidebarNav role={role} initialLowStockCount={lowStockCount} />
        </div>
        <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-6 max-w-[1600px] mx-auto w-full">
          <PosClient
            products={posProducts}
            categories={posCategories}
            initialCustomers={posCustomers}
            role={role}
            canOverrideDiscount={hasPermission(role, "sales.discount_override")}
            company={{
              id: company.id,
              name: company.name,
              currency: company.currency,
              primaryColor: company.primaryColor,
              maxSellerDiscount: company.maxSellerDiscount,
            }}
          />
        </main>
      </div>
    </div>
  );
}
