import Link from "next/link";
import {
  Store,
  Layers,
  FileText,
  TrendingUp,
  QrCode,
  Bot,
  ShieldCheck,
  Zap,
  ArrowRight,
} from "lucide-react";

export default function LandingPage() {
  return (
    <div className="flex-1 flex flex-col">
      {/* Barra superior de navegación */}
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold shadow-md shadow-blue-500/20">
              <span className="text-xl">360</span>
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight text-slate-900">
                Mi Empresa <span className="text-blue-600">360</span>
              </span>
              <span className="hidden sm:inline-block ml-2 text-xs font-medium px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full border border-blue-200">
                Gestión PyME
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/ingresar"
              data-testid="landing-cta-login"
              className="text-sm font-semibold text-slate-700 hover:text-blue-600 px-4 py-2 rounded-lg transition"
            >
              Ingresar
            </Link>
            <Link
              href="/registro"
              data-testid="landing-cta-register"
              className="text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg shadow-sm hover:shadow transition flex items-center gap-1.5"
            >
              <span>Crear cuenta</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section
        data-testid="landing-hero"
        className="py-16 sm:py-24 bg-gradient-to-b from-blue-50/60 via-white to-slate-50 border-b border-slate-200"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100/80 text-blue-800 text-xs font-semibold mb-6">
            <Zap className="w-3.5 h-3.5 text-blue-600" />
            <span>Plataforma Todo en Uno para Pequeños Negocios</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-extrabold text-slate-900 tracking-tight max-w-4xl mx-auto leading-tight">
            Administra tus ventas, inventario y finanzas en una{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">
              única solución 360°
            </span>
          </h1>

          <p className="mt-6 text-lg sm:text-xl text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Punto de venta táctil, cotizaciones en PDF, control de existencias,
            catálogo digital con pedidos QR y un asistente inteligente de consulta con Gemini.
          </p>

          <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Link
              href="/registro"
              className="w-full sm:w-auto px-8 py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/25 transition flex items-center justify-center gap-2"
            >
              <span>Comenzar ahora gratis</span>
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link
              href="/ingresar"
              className="w-full sm:w-auto px-8 py-3.5 bg-white hover:bg-slate-50 text-slate-800 font-semibold rounded-xl border border-slate-300 shadow-sm transition"
            >
              Acceder a mi negocio
            </Link>
          </div>

          <div className="mt-12 flex flex-wrap justify-center items-center gap-6 text-xs text-slate-500 font-medium">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Multiempresa segura con aislamiento total</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Transacciones ACID con PostgreSQL</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Harness Engineering & IA de solo lectura</span>
            </div>
          </div>
        </div>
      </section>

      {/* Características / Módulos */}
      <section className="py-16 sm:py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <h2 className="text-3xl font-bold text-slate-900 tracking-tight">
              Módulos completamente integrados sin dobles registros
            </h2>
            <p className="mt-3 text-slate-600">
              Una venta confirmada actualiza de forma automática e inmediata el stock, las finanzas y el historial del cliente.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {/* Tarjeta 1 */}
            <div className="p-6 rounded-2xl border border-slate-200/90 bg-slate-50/50 hover:bg-white hover:shadow-lg hover:border-blue-300 transition group">
              <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center mb-4 group-hover:scale-110 transition">
                <Store className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Punto de Venta Ágil (POS)</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                Diseñado para computadoras y tablets. Búsqueda rápida, descuentos con límites por rol, multimétodo de pago y tickets en PDF.
              </p>
            </div>

            {/* Tarjeta 2 */}
            <div className="p-6 rounded-2xl border border-slate-200/90 bg-slate-50/50 hover:bg-white hover:shadow-lg hover:border-blue-300 transition group">
              <div className="w-12 h-12 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center mb-4 group-hover:scale-110 transition">
                <Layers className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Inventario y Kárdex Inmutable</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                Control estricto de existencias, entradas, ajustes justificados con motivo, alertas de stock mínimo y trazabilidad total.
              </p>
            </div>

            {/* Tarjeta 3 */}
            <div className="p-6 rounded-2xl border border-slate-200/90 bg-slate-50/50 hover:bg-white hover:shadow-lg hover:border-blue-300 transition group">
              <div className="w-12 h-12 rounded-xl bg-cyan-100 text-cyan-600 flex items-center justify-center mb-4 group-hover:scale-110 transition">
                <FileText className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Cotizaciones Comerciales PDF</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                Genera presupuestos con vigencia, expórtalos en PDF formal con tu marca y conviértelos en venta con un solo clic.
              </p>
            </div>

            {/* Tarjeta 4 */}
            <div className="p-6 rounded-2xl border border-slate-200/90 bg-slate-50/50 hover:bg-white hover:shadow-lg hover:border-blue-300 transition group">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-4 group-hover:scale-110 transition">
                <TrendingUp className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Finanzas y Dashboard en Vivo</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                Ingresos automáticos por ventas, gastos clasificados por naturaleza, flujo de caja y resultado operativo en tiempo real.
              </p>
            </div>

            {/* Tarjeta 5 */}
            <div className="p-6 rounded-2xl border border-slate-200/90 bg-slate-50/50 hover:bg-white hover:shadow-lg hover:border-blue-300 transition group">
              <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center mb-4 group-hover:scale-110 transition">
                <QrCode className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Catálogo Móvil con Código QR</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                Página web pública personalizada para tu negocio. Los clientes escanean el QR desde el móvil, hacen pedidos y pagan en línea.
              </p>
            </div>

            {/* Tarjeta 6 */}
            <div className="p-6 rounded-2xl border border-slate-200/90 bg-slate-50/50 hover:bg-white hover:shadow-lg hover:border-blue-300 transition group">
              <div className="w-12 h-12 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center mb-4 group-hover:scale-110 transition">
                <Bot className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Asistente IA con Harness Seguro</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                Consulta indicadores y recomendaciones con Gemini. Operaciones de estricta solo lectura, clave cifrada personal y modo simulado sin costo.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-slate-900 text-slate-400 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-blue-600 text-white flex items-center justify-center text-xs font-bold">
              360
            </div>
            <span className="text-sm font-semibold text-white">Mi Empresa 360</span>
            <span className="text-xs text-slate-500">| Curso Google Antigravity</span>
          </div>
          <p className="text-xs text-slate-500 text-center sm:text-right">
            Proyecto Final 5 · Metodología de Planificación, Harness Engineering y QA Automatizado.
          </p>
        </div>
      </footer>
    </div>
  );
}
