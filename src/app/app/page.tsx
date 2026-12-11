import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth";
import { getTenantContext } from "@/server/tenant";

export default async function AppPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/ingresar");
  }

  const tenant = await getTenantContext();
  if (!tenant) {
    redirect("/app/onboarding");
  }

  redirect("/app/dashboard");
}
