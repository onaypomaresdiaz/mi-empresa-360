"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, AlertCircle, Loader2, ArrowRight } from "lucide-react";

interface InvitationAcceptProps {
  token: string;
  companyName: string;
  role: string;
  userEmail: string;
}

export function InvitationAcceptClient({
  token,
  companyName,
  role,
  userEmail,
}: InvitationAcceptProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAccept = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/v1/invitations/${token}/accept`, {
        method: "POST",
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Error al aceptar la invitación");
      }

      // Redirigir directamente al panel empresarial
      router.push("/app/dashboard");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error inesperado");
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div
          data-testid="invitation-error"
          className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-3 text-rose-800 text-sm font-medium"
        >
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-slate-500">Empresa:</span>
          <span className="font-semibold text-slate-800">{companyName}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Rol asignado:</span>
          <span className="font-semibold text-blue-600">{role}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Cuenta activa:</span>
          <span className="font-mono text-xs text-slate-700">{userEmail}</span>
        </div>
      </div>

      <button
        type="button"
        data-testid="invitation-accept-btn"
        onClick={handleAccept}
        disabled={loading}
        className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition flex items-center justify-center gap-2 shadow-xs disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <>
            <CheckCircle className="w-5 h-5" />
            Aceptar Invitación y Unirme
            <ArrowRight className="w-4 h-4 ml-1" />
          </>
        )}
      </button>
    </div>
  );
}
