"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, User as UserIcon, ChevronDown, Sparkles } from "lucide-react";
import { CompanySwitcher } from "./company-switcher";

interface CompanyItem {
  id: string;
  name: string;
  slug: string;
  role: string;
}

interface AppHeaderProps {
  user: {
    id: string;
    name: string;
    email: string;
  };
  companies?: CompanyItem[];
  activeCompanyId?: string;
  activeCompanyName?: string;
  activeCompanySlug?: string;
  activeCompanyLogo?: string | null;
}

export function AppHeader({
  user,
  companies = [],
  activeCompanyId,
  activeCompanyName,
  activeCompanyLogo,
}: AppHeaderProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
      router.push("/ingresar");
    } catch {
      router.push("/ingresar");
    }
  };

  return (
    <header className="h-16 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between sticky top-0 z-40">
      <div className="flex items-center gap-3">
        <Link href="/app/dashboard" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center text-sm shadow-sm">
            360
          </div>
          <span className="font-bold text-slate-900 hidden sm:inline">Mi Empresa 360</span>
        </Link>

        {activeCompanyLogo && (
          <div className="pl-2 border-l border-slate-200 flex items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeCompanyLogo}
              alt="Logo de la empresa"
              data-testid="header-company-logo"
              className="h-8 max-w-[80px] object-contain rounded"
            />
          </div>
        )}

        {companies.length > 0 && activeCompanyId && (
          <div className="pl-3 border-l border-slate-200">
            <CompanySwitcher companies={companies} activeCompanyId={activeCompanyId} />
          </div>
        )}

        {(!companies.length || !activeCompanyId) && activeCompanyName && (
          <div className="pl-3 border-l border-slate-200">
            <span data-testid="header-company-name" className="text-sm font-semibold text-slate-800">
              {activeCompanyName}
            </span>
          </div>
        )}
      </div>

      <div className="relative">
        <button
          onClick={() => setMenuOpen(!menuOpen)}
          data-testid="user-menu"
          className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-slate-100 transition border border-transparent hover:border-slate-200"
        >
          <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-semibold flex items-center justify-center text-sm">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <span className="text-sm font-medium text-slate-700 hidden md:inline">{user.name}</span>
          <ChevronDown className="w-4 h-4 text-slate-400" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-50">
            <div className="px-4 py-2 border-b border-slate-100">
              <p className="text-xs text-slate-500">Sesión iniciada como</p>
              <p className="text-sm font-semibold text-slate-900 truncate">{user.email}</p>
            </div>

            <Link
              href="/app/cuenta/perfil"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 transition"
            >
              <UserIcon className="w-4 h-4 text-slate-400" />
              <span>Mi Perfil</span>
            </Link>

            <Link
              href="/app/cuenta/ia"
              data-testid="user-menu-ai-settings"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 transition"
            >
              <Sparkles className="w-4 h-4 text-indigo-500" />
              <span>Configuración de IA</span>
            </Link>

            <button
              onClick={handleLogout}
              disabled={loggingOut}
              data-testid="logout-btn"
              className="w-full flex items-center gap-2 px-4 py-2 text-sm text-rose-600 hover:bg-rose-50 transition text-left"
            >
              <LogOut className="w-4 h-4" />
              <span>{loggingOut ? "Cerrando sesión..." : "Cerrar sesión"}</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
