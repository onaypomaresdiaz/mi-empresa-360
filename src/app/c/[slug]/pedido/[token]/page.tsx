import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { prisma } from "@/server/db";
import { serializePublicOrder } from "@/server/orders";
import { getAppBaseUrl } from "@/server/public-catalog";
import { PublicOrderTrackingClient } from "./client";

export const dynamic = "force-dynamic";

export default async function PublicOrderTrackingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ session_id?: string; payment?: string }>;
}) {
  const { slug, token } = await params;
  const sp = await searchParams;

  const order = await prisma.onlineOrder.findFirst({
    where: {
      trackingToken: token,
      company: { slug: slug.toLowerCase().trim() },
    },
    include: {
      company: {
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          logoUrl: true,
          primaryColor: true,
          secondaryColor: true,
        },
      },
      customer: { select: { id: true, name: true, email: true, phone: true, source: true } },
      convertedSale: { select: { id: true, saleNumber: true, status: true } },
      items: true,
    },
  });

  if (!order) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-xs space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Pedido no encontrado</h1>
          <p className="text-sm text-slate-600">
            El enlace de seguimiento no es válido o el pedido no pertenece a este catálogo.
          </p>
          <Link
            href={`/c/${slug}`}
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 transition"
          >
            Volver al catálogo
          </Link>
        </div>
      </div>
    );
  }

  const serialized = serializePublicOrder(order);
  const relativeTrackingPath = `/c/${encodeURIComponent(serialized.company.slug)}/pedido/${encodeURIComponent(
    serialized.trackingToken
  )}`;
  const publicTrackingUrl = `${getAppBaseUrl()}${relativeTrackingPath}`;

  return (
    <PublicOrderTrackingClient
      initialOrder={serialized}
      publicTrackingUrl={publicTrackingUrl}
      relativeTrackingPath={relativeTrackingPath}
      sessionIdParam={sp.session_id || null}
      paymentHint={sp.payment || null}
    />
  );
}
