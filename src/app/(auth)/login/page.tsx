import { redirect } from "next/navigation";
import { getSetupStatus } from "@/modules/setup/setup-service";
import { getCurrentUser } from "@/lib/permissions/auth-guard";
import { LoginClient } from "./LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: { setup?: string };
}) {
  const status = await getSetupStatus();

  if (status.needsSetup) {
    redirect("/setup");
  }

  const user = await getCurrentUser();
  if (user) {
    redirect("/dashboard");
  }

  return <LoginClient setupComplete={searchParams?.setup === "complete"} />;
}
