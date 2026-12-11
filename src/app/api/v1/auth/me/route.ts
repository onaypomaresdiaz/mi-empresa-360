import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const sessionData = await getCurrentSession();
  if (!sessionData) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { user } = sessionData;
  return NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      memberships: user.memberships,
    },
  });
}
