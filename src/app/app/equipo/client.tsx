"use client";

import { useState } from "react";
import {
  Users,
  UserPlus,
  Mail,
  Shield,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  X,
  Trash2,
  UserCheck,
  UserX,
  Loader2,
} from "lucide-react";

interface Member {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE";
  status: "ACTIVE" | "INACTIVE";
  jobTitle?: string | null;
  createdAt: string;
}

interface Invitation {
  id: string;
  email: string;
  role: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE";
  status: string;
  expiresAt: string;
  createdAt: string;
  invitedBy: string;
}

interface TeamClientProps {
  initialMembers: Member[];
  initialInvitations: Invitation[];
  currentRole: string;
  currentUserId: string;
}

export function TeamClient({
  initialMembers,
  initialInvitations,
  currentRole,
  currentUserId,
}: TeamClientProps) {
  const [members, setMembers] = useState<Member[]>(initialMembers);
  const [invitations, setInvitations] = useState<Invitation[]>(initialInvitations);

  // Estados del modal de invitación
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"ADMIN" | "SELLER" | "WAREHOUSE">("SELLER");
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // Estados de carga y feedback
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const showSuccess = (msg: string) => {
    setSuccessMessage(msg);
    setErrorMessage(null);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  const showError = (msg: string) => {
    setErrorMessage(msg);
    setSuccessMessage(null);
  };

  // Enviar invitación
  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingAction("invite");
    setErrorMessage(null);

    try {
      const res = await fetch("/api/v1/team/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "No se pudo crear la invitación");
      }

      const link = data.inviteUrl || data.invitation?.invitationLink || data.invitation?.inviteUrl;
      setGeneratedLink(link);
      showSuccess(`Invitación generada exitosamente para ${inviteEmail}`);

      // Actualizar listado local de invitaciones
      setInvitations((prev) => [
        {
          id: data.invitation.id,
          email: data.invitation.email,
          role: data.invitation.role,
          status: data.invitation.status || "PENDING",
          expiresAt: data.invitation.expiresAt,
          createdAt: new Date().toISOString(),
          invitedBy: "Usted",
        },
        ...prev.filter((inv) => inv.email.toLowerCase() !== inviteEmail.toLowerCase()),
      ]);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Error al procesar la invitación");
    } finally {
      setLoadingAction(null);
    }
  };

  // Copiar enlace al portapapeles
  const handleCopyLink = async () => {
    if (!generatedLink) return;
    try {
      await navigator.clipboard.writeText(generatedLink);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 3000);
    } catch {
      showError("No se pudo copiar automáticamente. Copie el texto manualmente.");
    }
  };

  // Revocar invitación
  const handleRevokeInvitation = async (id: string) => {
    setLoadingAction(`revoke-${id}`);
    try {
      const res = await fetch(`/api/v1/team/invitations/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al revocar");

      setInvitations((prev) => prev.filter((i) => i.id !== id));
      showSuccess("Invitación revocada exitosamente");
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Error al revocar la invitación");
    } finally {
      setLoadingAction(null);
    }
  };

  // Modificar rol de miembro
  const handleRoleChange = async (memberId: string, newRole: "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE") => {
    setLoadingAction(`role-${memberId}`);
    try {
      const res = await fetch(`/api/v1/team/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al cambiar rol");

      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, role: newRole } : m))
      );
      showSuccess("Rol actualizado exitosamente");
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Error al actualizar rol");
    } finally {
      setLoadingAction(null);
    }
  };

  // Activar o desactivar miembro
  const handleToggleStatus = async (memberId: string, currentStatus: "ACTIVE" | "INACTIVE") => {
    const nextStatus = currentStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    setLoadingAction(`status-${memberId}`);
    try {
      const res = await fetch(`/api/v1/team/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al cambiar estado");

      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, status: nextStatus } : m))
      );
      showSuccess(nextStatus === "ACTIVE" ? "Miembro reactivado exitosamente" : "Miembro desactivado exitosamente");
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Error al actualizar estado");
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Notificaciones Toast */}
      {successMessage && (
        <div
          data-testid="toast-success"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl font-medium text-sm animate-fade-in"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          data-testid="toast-error"
          className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm font-medium"
        >
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span className="flex-1">{errorMessage}</span>
          <button onClick={() => setErrorMessage(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Users className="w-7 h-7 text-blue-600" />
            Gestión del Equipo
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Administre los colaboradores, asigne roles de acceso y gestione las invitaciones de su empresa.
          </p>
        </div>
        <button
          type="button"
          data-testid="team-invite-btn"
          onClick={() => {
            setIsInviteModalOpen(true);
            setGeneratedLink(null);
            setInviteEmail("");
            setErrorMessage(null);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 shadow-xs transition"
        >
          <UserPlus className="w-4 h-4" />
          Invitar Colaborador
        </button>
      </div>

      {/* Modal de Invitación */}
      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Mail className="w-5 h-5 text-blue-600" />
                Invitar nuevo miembro
              </h2>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!generatedLink ? (
              <form onSubmit={handleSendInvite} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Correo electrónico del colaborador
                  </label>
                  <input
                    type="email"
                    required
                    data-testid="invite-email-input"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="ejemplo@empresa.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    El usuario deberá iniciar sesión o registrarse con este mismo correo para unirse.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Rol asignado
                  </label>
                  <select
                    data-testid="invite-role-select"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as "ADMIN" | "SELLER" | "WAREHOUSE")}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="SELLER">Vendedor (Ventas, Clientes, Cotizaciones)</option>
                    <option value="WAREHOUSE">Almacén (Inventario, Productos, Pedidos)</option>
                    <option value="ADMIN">Administrador (Gestión operativa completa)</option>
                  </select>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setIsInviteModalOpen(false)}
                    className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    data-testid="invite-submit-btn"
                    disabled={loadingAction === "invite"}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition"
                  >
                    {loadingAction === "invite" && <Loader2 className="w-4 h-4 animate-spin" />}
                    Generar Invitación
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-5">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wider mb-1">
                    Enlace de invitación generado
                  </p>
                  <p className="text-xs text-emerald-700 leading-relaxed mb-3">
                    Comparta este enlace de un solo uso con el colaborador. Expira automáticamente en 7 días.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      data-testid="invite-link-value"
                      value={generatedLink}
                      className="flex-1 px-3 py-2 bg-white border border-emerald-300 rounded-lg text-xs font-mono text-slate-800 select-all"
                    />
                    <button
                      type="button"
                      data-testid="invite-copy-btn"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 transition"
                    >
                      {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      {isCopied ? "Copiado" : "Copiar"}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setIsInviteModalOpen(false)}
                    className="px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-xl hover:bg-slate-800 transition"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tabla de Miembros Actuales */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Miembros del Equipo</h2>
            <p className="text-xs text-slate-500 mt-0.5">Colaboradores con acceso activo o inactivo en esta empresa</p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-full">
            {members.length} {members.length === 1 ? "miembro" : "miembros"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table data-testid="team-members-table" className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Correo</th>
                <th className="py-3 px-4">Rol Asignado</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((member) => {
                const isTargetOwner = member.role === "OWNER";
                const isSelf = member.userId === currentUserId;
                const canModify =
                  currentRole === "OWNER" ||
                  (currentRole === "ADMIN" && !isTargetOwner);

                return (
                  <tr
                    key={member.id}
                    data-testid={`team-member-row-${member.email}`}
                    className={`hover:bg-slate-50/70 transition ${
                      member.status === "INACTIVE" ? "opacity-60 bg-slate-50/40" : ""
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 flex items-center gap-2">
                        {member.name}
                        {isSelf && (
                          <span className="text-[10px] bg-blue-100 text-blue-700 font-bold px-2 py-0.5 rounded-full">
                            Tú
                          </span>
                        )}
                      </div>
                      {member.jobTitle && <p className="text-xs text-slate-500">{member.jobTitle}</p>}
                    </td>
                    <td className="py-3 px-4 text-slate-600 font-mono text-xs">{member.email}</td>
                    <td className="py-3 px-4">
                      {canModify && !isTargetOwner ? (
                        <select
                          data-testid={`member-role-select-${member.id}`}
                          value={member.role}
                          onChange={(e) =>
                            handleRoleChange(
                              member.id,
                              e.target.value as "OWNER" | "ADMIN" | "SELLER" | "WAREHOUSE"
                            )
                          }
                          disabled={loadingAction === `role-${member.id}`}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          {currentRole === "OWNER" && <option value="OWNER">Propietario</option>}
                          <option value="ADMIN">Administrador</option>
                          <option value="SELLER">Vendedor</option>
                          <option value="WAREHOUSE">Almacén</option>
                        </select>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            member.role === "OWNER"
                              ? "bg-purple-100 text-purple-700"
                              : member.role === "ADMIN"
                              ? "bg-blue-100 text-blue-700"
                              : member.role === "SELLER"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          <Shield className="w-3 h-3" />
                          {member.role === "OWNER"
                            ? "Propietario"
                            : member.role === "ADMIN"
                            ? "Administrador"
                            : member.role === "SELLER"
                            ? "Vendedor"
                            : "Almacén"}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          member.status === "ACTIVE"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {member.status === "ACTIVE" ? "Activo" : "Inactivo"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canModify && !isTargetOwner && (
                        <button
                          type="button"
                          data-testid={`member-deactivate-btn-${member.id}`}
                          onClick={() => handleToggleStatus(member.id, member.status)}
                          disabled={loadingAction === `status-${member.id}`}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                            member.status === "ACTIVE"
                              ? "text-rose-600 hover:bg-rose-50 border border-rose-200"
                              : "text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
                          }`}
                        >
                          {member.status === "ACTIVE" ? (
                            <>
                              <UserX className="w-3.5 h-3.5" />
                              Desactivar
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              Reactivar
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tabla de Invitaciones Pendientes */}
      {invitations.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Invitaciones Pendientes</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enlaces generados a la espera de aceptación por el colaborador
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-amber-100 text-amber-800 rounded-full">
              {invitations.length} pendiente(s)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table data-testid="invitations-pending-table" className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Correo Invitado</th>
                  <th className="py-3 px-4">Rol Propuesto</th>
                  <th className="py-3 px-4">Enviada Por</th>
                  <th className="py-3 px-4">Expira</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invitations.map((inv) => (
                  <tr
                    key={inv.id}
                    data-testid={`invitation-row-${inv.email}`}
                    className="hover:bg-slate-50/70 transition"
                  >
                    <td className="py-3 px-4 font-mono text-xs text-slate-900 font-semibold">{inv.email}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                        {inv.role}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{inv.invitedBy}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {new Date(inv.expiresAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        data-testid={`invitation-revoke-btn-${inv.id}`}
                        onClick={() => handleRevokeInvitation(inv.id)}
                        disabled={loadingAction === `revoke-${inv.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Revocar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
