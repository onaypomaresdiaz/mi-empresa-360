import Link from "next/link";
import { prisma } from "@/server/db";
import { serializePublicOrder } from "@/server/orders";
import { SimulatedPaymentClient } from "./client";

export const dynamic = "force-dynamic";

export default async function SimulatedPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ session_id?: string }>;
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
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Sesión de pago no encontrada</h1>
          <Link
            href={`/c/${slug}`}
            className="inline-flex px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
          >
            Volver al catálogo
          </Link>
        </div>
      </div>
    );
  }

  return (
    <SimulatedPaymentClient
      order={serializePublicOrder(order)}
      sessionId={sp.session_id || order.paymentSessionId || ""}
    />
  );
}
