import crypto from "node:crypto";
import Link from "next/link";
import { prisma } from "@/server/db";
import { getCurrentSession } from "@/server/auth";
import { InvitationAcceptClient } from "./client";
import { Building2, AlertTriangle, LogIn, UserPlus } from "lucide-react";

export default async function InvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash },
    include: {
      company: {
        select: {
          id: true,
          name: true,
          logoUrl: true,
        },
      },
    },
  });

  const session = await getCurrentSession();

  // Caso 1: Invitación inexistente, expirada o revocada
  if (!invitation || invitation.status !== "PENDING" || invitation.expiresAt.getTime() < Date.now()) {
    let errorDetail = "El enlace de invitación no es válido o ha expirado.";
    if (invitation?.status === "ACCEPTED") {
      errorDetail = "Esta invitación ya fue aceptada previamente.";
    } else if (invitation?.status === "REVOKED") {
      errorDetail = "Esta invitación ha sido revocada por el administrador.";
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">Invitación no disponible</h1>
          <p data-testid="invitation-error" className="text-sm text-slate-600 mb-6 leading-relaxed">
            {errorDetail}
          </p>
          <Link
            href="/ingresar"
            className="inline-flex items-center justify-center px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl transition"
          >
            Ir a Iniciar Sesión
          </Link>
        </div>
      </div>
    );
  }

  // Caso 2: El usuario no ha iniciado sesión
  if (!session) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center mx-auto mb-4">
            <Building2 className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-1">Invitación de Equipo</h1>
          <p className="text-sm text-slate-600 mb-6">
            Ha sido invitado a unirse a <strong className="text-slate-900">{invitation.company.name}</strong> con el rol de{" "}
            <span className="font-semibold text-blue-600">{invitation.role}</span>.
          </p>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl mb-6 text-left">
            <p className="text-xs text-slate-500 mb-1">Destinatario asignado:</p>
            <p className="font-mono text-sm font-semibold text-slate-800">{invitation.email}</p>
            <p className="text-xs text-slate-500 mt-2">
              Para aceptar esta invitación, inicie sesión o regístrese con este correo electrónico.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <Link
              href={`/ingresar?callbackUrl=/invitacion/${token}`}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl transition flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              Iniciar Sesión
            </Link>
            <Link
              href={`/registro?email=${encodeURIComponent(invitation.email)}&callbackUrl=/invitacion/${token}`}
              className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-sm rounded-xl transition flex items-center justify-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              Crear Cuenta
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Caso 3: Usuario autenticado pero correo diferente al asignado (CA-05.3)
  const isEmailMatch =
    session.user.email.toLowerCase().trim() === invitation.email.toLowerCase().trim();

  if (!isEmailMatch) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-8 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">Correo no coincide</h1>
          <p data-testid="invitation-error" className="text-sm text-slate-600 mb-6 leading-relaxed">
            Este enlace de invitación está asignado al correo <strong className="text-slate-800">{invitation.email}</strong>, pero actualmente tiene una sesión activa como{" "}
            <strong className="text-slate-800">{session.user.email}</strong>.
          </p>
          <div className="space-y-3">
            <Link
              href="/app/dashboard"
              className="block w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-sm rounded-xl transition"
            >
              Continuar como {session.user.name}
            </Link>
            <Link
              href="/api/auth/signout"
              className="block text-xs font-semibold text-rose-600 hover:underline"
            >
              Cerrar sesión actual
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Caso 4: Usuario autenticado con el correo correcto -> Aceptar invitación
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 shadow-xs">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center mx-auto mb-4">
            <Building2 className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Unirse a {invitation.company.name}</h1>
          <p className="text-sm text-slate-600 mt-1">
            Confirme la aceptación para acceder inmediatamente al panel de la empresa.
          </p>
        </div>

        <InvitationAcceptClient
          token={token}
          companyName={invitation.company.name}
          role={invitation.role}
          userEmail={session.user.email}
        />
      </div>
    </div>
  );
}
