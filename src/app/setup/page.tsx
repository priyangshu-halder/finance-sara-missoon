import { redirect } from "next/navigation";
import { getSetupStatus } from "@/modules/setup/setup-service";
import { SetupWizardClient } from "./SetupWizardClient";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const status = await getSetupStatus();

  if (status.dbReady && !status.needsSetup) {
    redirect("/login");
  }

  return <SetupWizardClient initialStatus={status} />;
}
