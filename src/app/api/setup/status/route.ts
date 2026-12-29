import { NextResponse } from "next/server";
import { getSetupStatus } from "@/modules/setup/setup-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await getSetupStatus();
  return NextResponse.json({
    success: true,
    ...status,
  });
}
