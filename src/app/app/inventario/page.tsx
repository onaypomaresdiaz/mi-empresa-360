import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies, hasPermission } from "@/server/tenant";
import { prisma } from "@/server/db";
import { getLowStockCount } from "@/server/inventory";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { InventoryClient } from "./client";

export default async function InventarioPage() {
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

  const [products, movements, lowStockCount] = await Promise.all([
    prisma.product.findMany({
      where: {
        companyId: company.id,
        isActive: true,
        type: "PRODUCT",
        trackStock: true,
      },
      include: {
        category: { select: { id: true, name: true } },
      },
      orderBy: [{ currentStock: "asc" }, { name: "asc" }],
    }),
    prisma.inventoryMovement.findMany({
      where: { companyId: company.id },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        user: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    getLowStockCount(company.id),
  ]);

  const inventoryItems = products.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    categoryName: p.category?.name ?? null,
    price: Number(p.price),
    ...(role !== "SELLER" ? { cost: Number(p.cost) } : {}),
    currentStock: p.currentStock,
    minStock: p.minStock,
    isLowStock: p.currentStock <= p.minStock,
    imageUrl: p.imageUrl,
  }));

  const serializedMovements = movements.map((m) => ({
    id: m.id,
    productId: m.productId,
    productName: m.product.name,
    productSku: m.product.sku,
    type: m.type,
    quantity: m.quantity,
    resultingStock: m.resultingStock,
    ...(role !== "SELLER" ? { unitCost: m.unitCost !== null ? Number(m.unitCost) : null } : {}),
    reason: m.reason,
    referenceType: m.referenceType,
    referenceId: m.referenceId,
    userName: m.user.name,
    createdAt: m.createdAt.toISOString(),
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
          <InventoryClient
            initialItems={inventoryItems}
            initialMovements={serializedMovements}
            initialLowStockCount={lowStockCount}
            canManage={hasPermission(role, "inventory.manage")}
            role={role}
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
