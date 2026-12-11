"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ArrowRight, AlertCircle, DollarSign, Globe } from "lucide-react";

export default function OnboardingPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [timezone, setTimezone] = useState("America/Bogota");

  const [slugError, setSlugError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [loading, setLoading] = useState(false);

  // Generador de slug a partir del nombre
  const handleNameChange = (val: string) => {
    setName(val);
    const suggested = val
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    setSlug(suggested);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSlugError("");
    setGeneralError("");

    if (!name.trim()) {
      setGeneralError("Por favor ingrese el nombre del negocio");
      return;
    }

    if (!slug.trim() || !/^[a-z0-9-]+$/.test(slug)) {
      setSlugError("El slug solo puede contener letras minúsculas, números y guiones");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/v1/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          currency,
          timezone,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.slugError) {
          setSlugError(data.slugError);
        }
        setGeneralError(data.error || "No fue posible crear la empresa");
        setLoading(false);
        return;
      }

      router.push(data.redirectTo || "/app/dashboard");
    } catch {
      setGeneralError("Error de conexión al registrar la empresa");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-xl w-full mx-auto">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white font-bold flex items-center justify-center mx-auto text-xl shadow-md shadow-blue-500/20 mb-4">
            360
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Configura tu primer negocio
          </h1>
          <p className="mt-2 text-sm text-slate-600 max-w-sm mx-auto">
            Crea el espacio independiente para tu empresa, su catálogo digital y tus parámetros operativos.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 shadow-sm">
          {generalError && (
            <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <span>{generalError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Nombre de la Empresa o Negocio
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Building2 className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  data-testid="onboarding-name-input"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="Ej. Café Aurora / Ferretería El Tornillo"
                  required
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Identificador web único (Slug para el catálogo público)
              </label>
              <div className="flex rounded-xl shadow-xs">
                <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-slate-300 bg-slate-100 text-slate-500 text-xs font-mono">
                  /c/
                </span>
                <input
                  type="text"
                  data-testid="onboarding-slug-input"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                  placeholder="cafe-aurora"
                  required
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-r-xl text-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                />
              </div>
              {slugError ? (
                <p data-testid="onboarding-slug-error" className="mt-1.5 text-xs text-rose-600 font-medium">
                  {slugError}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-400">
                  Tus clientes accederán al catálogo público mediante este identificador.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Moneda Principal
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <DollarSign className="w-4 h-4" />
                  </div>
                  <select
                    data-testid="onboarding-currency-select"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  >
                    <option value="USD">USD ($) - Dólar Estadounidense</option>
                    <option value="EUR">EUR (€) - Euro</option>
                    <option value="MXN">MXN ($) - Peso Mexicano</option>
                    <option value="COP">COP ($) - Peso Colombiano</option>
                    <option value="PEN">PEN (S/) - Sol Peruano</option>
                    <option value="CLP">CLP ($) - Peso Chileno</option>
                    <option value="ARS">ARS ($) - Peso Argentino</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Zona Horaria
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Globe className="w-4 h-4" />
                  </div>
                  <select
                    data-testid="onboarding-timezone-select"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  >
                    <option value="America/Bogota">América / Bogotá (UTC-5)</option>
                    <option value="America/Mexico_City">América / Ciudad de México (UTC-6)</option>
                    <option value="America/Lima">América / Lima (UTC-5)</option>
                    <option value="America/Santiago">América / Santiago (UTC-4)</option>
                    <option value="America/Buenos_Aires">América / Buenos Aires (UTC-3)</option>
                    <option value="America/New_York">América / New York (UTC-5)</option>
                    <option value="Europe/Madrid">Europa / Madrid (UTC+1)</option>
                  </select>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              data-testid="onboarding-submit-btn"
              className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold rounded-xl shadow-md shadow-blue-500/20 transition flex items-center justify-center gap-2 mt-4"
            >
              <span>{loading ? "Creando empresa..." : "Crear empresa y comenzar"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
