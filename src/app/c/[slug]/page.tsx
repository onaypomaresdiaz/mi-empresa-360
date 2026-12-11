import Link from "next/link";
import { Store } from "lucide-react";
import { getPublicCatalogBySlug } from "@/server/public-catalog";
import { PublicCatalogClient } from "./client";

export const dynamic = "force-dynamic";

export default async function PublicCatalogPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const catalog = await getPublicCatalogBySlug(slug);

  if (!catalog) {
    return (
      <div
        data-testid="public-catalog-not-found"
        className="min-h-screen bg-slate-50 flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-xs space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Store className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">Catálogo no disponible</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            El catálogo digital <span className="font-mono font-semibold text-slate-800">/c/{slug}</span> no existe o se encuentra desactivado temporalmente por la empresa.
          </p>
          <div className="pt-2">
            <Link
              href="/"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 transition"
            >
              Ir a Mi Empresa 360
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <PublicCatalogClient catalog={catalog} />;
}
