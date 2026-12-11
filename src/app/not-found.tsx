import Link from "next/link";
import { FileQuestion, Home } from "lucide-react";

export default function NotFound() {
  return (
    <div
      data-testid="not-found-page"
      className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-50 text-center"
    >
      <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mb-6 shadow-sm">
        <FileQuestion className="w-8 h-8" />
      </div>

      <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
        404 - Página no encontrada
      </h1>

      <p className="mt-3 text-slate-600 max-w-md">
        La ruta a la que intentas acceder no existe, ha sido movida o pertenece a una empresa no autorizada.
      </p>

      <div className="mt-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-xl shadow-sm transition"
        >
          <Home className="w-4 h-4" />
          <span>Volver al inicio</span>
        </Link>
      </div>
    </div>
  );
}
