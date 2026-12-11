"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronDown, Plus } from "lucide-react";
import Link from "next/link";

interface CompanyItem {
  id: string;
  name: string;
  slug: string;
  role: string;
}

interface CompanySwitcherProps {
  companies: CompanyItem[];
  activeCompanyId: string;
}

export function CompanySwitcher({ companies, activeCompanyId }: CompanySwitcherProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);

  const activeCompany = companies.find((c) => c.id === activeCompanyId) || companies[0];

  const handleSelect = async (companyId: string) => {
    if (companyId === activeCompanyId || switching) return;
    setSwitching(true);
    try {
      const res = await fetch("/api/v1/companies/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId }),
      });
      if (res.ok) {
        setOpen(false);
        router.refresh();
        window.location.reload();
      }
    } catch (e) {
      console.error("Error al conmutar empresa:", e);
    } finally {
      setSwitching(false);
    }
  };

  if (!activeCompany) return null;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        data-testid="company-switcher"
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 transition"
      >
        <Building2 className="w-4 h-4 text-blue-600" />
        <span data-testid="header-company-name" className="truncate max-w-[140px] sm:max-w-[200px]">
          {activeCompany.name}
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 ml-1" />
      </button>

      {open && (
        <div className="absolute left-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-50 animate-fade-in">
          <div className="px-3 py-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100">
            Tus Empresas
          </div>

          <div className="max-h-60 overflow-y-auto py-1">
            {companies.map((c) => {
              const isActive = c.id === activeCompanyId;
              return (
                <button
                  key={c.id}
                  onClick={() => handleSelect(c.id)}
                  data-testid={`company-switcher-option-${c.slug}`}
                  className="w-full flex items-center justify-between px-3.5 py-2 text-sm text-left hover:bg-slate-50 transition"
                >
                  <div className="truncate pr-2">
                    <p className={`font-medium ${isActive ? "text-blue-600 font-bold" : "text-slate-800"}`}>
                      {c.name}
                    </p>
                    <p className="text-xs text-slate-400 font-mono">/c/{c.slug}</p>
                  </div>
                  {isActive && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="border-t border-slate-100 pt-1 mt-1">
            <Link
              href="/app/onboarding"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-600 hover:bg-blue-50 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Crear nueva empresa</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
