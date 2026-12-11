import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext, getUserCompanies } from "@/server/tenant";
import { prisma } from "@/server/db";
import { AppHeader } from "@/components/app-header";
import { SidebarNav } from "@/components/sidebar-nav";
import { TeamClient } from "./client";

export default async function EquipoPage() {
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

  // CA-05.4 / CA-05.6: Restricción para SELLER y WAREHOUSE
  if (role !== "OWNER" && role !== "ADMIN") {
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
                Su rol actual (<span className="font-semibold text-slate-800">{role}</span>) no cuenta con permisos para gestionar miembros ni invitaciones del equipo.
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

  // Cargar miembros actuales
  const members = await prisma.membership.findMany({
    where: { companyId: company.id },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  // Cargar invitaciones pendientes
  const pendingInvitations = await prisma.invitation.findMany({
    where: {
      companyId: company.id,
      status: "PENDING",
      expiresAt: { gt: new Date() },
    },
    include: {
      invitedBy: {
        select: {
          name: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const formattedMembers = members.map((m) => ({
    id: m.id,
    userId: m.userId,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
    status: m.status,
    jobTitle: m.jobTitle,
    createdAt: m.createdAt.toISOString(),
  }));

  const formattedInvitations = pendingInvitations.map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role,
    status: i.status,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
    invitedBy: i.invitedBy.name,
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
      <div className="flex-1 flex">
        <SidebarNav role={role} />
        <main className="flex-1 p-6 sm:p-10 max-w-7xl mx-auto w-full">
          <TeamClient
            initialMembers={formattedMembers}
            initialInvitations={formattedInvitations}
            currentRole={role}
            currentUserId={session.user.id}
          />
        </main>
      </div>
    </div>
  );
}
