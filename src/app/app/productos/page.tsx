import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies } from "@/server/tenant";
import { prisma } from "@/server/db";
import { serializeProductForRole } from "@/server/catalog";
import { getLowStockCount } from "@/server/inventory";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { ProductsClient } from "./client";

export default async function ProductosPage() {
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

  const [categories, totalProducts, products, lowStockCount] = await Promise.all([
    prisma.productCategory.findMany({
      where: { companyId: company.id, isActive: true },
      include: {
        _count: { select: { products: { where: { isActive: true } } } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.product.count({
      where: { companyId: company.id, isActive: true },
    }),
    prisma.product.findMany({
      where: { companyId: company.id, isActive: true },
      include: {
        category: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    getLowStockCount(company.id),
  ]);

  const serializedProducts = products.map((p) => serializeProductForRole(p, role));
  const serializedCategories = categories.map((c) => ({
    id: c.id,
    name: c.name,
    isActive: c.isActive,
    productCount: c._count.products,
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
          <ProductsClient
            initialProducts={serializedProducts}
            initialTotal={totalProducts}
            initialCategories={serializedCategories}
            role={role}
            company={{
              id: company.id,
              name: company.name,
              currency: company.currency,
              taxRate: company.taxRate,
              primaryColor: company.primaryColor,
              secondaryColor: company.secondaryColor,
            }}
          />
        </main>
      </div>
    </div>
  );
}
